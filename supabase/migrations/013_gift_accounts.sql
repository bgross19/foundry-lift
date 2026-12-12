-- Foundry: Gift Accounts (`gift_purchases`)
-- Users can buy a one-time Gift Lifetime App Unlock for someone else,
-- send them a gift email / redeem URL (`?gift=GIFT-XXXX-XXXX`), and recipients claim with 1 click.

create table if not exists public.gift_purchases (
  id uuid primary key default gen_random_uuid(),
  gift_code text not null unique,
  purchaser_user_id uuid references auth.users(id) on delete set null,
  purchaser_email text not null default '',
  sender_name text not null default '',
  recipient_name text not null default '',
  recipient_email text not null default '',
  personal_note text not null default '',
  stripe_checkout_session_id text unique,
  amount_cents integer not null default 0 check (amount_cents >= 0),
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'paid', 'redeemed', 'refunded')),
  redeemed_by_user_id uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_gift_purchases_code_upper
  on public.gift_purchases (upper(gift_code));

create index if not exists idx_gift_purchases_purchaser
  on public.gift_purchases (purchaser_user_id, created_at desc)
  where purchaser_user_id is not null;

alter table public.gift_purchases enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'gift_purchases'
      and policyname = 'Users can view own purchased or redeemed gifts'
  ) then
    create policy "Users can view own purchased or redeemed gifts"
      on public.gift_purchases
      for select
      to authenticated
      using (
        (select auth.uid()) = purchaser_user_id
        or (select auth.uid()) = redeemed_by_user_id
      );
  end if;
end
$$;
