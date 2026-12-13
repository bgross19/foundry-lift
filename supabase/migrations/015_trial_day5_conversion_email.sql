-- Track one-time Day-5 trial conversion emails and opt-outs
create table if not exists public.trial_lifecycle_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  day5_sent_at timestamptz,
  opted_out boolean not null default false,
  unsubscribe_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on table public.trial_lifecycle_emails from anon;
grant select, update on table public.trial_lifecycle_emails to authenticated;

alter table public.trial_lifecycle_emails enable row level security;

drop policy if exists "trial_lifecycle_emails_select_own" on public.trial_lifecycle_emails;
create policy "trial_lifecycle_emails_select_own" on public.trial_lifecycle_emails
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "trial_lifecycle_emails_update_own" on public.trial_lifecycle_emails;
create policy "trial_lifecycle_emails_update_own" on public.trial_lifecycle_emails
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
