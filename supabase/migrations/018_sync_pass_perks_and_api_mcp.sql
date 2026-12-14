-- Foundry v2: Sync Pass Perks (Monthly/Annual Wrapped, Live .ics Calendar Feed,
-- Cloud Snapshots) & Personal REST API / Remote MCP Keys

-- 1. Extend user_email_preferences for Monthly/Annual Wrapped + Calendar Feed token
alter table public.user_email_preferences
  add column if not exists monthly_wrapped_enabled boolean not null default false,
  add column if not exists annual_wrapped_enabled boolean not null default false,
  add column if not exists last_monthly_wrapped_sent_at timestamptz,
  add column if not exists last_annual_wrapped_sent_at timestamptz,
  add column if not exists calendar_feed_token text not null unique
    default (replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));

create index if not exists idx_user_email_prefs_calendar_token
  on public.user_email_preferences (calendar_feed_token);

-- 2. Rolling Cloud Snapshots ("Never Lose a PR")
create table if not exists public.user_cloud_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Manual Snapshot',
  workout_count integer not null default 0,
  planned_count integer not null default 0,
  snapshot_json jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_cloud_snapshots_user_created
  on public.user_cloud_snapshots (user_id, created_at desc);

revoke all on table public.user_cloud_snapshots from anon;
grant select, insert, update, delete on table public.user_cloud_snapshots to authenticated;

alter table public.user_cloud_snapshots enable row level security;

drop policy if exists "user_cloud_snapshots_select_own" on public.user_cloud_snapshots;
create policy "user_cloud_snapshots_select_own" on public.user_cloud_snapshots
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_cloud_snapshots_insert_own" on public.user_cloud_snapshots;
create policy "user_cloud_snapshots_insert_own" on public.user_cloud_snapshots
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_cloud_snapshots_update_own" on public.user_cloud_snapshots;
create policy "user_cloud_snapshots_update_own" on public.user_cloud_snapshots
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_cloud_snapshots_delete_own" on public.user_cloud_snapshots;
create policy "user_cloud_snapshots_delete_own" on public.user_cloud_snapshots
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 3. Personal REST API & Remote MCP Server Keys
create table if not exists public.user_api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  scope text not null default 'read' check (scope in ('read', 'read_write')),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_api_keys_user_created
  on public.user_api_keys (user_id, created_at desc);

revoke all on table public.user_api_keys from anon;
grant select, insert, update, delete on table public.user_api_keys to authenticated;

alter table public.user_api_keys enable row level security;

drop policy if exists "user_api_keys_select_own" on public.user_api_keys;
create policy "user_api_keys_select_own" on public.user_api_keys
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_api_keys_insert_own" on public.user_api_keys;
create policy "user_api_keys_insert_own" on public.user_api_keys
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_api_keys_update_own" on public.user_api_keys;
create policy "user_api_keys_update_own" on public.user_api_keys
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_api_keys_delete_own" on public.user_api_keys;
create policy "user_api_keys_delete_own" on public.user_api_keys
  for delete to authenticated
  using ((select auth.uid()) = user_id);
