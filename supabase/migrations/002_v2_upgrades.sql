-- Foundry v2: Custom Exercises, Dumbbell Cap, Screen Wake Lock & Marathon Modifiers

alter table public.user_settings
  add column if not exists max_dumbbell_weight numeric not null default 80,
  add column if not exists keep_screen_awake boolean not null default true,
  add column if not exists training_modifier text not null default 'normal';

create table if not exists public.custom_exercises (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null check (category in ('compound', 'isolation')),
  movement_pattern text not null,
  primary_muscles text[] not null,
  secondary_muscles text[] not null default '{}',
  required_equipment text[] not null default '{}',
  load_type text not null,
  runner_friendly boolean not null default true,
  form_cue text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_custom_exercises_user
  on public.custom_exercises (user_id);

revoke all on table public.custom_exercises from anon;
grant select, insert, update, delete on table public.custom_exercises to authenticated;

alter table public.custom_exercises enable row level security;

create policy "custom_exercises_select_own" on public.custom_exercises
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "custom_exercises_insert_own" on public.custom_exercises
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "custom_exercises_update_own" on public.custom_exercises
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "custom_exercises_delete_own" on public.custom_exercises
  for delete to authenticated
  using ((select auth.uid()) = user_id);
