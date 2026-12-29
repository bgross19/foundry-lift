-- Foundry Pre-Launch Security, Integrity & Performance Hardening (023)

-- 1. Server-only Strava OAuth state nonce store (prevents OAuth CSRF)
create table if not exists public.strava_oauth_states (
  state text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  redirect_uri text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_strava_oauth_states_user_id
  on public.strava_oauth_states (user_id);

alter table public.strava_oauth_states enable row level security;

-- 2. Revoke direct PostgREST access to server-only OAuth token & API-key hash tables
-- (All access goes through Edge Functions using service_role after auth.getUser())
revoke all on table public.strava_connections from public, anon, authenticated;
revoke all on table public.strava_oauth_states from public, anon, authenticated;
revoke all on table public.garmin_connections from public, anon, authenticated;
revoke all on table public.garmin_oauth_states from public, anon, authenticated;
revoke all on table public.intervals_connections from public, anon, authenticated;
revoke all on table public.wearable_connections from public, anon, authenticated;
revoke all on table public.wearable_oauth_states from public, anon, authenticated;
revoke all on table public.user_api_keys from public, anon, authenticated;

grant all on table public.strava_connections to service_role;
grant all on table public.strava_oauth_states to service_role;
grant all on table public.garmin_connections to service_role;
grant all on table public.garmin_oauth_states to service_role;
grant all on table public.intervals_connections to service_role;
grant all on table public.wearable_connections to service_role;
grant all on table public.wearable_oauth_states to service_role;
grant all on table public.user_api_keys to service_role;

drop policy if exists "strava_connections_select_own" on public.strava_connections;
drop policy if exists "strava_connections_insert_own" on public.strava_connections;
drop policy if exists "strava_connections_update_own" on public.strava_connections;
drop policy if exists "strava_connections_delete_own" on public.strava_connections;

drop policy if exists "garmin_connections_select_own" on public.garmin_connections;
drop policy if exists "garmin_connections_insert_own" on public.garmin_connections;
drop policy if exists "garmin_connections_update_own" on public.garmin_connections;
drop policy if exists "garmin_connections_delete_own" on public.garmin_connections;

drop policy if exists "garmin_oauth_states_select_own" on public.garmin_oauth_states;
drop policy if exists "garmin_oauth_states_insert_own" on public.garmin_oauth_states;
drop policy if exists "garmin_oauth_states_delete_own" on public.garmin_oauth_states;

drop policy if exists "intervals_connections_select_own" on public.intervals_connections;
drop policy if exists "intervals_connections_insert_own" on public.intervals_connections;
drop policy if exists "intervals_connections_update_own" on public.intervals_connections;
drop policy if exists "intervals_connections_delete_own" on public.intervals_connections;

drop policy if exists "wearable_connections_select_own" on public.wearable_connections;
drop policy if exists "wearable_connections_insert_own" on public.wearable_connections;
drop policy if exists "wearable_connections_update_own" on public.wearable_connections;
drop policy if exists "wearable_connections_delete_own" on public.wearable_connections;

drop policy if exists "wearable_oauth_states_select_own" on public.wearable_oauth_states;
drop policy if exists "wearable_oauth_states_insert_own" on public.wearable_oauth_states;
drop policy if exists "wearable_oauth_states_update_own" on public.wearable_oauth_states;
drop policy if exists "wearable_oauth_states_delete_own" on public.wearable_oauth_states;

drop policy if exists "user_api_keys_select_own" on public.user_api_keys;
drop policy if exists "user_api_keys_insert_own" on public.user_api_keys;
drop policy if exists "user_api_keys_update_own" on public.user_api_keys;
drop policy if exists "user_api_keys_delete_own" on public.user_api_keys;

-- 3. Fix coach_athlete_links zero-consent surveillance, un-revocation & free PT unlock exploit
drop policy if exists "coach_athlete_links_insert_coach" on public.coach_athlete_links;
create policy "coach_athlete_links_insert_coach" on public.coach_athlete_links
  for insert to authenticated
  with check (
    (select auth.uid()) = coach_id
    and athlete_id is null
    and status = 'pending'
    and access_scope = 'standard'
  );

drop policy if exists "coach_athlete_links_update_party" on public.coach_athlete_links;
create policy "coach_athlete_links_update_party" on public.coach_athlete_links
  for update to authenticated
  using (
    ((select auth.uid()) = coach_id or (select auth.uid()) = athlete_id)
    and status <> 'revoked'
  )
  with check (
    ((select auth.uid()) = coach_id or (select auth.uid()) = athlete_id)
    and status = 'revoked'
  );

create or replace function public.guard_coach_athlete_links_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     or coalesce(
       nullif(current_setting('request.jwt.claim.role', true), ''),
       (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
       ''
     ) in ('authenticated', 'anon')
  then
    if new.coach_id is distinct from old.coach_id
      or new.invite_code is distinct from old.invite_code
      or new.link_type is distinct from old.link_type
      or new.access_scope is distinct from old.access_scope
    then
      raise exception 'Immutable coach link fields cannot be modified';
    end if;

    if old.athlete_id is not null and new.athlete_id is distinct from old.athlete_id then
      raise exception 'athlete_id cannot be reassigned';
    end if;

    if old.status = 'revoked' and new.status is distinct from 'revoked' then
      raise exception 'Revoked links cannot be reactivated directly';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_coach_athlete_links_immutable on public.coach_athlete_links;
create trigger trg_guard_coach_athlete_links_immutable
  before update on public.coach_athlete_links
  for each row execute function public.guard_coach_athlete_links_immutable();

-- 4. Tighten training_group_members so coaches can only assign their own groups & active athletes
drop policy if exists "training_group_members_insert_coach" on public.training_group_members;
create policy "training_group_members_insert_coach" on public.training_group_members
  for insert to authenticated
  with check (
    (select auth.uid()) = coach_id
    and exists (
      select 1 from public.training_groups g
      where g.id = training_group_members.group_id
        and g.coach_id = (select auth.uid())
    )
    and exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = training_group_members.athlete_id
        and l.status = 'active'
    )
  );

drop policy if exists "training_group_members_update_coach" on public.training_group_members;
create policy "training_group_members_update_coach" on public.training_group_members
  for update to authenticated
  using ((select auth.uid()) = coach_id)
  with check (
    (select auth.uid()) = coach_id
    and exists (
      select 1 from public.training_groups g
      where g.id = training_group_members.group_id
        and g.coach_id = (select auth.uid())
    )
    and exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = training_group_members.athlete_id
        and l.status = 'active'
    )
  );

-- 5. Consolidate duplicate permissive RLS policies & scope coach updates on planned_workouts to coach_id
drop policy if exists "coach_profiles_select_own" on public.coach_profiles;
drop policy if exists "coach_profiles_select_linked_athlete" on public.coach_profiles;
drop policy if exists "coach_profiles_select" on public.coach_profiles;
create policy "coach_profiles_select" on public.coach_profiles
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = coach_profiles.user_id
        and l.athlete_id = (select auth.uid())
        and l.status = 'active'
    )
  );

drop policy if exists "user_settings_select_own" on public.user_settings;
drop policy if exists "user_settings_coach_select" on public.user_settings;
drop policy if exists "user_settings_select" on public.user_settings;
create policy "user_settings_select" on public.user_settings
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = user_settings.user_id
        and l.status = 'active'
    )
  );

drop policy if exists "workouts_select_own" on public.workouts;
drop policy if exists "workouts_coach_select" on public.workouts;
drop policy if exists "workouts_select" on public.workouts;
create policy "workouts_select" on public.workouts
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = workouts.user_id
        and l.status = 'active'
    )
  );

drop policy if exists "workout_exercises_select_own" on public.workout_exercises;
drop policy if exists "workout_exercises_practitioner_select" on public.workout_exercises;
drop policy if exists "workout_exercises_select" on public.workout_exercises;
create policy "workout_exercises_select" on public.workout_exercises
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = workout_exercises.user_id
        and l.status = 'active'
    )
  );

drop policy if exists "workout_sets_select_own" on public.workout_sets;
drop policy if exists "workout_sets_practitioner_select" on public.workout_sets;
drop policy if exists "workout_sets_select" on public.workout_sets;
create policy "workout_sets_select" on public.workout_sets
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = workout_sets.user_id
        and l.status = 'active'
    )
  );

drop policy if exists "planned_workouts_select_own" on public.planned_workouts;
drop policy if exists "planned_workouts_coach_select" on public.planned_workouts;
drop policy if exists "planned_workouts_select" on public.planned_workouts;
create policy "planned_workouts_select" on public.planned_workouts
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.coach_athlete_links l
      where l.coach_id = (select auth.uid())
        and l.athlete_id = planned_workouts.user_id
        and l.status = 'active'
    )
  );

drop policy if exists "planned_workouts_insert_own" on public.planned_workouts;
drop policy if exists "planned_workouts_coach_insert" on public.planned_workouts;
drop policy if exists "planned_workouts_insert" on public.planned_workouts;
create policy "planned_workouts_insert" on public.planned_workouts
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    or (
      coach_id = (select auth.uid())
      and exists (
        select 1 from public.coach_athlete_links l
        where l.coach_id = (select auth.uid())
          and l.athlete_id = planned_workouts.user_id
          and l.status = 'active'
      )
    )
  );

drop policy if exists "planned_workouts_update_own" on public.planned_workouts;
drop policy if exists "planned_workouts_coach_update" on public.planned_workouts;
drop policy if exists "planned_workouts_update" on public.planned_workouts;
create policy "planned_workouts_update" on public.planned_workouts
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    or (
      coach_id = (select auth.uid())
      and exists (
        select 1 from public.coach_athlete_links l
        where l.coach_id = (select auth.uid())
          and l.athlete_id = planned_workouts.user_id
          and l.status = 'active'
      )
    )
  )
  with check (
    (select auth.uid()) = user_id
    or (
      coach_id = (select auth.uid())
      and exists (
        select 1 from public.coach_athlete_links l
        where l.coach_id = (select auth.uid())
          and l.athlete_id = planned_workouts.user_id
          and l.status = 'active'
      )
    )
  );

drop policy if exists "planned_workouts_delete_own" on public.planned_workouts;
drop policy if exists "planned_workouts_coach_delete" on public.planned_workouts;
drop policy if exists "planned_workouts_delete" on public.planned_workouts;
create policy "planned_workouts_delete" on public.planned_workouts
  for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or (
      coach_id = (select auth.uid())
      and exists (
        select 1 from public.coach_athlete_links l
        where l.coach_id = (select auth.uid())
          and l.athlete_id = planned_workouts.user_id
          and l.status = 'active'
      )
    )
  );

-- 6. Prevent one TempoHQ athlete link from farming 50% discounts across multiple accounts
create unique index if not exists idx_tempohq_links_unique_link_id
  on public.tempohq_links (tempohq_link_id);

-- 7. Missing foreign-key & deterministic pagination covering indexes
create index if not exists idx_gift_purchases_redeemed_by
  on public.gift_purchases (redeemed_by_user_id)
  where redeemed_by_user_id is not null;

create index if not exists idx_planned_workouts_group_id
  on public.planned_workouts (group_id)
  where group_id is not null;

create index if not exists idx_workout_exercises_user_workout_id
  on public.workout_exercises (user_id, workout_id, id);

create index if not exists idx_workout_sets_user_workout_id
  on public.workout_sets (user_id, workout_id, id);

-- 8. Atomic workout + exercises + sets upsert RPC (SECURITY INVOKER)
create or replace function public.upsert_workout_atomic(
  p_workout jsonb,
  p_exercises jsonb default '[]'::jsonb,
  p_sets jsonb default '[]'::jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_workout_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_workout_id := (p_workout->>'id')::uuid;
  if v_workout_id is null then
    raise exception 'Workout id is required';
  end if;

  insert into public.workouts (
    id,
    user_id,
    split_id,
    day_key,
    title,
    gym_profile,
    started_at,
    completed_at,
    duration_sec,
    total_volume,
    notes,
    cooldown_completed,
    strava_activity_id,
    session_rpe,
    pain_score,
    updated_at
  )
  values (
    v_workout_id,
    v_uid,
    coalesce(p_workout->>'split_id', 'ppl'),
    coalesce(p_workout->>'day_key', 'push'),
    coalesce(p_workout->>'title', 'Workout'),
    coalesce(p_workout->>'gym_profile', 'school'),
    (p_workout->>'started_at')::timestamptz,
    nullif(p_workout->>'completed_at', '')::timestamptz,
    coalesce((p_workout->>'duration_sec')::integer, 0),
    coalesce((p_workout->>'total_volume')::numeric, 0),
    coalesce(p_workout->>'notes', ''),
    coalesce((p_workout->>'cooldown_completed')::boolean, false),
    nullif(p_workout->>'strava_activity_id', '')::bigint,
    nullif(p_workout->>'session_rpe', '')::smallint,
    nullif(p_workout->>'pain_score', '')::smallint,
    coalesce(nullif(p_workout->>'updated_at', '')::timestamptz, now())
  )
  on conflict (id) do update
    set split_id = excluded.split_id,
        day_key = excluded.day_key,
        title = excluded.title,
        gym_profile = excluded.gym_profile,
        started_at = excluded.started_at,
        completed_at = excluded.completed_at,
        duration_sec = excluded.duration_sec,
        total_volume = excluded.total_volume,
        notes = excluded.notes,
        cooldown_completed = excluded.cooldown_completed,
        strava_activity_id = excluded.strava_activity_id,
        session_rpe = excluded.session_rpe,
        pain_score = excluded.pain_score,
        updated_at = excluded.updated_at
    where public.workouts.user_id = v_uid;

  if not exists (
    select 1 from public.workouts w where w.id = v_workout_id and w.user_id = v_uid
  ) then
    raise exception 'Workout ownership violation';
  end if;

  delete from public.workout_sets
   where workout_id = v_workout_id and user_id = v_uid;

  delete from public.workout_exercises
   where workout_id = v_workout_id and user_id = v_uid;

  if jsonb_typeof(p_exercises) = 'array' and jsonb_array_length(p_exercises) > 0 then
    insert into public.workout_exercises (
      id,
      workout_id,
      user_id,
      exercise_id,
      order_index,
      superset_group,
      target_rep_min,
      target_rep_max,
      rest_sec,
      effort_rating,
      updated_at
    )
    select
      (ex->>'id')::uuid,
      v_workout_id,
      v_uid,
      ex->>'exercise_id',
      coalesce((ex->>'order_index')::integer, 0),
      nullif(ex->>'superset_group', ''),
      coalesce((ex->>'target_rep_min')::integer, 8),
      coalesce((ex->>'target_rep_max')::integer, 12),
      coalesce((ex->>'rest_sec')::integer, 90),
      nullif(ex->>'effort_rating', ''),
      coalesce(nullif(ex->>'updated_at', '')::timestamptz, now())
    from jsonb_array_elements(p_exercises) as ex;
  end if;

  if jsonb_typeof(p_sets) = 'array' and jsonb_array_length(p_sets) > 0 then
    insert into public.workout_sets (
      id,
      workout_exercise_id,
      workout_id,
      user_id,
      set_index,
      is_warmup,
      weight,
      reps,
      completed,
      is_pr,
      completed_at,
      updated_at
    )
    select
      (s->>'id')::uuid,
      (s->>'workout_exercise_id')::uuid,
      v_workout_id,
      v_uid,
      coalesce((s->>'set_index')::integer, 0),
      coalesce((s->>'is_warmup')::boolean, false),
      coalesce((s->>'weight')::numeric, 0),
      coalesce((s->>'reps')::integer, 0),
      coalesce((s->>'completed')::boolean, false),
      coalesce((s->>'is_pr')::boolean, false),
      nullif(s->>'completed_at', '')::timestamptz,
      coalesce(nullif(s->>'updated_at', '')::timestamptz, now())
    from jsonb_array_elements(p_sets) as s;
  end if;
end;
$$;

revoke all on function public.upsert_workout_atomic(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.upsert_workout_atomic(jsonb, jsonb, jsonb) to authenticated;

-- 9. Atomic referral reward claim RPC (service_role only — eliminates cap race)
create or replace function public.claim_referral_reward_atomic(
  p_referral_id uuid,
  p_reward_cents integer,
  p_max_rewarded integer default 10,
  p_max_credit_cents integer default 7500
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref public.referrals%rowtype;
  v_ent public.user_entitlements%rowtype;
  v_next_count integer;
  v_next_earned integer;
begin
  if coalesce(
       nullif(current_setting('request.jwt.claim.role', true), ''),
       (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
       ''
     ) is distinct from 'service_role'
     and session_user not in ('postgres', 'supabase_admin')
  then
    raise exception 'Forbidden: service_role required';
  end if;

  select *
    into v_ref
    from public.referrals
   where id = p_referral_id
     and status = 'signed_up'
   for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  insert into public.user_entitlements (user_id, updated_at)
  values (v_ref.referrer_user_id, now())
  on conflict (user_id) do nothing;

  select *
    into v_ent
    from public.user_entitlements
   where user_id = v_ref.referrer_user_id
   for update;

  if coalesce(v_ent.referral_rewarded_count, 0) >= p_max_rewarded then
    update public.referrals
       set status = 'capped',
           reward_cents = 0,
           rewarded_at = now()
     where id = v_ref.id;
    return jsonb_build_object('outcome', 'capped');
  end if;

  v_next_count := least(p_max_rewarded, coalesce(v_ent.referral_rewarded_count, 0) + 1);
  v_next_earned := least(p_max_credit_cents, coalesce(v_ent.referral_credit_earned_cents, 0) + greatest(0, p_reward_cents));

  update public.referrals
     set status = 'rewarded',
         reward_cents = greatest(0, p_reward_cents),
         rewarded_at = now()
   where id = v_ref.id;

  update public.user_entitlements
     set referral_rewarded_count = v_next_count,
         referral_credit_earned_cents = v_next_earned,
         updated_at = now()
   where user_id = v_ref.referrer_user_id;

  return jsonb_build_object(
    'outcome', 'rewarded',
    'referrer_user_id', v_ref.referrer_user_id,
    'stripe_customer_id', v_ent.stripe_customer_id,
    'next_count', v_next_count,
    'next_earned_cents', v_next_earned,
    'current_pending_cents', coalesce(v_ent.referral_credit_pending_cents, 0)
  );
end;
$$;

revoke all on function public.claim_referral_reward_atomic(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_referral_reward_atomic(uuid, integer, integer, integer) to service_role;

-- 10. Day-5 trial conversion candidate lookup RPC (service_role only — scales past 10k users)
create or replace function public.list_day5_trial_candidates(
  p_min_age_hours integer default 108,
  p_max_age_hours integer default 156
)
returns table (user_id uuid, email text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(
       nullif(current_setting('request.jwt.claim.role', true), ''),
       (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
       ''
     ) is distinct from 'service_role'
     and session_user not in ('postgres', 'supabase_admin')
  then
    raise exception 'Forbidden: service_role required';
  end if;

  return query
    select u.id as user_id, u.email::text as email
      from auth.users u
      left join public.user_entitlements e on e.user_id = u.id
      left join public.trial_lifecycle_emails t on t.user_id = u.id
     where u.email is not null
       and u.created_at between now() - make_interval(hours => p_max_age_hours)
                            and now() - make_interval(hours => p_min_age_hours)
       and coalesce(e.app_unlocked, false) = false
       and t.day5_sent_at is null
       and coalesce(t.opted_out, false) = false
     order by u.created_at asc
     limit 500;
end;
$$;

revoke all on function public.list_day5_trial_candidates(integer, integer) from public, anon, authenticated;
grant execute on function public.list_day5_trial_candidates(integer, integer) to service_role;
