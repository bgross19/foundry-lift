-- Foundry v2.27.0: Garmin Connect OAuth 2.0 PKCE + Training API v2 + Activity/Deregistration Webhook

create table if not exists public.garmin_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  garmin_user_id text not null default '',
  access_token text not null,
  refresh_token text not null,
  expires_at bigint not null,
  permissions jsonb not null default '[]'::jsonb,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_garmin_connections_garmin_user_id
  on public.garmin_connections (garmin_user_id)
  where garmin_user_id <> '';

revoke all on table public.garmin_connections from anon;
grant select, insert, update, delete on table public.garmin_connections to authenticated;

alter table public.garmin_connections enable row level security;

drop policy if exists "garmin_connections_select_own" on public.garmin_connections;
create policy "garmin_connections_select_own"
  on public.garmin_connections
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "garmin_connections_insert_own" on public.garmin_connections;
create policy "garmin_connections_insert_own"
  on public.garmin_connections
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "garmin_connections_update_own" on public.garmin_connections;
create policy "garmin_connections_update_own"
  on public.garmin_connections
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "garmin_connections_delete_own" on public.garmin_connections;
create policy "garmin_connections_delete_own"
  on public.garmin_connections
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.garmin_oauth_states (
  state text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  code_verifier text not null,
  redirect_uri text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_garmin_oauth_states_user_id
  on public.garmin_oauth_states (user_id);

revoke all on table public.garmin_oauth_states from anon;
grant select, insert, delete on table public.garmin_oauth_states to authenticated;

alter table public.garmin_oauth_states enable row level security;

drop policy if exists "garmin_oauth_states_select_own" on public.garmin_oauth_states;
create policy "garmin_oauth_states_select_own"
  on public.garmin_oauth_states
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "garmin_oauth_states_insert_own" on public.garmin_oauth_states;
create policy "garmin_oauth_states_insert_own"
  on public.garmin_oauth_states
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "garmin_oauth_states_delete_own" on public.garmin_oauth_states;
create policy "garmin_oauth_states_delete_own"
  on public.garmin_oauth_states
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.garmin_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  garmin_activity_id text not null,
  activity_type text not null default 'RUNNING',
  name text not null default '',
  start_time_sec bigint not null,
  duration_sec integer not null default 0,
  distance_meters numeric not null default 0,
  average_hr integer,
  max_hr integer,
  elevation_gain_meters numeric,
  raw_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, garmin_activity_id)
);

create index if not exists idx_garmin_activities_user_start
  on public.garmin_activities (user_id, start_time_sec desc);

revoke all on table public.garmin_activities from anon;
grant select, delete on table public.garmin_activities to authenticated;

alter table public.garmin_activities enable row level security;

drop policy if exists "garmin_activities_select_own" on public.garmin_activities;
create policy "garmin_activities_select_own"
  on public.garmin_activities
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "garmin_activities_delete_own" on public.garmin_activities;
create policy "garmin_activities_delete_own"
  on public.garmin_activities
  for delete to authenticated
  using ((select auth.uid()) = user_id);

alter table public.planned_workouts
  add column if not exists garmin_workout_id text;

alter table public.planned_workouts
  add column if not exists garmin_schedule_id text;
