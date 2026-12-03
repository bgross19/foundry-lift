-- Foundry Phase 1B: Intervals.icu Watch Sync Integration

create table if not exists public.intervals_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  athlete_id text not null default '0',
  athlete_name text not null default '',
  auth_mode text not null default 'api_key' check (auth_mode in ('api_key', 'oauth')),
  api_key text,
  access_token text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on table public.intervals_connections from anon;
grant select, insert, update, delete on table public.intervals_connections to authenticated;

alter table public.intervals_connections enable row level security;

create policy "intervals_connections_select_own" on public.intervals_connections
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "intervals_connections_insert_own" on public.intervals_connections
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "intervals_connections_update_own" on public.intervals_connections
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "intervals_connections_delete_own" on public.intervals_connections
  for delete to authenticated
  using ((select auth.uid()) = user_id);

alter table public.planned_workouts
  add column if not exists intervals_event_id bigint;
