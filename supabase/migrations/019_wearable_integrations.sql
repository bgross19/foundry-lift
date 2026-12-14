-- Foundry v2: Unified Cloud Wearables (Polar, Oura, WHOOP, COROS) &
-- Native HealthKit / Health Connect Recovery Snapshots

create table if not exists public.wearable_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('polar', 'oura', 'whoop', 'coros')),
  external_user_id text,
  access_token text not null,
  refresh_token text,
  expires_at bigint,
  scopes text[] not null default '{}',
  metadata_json jsonb not null default '{}'::jsonb,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create index if not exists idx_wearable_connections_user_provider
  on public.wearable_connections (user_id, provider);

revoke all on table public.wearable_connections from anon;
grant select, insert, update, delete on table public.wearable_connections to authenticated;

alter table public.wearable_connections enable row level security;

drop policy if exists "wearable_connections_select_own" on public.wearable_connections;
create policy "wearable_connections_select_own" on public.wearable_connections
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "wearable_connections_insert_own" on public.wearable_connections;
create policy "wearable_connections_insert_own" on public.wearable_connections
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "wearable_connections_update_own" on public.wearable_connections;
create policy "wearable_connections_update_own" on public.wearable_connections
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "wearable_connections_delete_own" on public.wearable_connections;
create policy "wearable_connections_delete_own" on public.wearable_connections
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.wearable_oauth_states (
  state text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('polar', 'oura', 'whoop', 'coros')),
  redirect_uri text not null,
  code_verifier text,
  created_at timestamptz not null default now()
);

create index if not exists idx_wearable_oauth_states_user_provider
  on public.wearable_oauth_states (user_id, provider);

revoke all on table public.wearable_oauth_states from anon;
grant select, insert, update, delete on table public.wearable_oauth_states to authenticated;

alter table public.wearable_oauth_states enable row level security;

drop policy if exists "wearable_oauth_states_select_own" on public.wearable_oauth_states;
create policy "wearable_oauth_states_select_own" on public.wearable_oauth_states
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "wearable_oauth_states_insert_own" on public.wearable_oauth_states;
create policy "wearable_oauth_states_insert_own" on public.wearable_oauth_states
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "wearable_oauth_states_update_own" on public.wearable_oauth_states;
create policy "wearable_oauth_states_update_own" on public.wearable_oauth_states
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "wearable_oauth_states_delete_own" on public.wearable_oauth_states;
create policy "wearable_oauth_states_delete_own" on public.wearable_oauth_states
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.wearable_recovery_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (
    provider in ('polar', 'oura', 'whoop', 'coros', 'apple_health', 'health_connect')
  ),
  recorded_date date not null,
  readiness_score numeric,
  sleep_score numeric,
  sleep_duration_min integer,
  hrv_ms numeric,
  resting_hr numeric,
  strain_score numeric,
  raw_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, provider, recorded_date)
);

create index if not exists idx_wearable_recovery_user_date
  on public.wearable_recovery_snapshots (user_id, recorded_date desc);

create index if not exists idx_wearable_recovery_user_provider
  on public.wearable_recovery_snapshots (user_id, provider);

revoke all on table public.wearable_recovery_snapshots from anon;
grant select, insert, update, delete on table public.wearable_recovery_snapshots to authenticated;

alter table public.wearable_recovery_snapshots enable row level security;

drop policy if exists "wearable_recovery_select_own" on public.wearable_recovery_snapshots;
create policy "wearable_recovery_select_own" on public.wearable_recovery_snapshots
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "wearable_recovery_insert_own" on public.wearable_recovery_snapshots;
create policy "wearable_recovery_insert_own" on public.wearable_recovery_snapshots
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "wearable_recovery_update_own" on public.wearable_recovery_snapshots;
create policy "wearable_recovery_update_own" on public.wearable_recovery_snapshots
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "wearable_recovery_delete_own" on public.wearable_recovery_snapshots;
create policy "wearable_recovery_delete_own" on public.wearable_recovery_snapshots
  for delete to authenticated
  using ((select auth.uid()) = user_id);
