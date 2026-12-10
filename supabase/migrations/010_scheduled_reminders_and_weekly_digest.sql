-- Foundry v2.30.0: Scheduled Workout Snapshots, Reminders & Opt-In Weekly Progress Emails

alter table public.planned_workouts
  add column if not exists workout_snapshot jsonb,
  add column if not exists reminder_enabled boolean not null default false,
  add column if not exists reminder_time text check (reminder_time is null or reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column if not exists reminder_timezone text,
  add column if not exists reminder_sent_at timestamptz;

create index if not exists idx_planned_workouts_pending_reminders
  on public.planned_workouts (scheduled_date)
  where reminder_enabled = true and reminder_sent_at is null and status = 'planned';

create table if not exists public.user_email_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  weekly_digest_enabled boolean not null default false,
  digest_day_of_week smallint not null default 0 check (digest_day_of_week between 0 and 6),
  digest_hour smallint not null default 18 check (digest_hour between 0 and 23),
  timezone text not null default 'America/Indiana/Indianapolis',
  include_lifts boolean not null default true,
  include_runs boolean not null default true,
  include_upcoming boolean not null default true,
  unsubscribe_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  last_digest_sent_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_email_prefs_digest_enabled
  on public.user_email_preferences (digest_day_of_week, digest_hour)
  where weekly_digest_enabled = true;

revoke all on table public.user_email_preferences from anon;
grant select, insert, update, delete on table public.user_email_preferences to authenticated;

alter table public.user_email_preferences enable row level security;

create policy "user_email_preferences_select_own" on public.user_email_preferences
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_email_preferences_insert_own" on public.user_email_preferences
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "user_email_preferences_update_own" on public.user_email_preferences
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "user_email_preferences_delete_own" on public.user_email_preferences
  for delete to authenticated
  using ((select auth.uid()) = user_id);
