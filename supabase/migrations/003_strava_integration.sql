-- Foundry v3: Two-Way Strava Integration

alter table public.user_settings
  add column if not exists strava_auto_post boolean not null default false;

alter table public.workouts
  add column if not exists strava_activity_id bigint;

create table if not exists public.strava_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  athlete_id bigint not null,
  athlete_name text not null default '',
  access_token text not null,
  refresh_token text not null,
  expires_at bigint not null,
  scope text not null default '',
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on table public.strava_connections from anon;
grant select, insert, update, delete on table public.strava_connections to authenticated;

alter table public.strava_connections enable row level security;

create policy "strava_connections_select_own" on public.strava_connections
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "strava_connections_insert_own" on public.strava_connections
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "strava_connections_update_own" on public.strava_connections
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "strava_connections_delete_own" on public.strava_connections
  for delete to authenticated
  using ((select auth.uid()) = user_id);
