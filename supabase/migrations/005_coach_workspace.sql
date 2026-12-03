-- Foundry Phase 2: Coach Workspace, Rosters, Training Groups & Plan Templates

-- 1. Coach Profiles
create table if not exists public.coach_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  organization text not null default '',
  bio text not null default '',
  updated_at timestamptz not null default now()
);

-- 2. Coach <-> Athlete Links & Invite Codes
create table if not exists public.coach_athlete_links (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  athlete_id uuid references auth.users(id) on delete cascade,
  invite_code text unique not null,
  invite_label text not null default '',
  athlete_name text not null default '',
  athlete_email text not null default '',
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_coach_athlete_unique_active
  on public.coach_athlete_links (coach_id, athlete_id)
  where athlete_id is not null and status = 'active';

create index if not exists idx_coach_athlete_links_coach_active
  on public.coach_athlete_links (coach_id, athlete_id)
  where status = 'active';

create index if not exists idx_coach_athlete_links_athlete_active
  on public.coach_athlete_links (athlete_id)
  where status = 'active';

-- 3. Training Groups (XC / Track squads, Marathon cohorts)
create table if not exists public.training_groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  color text not null default '#EA580C',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_training_groups_coach
  on public.training_groups (coach_id);

-- 4. Training Group Members
create table if not exists public.training_group_members (
  group_id uuid not null references public.training_groups(id) on delete cascade,
  athlete_id uuid not null references auth.users(id) on delete cascade,
  coach_id uuid not null references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (group_id, athlete_id)
);

create index if not exists idx_training_group_members_athlete
  on public.training_group_members (athlete_id);

create index if not exists idx_training_group_members_coach
  on public.training_group_members (coach_id);

-- 5. Multi-Week Hybrid Plan Templates
create table if not exists public.plan_templates (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  weeks integer not null default 1 check (weeks >= 1 and weeks <= 24),
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_plan_templates_coach
  on public.plan_templates (coach_id);

-- 6. Extend planned_workouts with coaching & athlete feedback columns
alter table public.planned_workouts
  add column if not exists coach_id uuid references auth.users(id) on delete set null,
  add column if not exists group_id uuid references public.training_groups(id) on delete set null,
  add column if not exists coach_comment text not null default '',
  add column if not exists athlete_comment text not null default '',
  add column if not exists athlete_rpe integer check (athlete_rpe is null or (athlete_rpe >= 1 and athlete_rpe <= 10));

create index if not exists idx_planned_workouts_coach_date
  on public.planned_workouts (coach_id, scheduled_date)
  where coach_id is not null;

-- Grants
revoke all on table public.coach_profiles from anon;
revoke all on table public.coach_athlete_links from anon;
revoke all on table public.training_groups from anon;
revoke all on table public.training_group_members from anon;
revoke all on table public.plan_templates from anon;

grant select, insert, update, delete on table public.coach_profiles to authenticated;
grant select, insert, update, delete on table public.coach_athlete_links to authenticated;
grant select, insert, update, delete on table public.training_groups to authenticated;
grant select, insert, update, delete on table public.training_group_members to authenticated;
grant select, insert, update, delete on table public.plan_templates to authenticated;

-- Enable RLS
alter table public.coach_profiles enable row level security;
alter table public.coach_athlete_links enable row level security;
alter table public.training_groups enable row level security;
alter table public.training_group_members enable row level security;
alter table public.plan_templates enable row level security;

-- coach_profiles policies
create policy "coach_profiles_select_own" on public.coach_profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "coach_profiles_select_linked_athlete" on public.coach_profiles
  for select to authenticated
  using (
    exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = coach_profiles.user_id
        and l.athlete_id = (select auth.uid())
        and l.status = 'active'
    )
  );

create policy "coach_profiles_insert_own" on public.coach_profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "coach_profiles_update_own" on public.coach_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "coach_profiles_delete_own" on public.coach_profiles
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- coach_athlete_links policies
create policy "coach_athlete_links_select_party" on public.coach_athlete_links
  for select to authenticated
  using ((select auth.uid()) = coach_id or (select auth.uid()) = athlete_id);

create policy "coach_athlete_links_insert_coach" on public.coach_athlete_links
  for insert to authenticated
  with check ((select auth.uid()) = coach_id);

create policy "coach_athlete_links_update_party" on public.coach_athlete_links
  for update to authenticated
  using ((select auth.uid()) = coach_id or (select auth.uid()) = athlete_id)
  with check ((select auth.uid()) = coach_id or (select auth.uid()) = athlete_id);

create policy "coach_athlete_links_delete_coach" on public.coach_athlete_links
  for delete to authenticated
  using ((select auth.uid()) = coach_id);

-- training_groups policies
create policy "training_groups_select_coach_or_member" on public.training_groups
  for select to authenticated
  using (
    (select auth.uid()) = coach_id
    or exists (
      select 1 from public.training_group_members m
      where m.group_id = training_groups.id
        and m.athlete_id = (select auth.uid())
    )
  );

create policy "training_groups_insert_coach" on public.training_groups
  for insert to authenticated
  with check ((select auth.uid()) = coach_id);

create policy "training_groups_update_coach" on public.training_groups
  for update to authenticated
  using ((select auth.uid()) = coach_id)
  with check ((select auth.uid()) = coach_id);

create policy "training_groups_delete_coach" on public.training_groups
  for delete to authenticated
  using ((select auth.uid()) = coach_id);

-- training_group_members policies
create policy "training_group_members_select_party" on public.training_group_members
  for select to authenticated
  using ((select auth.uid()) = coach_id or (select auth.uid()) = athlete_id);

create policy "training_group_members_insert_coach" on public.training_group_members
  for insert to authenticated
  with check ((select auth.uid()) = coach_id);

create policy "training_group_members_update_coach" on public.training_group_members
  for update to authenticated
  using ((select auth.uid()) = coach_id)
  with check ((select auth.uid()) = coach_id);

create policy "training_group_members_delete_coach" on public.training_group_members
  for delete to authenticated
  using ((select auth.uid()) = coach_id);

-- plan_templates policies
create policy "plan_templates_select_own" on public.plan_templates
  for select to authenticated
  using ((select auth.uid()) = coach_id);

create policy "plan_templates_insert_own" on public.plan_templates
  for insert to authenticated
  with check ((select auth.uid()) = coach_id);

create policy "plan_templates_update_own" on public.plan_templates
  for update to authenticated
  using ((select auth.uid()) = coach_id)
  with check ((select auth.uid()) = coach_id);

create policy "plan_templates_delete_own" on public.plan_templates
  for delete to authenticated
  using ((select auth.uid()) = coach_id);

-- Coach access policies on planned_workouts
create policy "planned_workouts_coach_select" on public.planned_workouts
  for select to authenticated
  using (
    exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = planned_workouts.user_id
        and l.status = 'active'
    )
  );

create policy "planned_workouts_coach_insert" on public.planned_workouts
  for insert to authenticated
  with check (
    coach_id = (select auth.uid())
    and exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = planned_workouts.user_id
        and l.status = 'active'
    )
  );

create policy "planned_workouts_coach_update" on public.planned_workouts
  for update to authenticated
  using (
    exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = planned_workouts.user_id
        and l.status = 'active'
    )
  )
  with check (
    exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = planned_workouts.user_id
        and l.status = 'active'
    )
  );

create policy "planned_workouts_coach_delete" on public.planned_workouts
  for delete to authenticated
  using (
    coach_id = (select auth.uid())
    and exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = planned_workouts.user_id
        and l.status = 'active'
    )
  );

-- Read-only coach visibility on workouts and user_settings
create policy "workouts_coach_select" on public.workouts
  for select to authenticated
  using (
    exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = workouts.user_id
        and l.status = 'active'
    )
  );

create policy "user_settings_coach_select" on public.user_settings
  for select to authenticated
  using (
    exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = user_settings.user_id
        and l.status = 'active'
    )
  );

-- Secure invite acceptance RPC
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
    raise exception 'You cannot accept your own coach invite code';
  end if;

  if exists (
    select 1 from public.coach_athlete_links
    where coach_id = v_link.coach_id
      and athlete_id = v_uid
      and status = 'active'
  ) then
    raise exception 'You are already connected to this coach';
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
    'status', 'active'
  );
end;
$$;

revoke all on function public.accept_coach_invite(text, text) from public, anon;
grant execute on function public.accept_coach_invite(text, text) to authenticated;
