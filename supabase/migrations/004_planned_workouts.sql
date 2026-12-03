-- Foundry Phase 1A: Hybrid Planned Workouts (Run / Strength / Mobility)

create table if not exists public.planned_workouts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  scheduled_date date not null,
  sport text not null check (sport in ('run', 'strength', 'mobility')),
  title text not null,
  notes text not null default '',
  status text not null default 'planned' check (status in ('planned', 'completed', 'skipped')),
  run_category text,
  priority text,
  estimated_distance_meters double precision,
  estimated_duration_sec integer,
  steps jsonb not null default '[]'::jsonb,
  strength_day_key text,
  completed_workout_id text,
  completed_strava_activity_id bigint,
  updated_at timestamptz not null default now()
);

create index if not exists planned_workouts_user_date_idx
  on public.planned_workouts (user_id, scheduled_date);

revoke all on table public.planned_workouts from anon;
grant select, insert, update, delete on table public.planned_workouts to authenticated;

alter table public.planned_workouts enable row level security;

create policy "planned_workouts_select_own" on public.planned_workouts
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "planned_workouts_insert_own" on public.planned_workouts
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "planned_workouts_update_own" on public.planned_workouts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "planned_workouts_delete_own" on public.planned_workouts
  for delete to authenticated
  using ((select auth.uid()) = user_id);
