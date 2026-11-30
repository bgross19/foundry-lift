-- Foundry (foundry-lift) Initial Schema

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_split text not null default 'ppl',
  active_gym_profile text not null default 'school',
  equipment jsonb not null default '{}'::jsonb,
  lifts_per_workout integer not null default 7,
  sets_per_lift integer not null default 3,
  compound_rep_min integer not null default 5,
  compound_rep_max integer not null default 8,
  isolation_rep_min integer not null default 8,
  isolation_rep_max integer not null default 12,
  compound_rest_sec integer not null default 150,
  isolation_rest_sec integer not null default 75,
  barbell_weight numeric not null default 45,
  units text not null default 'lbs',
  theme text not null default 'dark',
  auto_warmups boolean not null default true,
  auto_supersets boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.workouts (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  split_id text not null,
  day_key text not null,
  title text not null,
  gym_profile text not null,
  started_at timestamptz not null,
  completed_at timestamptz,
  duration_sec integer not null default 0,
  total_volume numeric not null default 0,
  notes text not null default '',
  cooldown_completed boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.workout_exercises (
  id uuid primary key,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  order_index integer not null,
  superset_group text,
  target_rep_min integer not null,
  target_rep_max integer not null,
  rest_sec integer not null,
  effort_rating text,
  updated_at timestamptz not null default now()
);

create table if not exists public.workout_sets (
  id uuid primary key,
  workout_exercise_id uuid not null references public.workout_exercises(id) on delete cascade,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  set_index integer not null,
  is_warmup boolean not null default false,
  weight numeric not null default 0,
  reps integer not null default 0,
  completed boolean not null default false,
  is_pr boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.exercise_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  pinned boolean not null default false,
  excluded boolean not null default false,
  personal_note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

-- Indexes
create index if not exists idx_workouts_user_completed
  on public.workouts (user_id, completed_at desc);

create index if not exists idx_workout_exercises_workout
  on public.workout_exercises (workout_id);

create index if not exists idx_workout_exercises_user_exercise
  on public.workout_exercises (user_id, exercise_id);

create index if not exists idx_workout_sets_exercise
  on public.workout_sets (workout_exercise_id);

create index if not exists idx_workout_sets_workout
  on public.workout_sets (workout_id);

create index if not exists idx_workout_sets_user
  on public.workout_sets (user_id);

-- Explicit Grants & Strict RLS
revoke all on table public.user_settings from anon;
revoke all on table public.workouts from anon;
revoke all on table public.workout_exercises from anon;
revoke all on table public.workout_sets from anon;
revoke all on table public.exercise_preferences from anon;

grant select, insert, update, delete on table public.user_settings to authenticated;
grant select, insert, update, delete on table public.workouts to authenticated;
grant select, insert, update, delete on table public.workout_exercises to authenticated;
grant select, insert, update, delete on table public.workout_sets to authenticated;
grant select, insert, update, delete on table public.exercise_preferences to authenticated;

alter table public.user_settings enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_sets enable row level security;
alter table public.exercise_preferences enable row level security;

-- user_settings policies
create policy "user_settings_select_own" on public.user_settings
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_settings_insert_own" on public.user_settings
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "user_settings_update_own" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "user_settings_delete_own" on public.user_settings
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- workouts policies
create policy "workouts_select_own" on public.workouts
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "workouts_insert_own" on public.workouts
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "workouts_update_own" on public.workouts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "workouts_delete_own" on public.workouts
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- workout_exercises policies
create policy "workout_exercises_select_own" on public.workout_exercises
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "workout_exercises_insert_own" on public.workout_exercises
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "workout_exercises_update_own" on public.workout_exercises
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "workout_exercises_delete_own" on public.workout_exercises
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- workout_sets policies
create policy "workout_sets_select_own" on public.workout_sets
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "workout_sets_insert_own" on public.workout_sets
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "workout_sets_update_own" on public.workout_sets
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "workout_sets_delete_own" on public.workout_sets
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- exercise_preferences policies
create policy "exercise_preferences_select_own" on public.exercise_preferences
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "exercise_preferences_insert_own" on public.exercise_preferences
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "exercise_preferences_update_own" on public.exercise_preferences
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "exercise_preferences_delete_own" on public.exercise_preferences
  for delete to authenticated
  using ((select auth.uid()) = user_id);
