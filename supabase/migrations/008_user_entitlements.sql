-- Foundry v2.26.0: Model 2 ("Buy Once, Optional Sync Pass") user entitlements

create table if not exists public.user_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  app_unlocked boolean not null default false,
  app_unlock_version text,
  app_unlock_source text check (
    app_unlock_source is null or app_unlock_source in ('apple', 'google', 'stripe', 'promo')
  ),
  app_unlocked_at timestamptz,
  sync_pass_status text not null default 'none' check (
    sync_pass_status in ('none', 'active', 'grace', 'expired')
  ),
  sync_pass_source text check (
    sync_pass_source is null or sync_pass_source in ('apple', 'google', 'stripe', 'promo')
  ),
  sync_pass_expires_at timestamptz,
  revenuecat_app_user_id text,
  stripe_customer_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_entitlements_stripe_customer_id
  on public.user_entitlements (stripe_customer_id)
  where stripe_customer_id is not null;

create index if not exists idx_user_entitlements_revenuecat_user_id
  on public.user_entitlements (revenuecat_app_user_id)
  where revenuecat_app_user_id is not null;

alter table public.user_entitlements enable row level security;

drop policy if exists "Users can view own entitlements" on public.user_entitlements;
create policy "Users can view own entitlements"
  on public.user_entitlements
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
