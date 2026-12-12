-- Foundry: Refer a Friend Program
-- Referred friend gets 3 months (90 days) Sync Pass free when opting in with App Unlock.
-- Referrer earns $7.50 Stripe Customer Credit (50% of $14.99/yr Annual Sync Pass) per paid unlock,
-- stacking up to 10 rewarded referrals ($75.00 / 5 years cap).

alter table public.user_entitlements
  add column if not exists referral_code text,
  add column if not exists referred_by_user_id uuid references auth.users(id) on delete set null,
  add column if not exists referred_at timestamptz,
  add column if not exists referral_credit_earned_cents integer not null default 0
    check (referral_credit_earned_cents >= 0 and referral_credit_earned_cents <= 7500),
  add column if not exists referral_credit_pending_cents integer not null default 0
    check (referral_credit_pending_cents >= 0 and referral_credit_pending_cents <= 7500),
  add column if not exists referral_rewarded_count integer not null default 0
    check (referral_rewarded_count >= 0 and referral_rewarded_count <= 10);

create unique index if not exists idx_user_entitlements_referral_code
  on public.user_entitlements (upper(referral_code))
  where referral_code is not null;

create index if not exists idx_user_entitlements_referred_by
  on public.user_entitlements (referred_by_user_id)
  where referred_by_user_id is not null;

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid not null unique references auth.users(id) on delete cascade,
  referral_code text not null,
  status text not null default 'signed_up'
    check (status in ('signed_up', 'rewarded', 'capped')),
  reward_cents integer not null default 0 check (reward_cents >= 0),
  stripe_balance_txn_id text,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  constraint referrals_no_self_referral check (referrer_user_id <> referred_user_id)
);

create index if not exists idx_referrals_referrer_status
  on public.referrals (referrer_user_id, status);

alter table public.referrals enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'referrals'
      and policyname = 'Users can view own referrals'
  ) then
    create policy "Users can view own referrals"
      on public.referrals
      for select
      to authenticated
      using (
        (select auth.uid()) = referrer_user_id
        or (select auth.uid()) = referred_user_id
      );
  end if;
end
$$;
