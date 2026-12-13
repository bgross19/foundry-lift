-- Migration 017: Coach & Physical Therapist (PT) Workspaces, Set-Level Tracking RLS, & PT Prescriptions

-- 1. Extend coach_profiles with practitioner role, clinical credentials, and reply-to contact info
alter table public.coach_profiles
  add column if not exists practitioner_role text not null default 'coach'
    check (practitioner_role in ('coach', 'pt', 'both')),
  add column if not exists credentials text not null default '',
  add column if not exists clinic_name text not null default '',
  add column if not exists contact_email text not null default '';

-- 2. Extend coach_athlete_links to distinguish Strength Coach links vs PT Patient links & free PT access
alter table public.coach_athlete_links
  add column if not exists link_type text not null default 'coach'
    check (link_type in ('coach', 'pt')),
  add column if not exists access_scope text not null default 'standard'
    check (access_scope in ('standard', 'pt_patient_free'));

drop index if exists public.idx_coach_athlete_unique_active;

create unique index if not exists idx_coach_athlete_unique_active_by_type
  on public.coach_athlete_links (coach_id, athlete_id, link_type)
  where athlete_id is not null and status = 'active';

create index if not exists idx_coach_athlete_links_coach_type_active
  on public.coach_athlete_links (coach_id, link_type, athlete_id)
  where status = 'active';

-- 3. Composite indexes & read-only practitioner RLS on workout_exercises and workout_sets
create index if not exists idx_workout_exercises_user_workout
  on public.workout_exercises (user_id, workout_id, order_index);

create index if not exists idx_workout_sets_user_workout
  on public.workout_sets (user_id, workout_id, set_index);

drop policy if exists "workout_exercises_practitioner_select" on public.workout_exercises;
create policy "workout_exercises_practitioner_select" on public.workout_exercises
  for select to authenticated
  using (
    exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = workout_exercises.user_id
        and l.status = 'active'
    )
  );

drop policy if exists "workout_sets_practitioner_select" on public.workout_sets;
create policy "workout_sets_practitioner_select" on public.workout_sets
  for select to authenticated
  using (
    exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = workout_sets.user_id
        and l.status = 'active'
    )
  );

-- 4. Optional PT pain/discomfort score (0-10) on completed workouts
alter table public.workouts
  add column if not exists pain_score smallint;

alter table public.workouts
  drop constraint if exists workouts_pain_score_check;

alter table public.workouts
  add constraint workouts_pain_score_check
  check (pain_score is null or (pain_score >= 0 and pain_score <= 10));

-- 5. Physical Therapy Prescriptions table (created & emailed by PT, claimed 1-tap by patient)
create table if not exists public.pt_prescriptions (
  id uuid primary key default gen_random_uuid(),
  clinician_id uuid not null references auth.users(id) on delete cascade,
  patient_user_id uuid references auth.users(id) on delete set null,
  link_id uuid references public.coach_athlete_links(id) on delete set null,
  share_token text not null unique,
  patient_name text not null default '',
  patient_email text not null,
  program_name text not null,
  focus_region text not null default 'custom',
  sessions_per_week smallint not null default 3 check (sessions_per_week between 1 and 7),
  duration_weeks smallint not null default 6 check (duration_weeks between 1 and 24),
  weekdays smallint[] not null default '{1,3,5}',
  start_date date not null default current_date,
  clinician_notes text not null default '',
  precautions text not null default '',
  track_pain_score boolean not null default true,
  exercises jsonb not null default '[]'::jsonb,
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'active', 'completed', 'revoked')),
  emailed_at timestamptz,
  email_send_count integer not null default 0,
  claimed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '90 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pt_prescriptions_clinician
  on public.pt_prescriptions (clinician_id, updated_at desc);

create index if not exists idx_pt_prescriptions_patient
  on public.pt_prescriptions (patient_user_id)
  where patient_user_id is not null;

create index if not exists idx_pt_prescriptions_link
  on public.pt_prescriptions (link_id)
  where link_id is not null;

revoke all on table public.pt_prescriptions from anon;
grant select, insert, update, delete on table public.pt_prescriptions to authenticated;

alter table public.pt_prescriptions enable row level security;

drop policy if exists "pt_prescriptions_select_clinician_or_patient" on public.pt_prescriptions;
create policy "pt_prescriptions_select_clinician_or_patient" on public.pt_prescriptions
  for select to authenticated
  using (
    (select auth.uid()) = clinician_id
    or (select auth.uid()) = patient_user_id
  );

drop policy if exists "pt_prescriptions_insert_clinician" on public.pt_prescriptions;
create policy "pt_prescriptions_insert_clinician" on public.pt_prescriptions
  for insert to authenticated
  with check ((select auth.uid()) = clinician_id);

drop policy if exists "pt_prescriptions_update_clinician" on public.pt_prescriptions;
create policy "pt_prescriptions_update_clinician" on public.pt_prescriptions
  for update to authenticated
  using ((select auth.uid()) = clinician_id)
  with check ((select auth.uid()) = clinician_id);

drop policy if exists "pt_prescriptions_delete_clinician" on public.pt_prescriptions;
create policy "pt_prescriptions_delete_clinician" on public.pt_prescriptions
  for delete to authenticated
  using ((select auth.uid()) = clinician_id);

-- 6. Update invite acceptance RPC so duplicate active check is scoped by link_type
create or replace function public.accept_coach_invite(
  p_invite_code text,
  p_athlete_name text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_link public.coach_athlete_links%rowtype;
  v_email text := '';
  v_name text := '';
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_code = '' then
    raise exception 'Invite code is required';
  end if;

  select *
    into v_link
    from public.coach_athlete_links
   where upper(invite_code) = v_code
     and status = 'pending'
   for update;

  if not found then
    raise exception 'Invite code not found or already used';
  end if;

  if v_link.coach_id = v_uid then
    raise exception 'You cannot accept your own invite code';
  end if;

  if exists (
    select 1 from public.coach_athlete_links
    where coach_id = v_link.coach_id
      and athlete_id = v_uid
      and link_type = v_link.link_type
      and status = 'active'
  ) then
    raise exception 'You are already connected to this practitioner';
  end if;

  select coalesce(email, '')
    into v_email
    from auth.users
   where id = v_uid;

  v_name := coalesce(nullif(trim(coalesce(p_athlete_name, '')), ''), split_part(v_email, '@', 1));

  update public.coach_athlete_links
     set athlete_id = v_uid,
         athlete_name = v_name,
         athlete_email = v_email,
         status = 'active',
         accepted_at = now(),
         updated_at = now()
   where id = v_link.id;

  return jsonb_build_object(
    'id', v_link.id,
    'coach_id', v_link.coach_id,
    'link_type', v_link.link_type,
    'status', 'active'
  );
end;
$$;

revoke all on function public.accept_coach_invite(text, text) from public, anon;
grant execute on function public.accept_coach_invite(text, text) to authenticated;
