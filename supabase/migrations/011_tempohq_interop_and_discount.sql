-- Foundry: TempoHQ Interoperability (`tempohq_links`, `planned_workouts.source`),
-- 50% TempoHQ Runner Discount, and Self-Serve Retroactive Price Adjustment.

-- 1. Track workout source on planned_workouts
alter table public.planned_workouts
  add column if not exists source text not null default 'manual'
    check (source in ('manual', 'plan', 'coach', 'tempohq')),
  add column if not exists external_source_id text;

create unique index if not exists idx_planned_workouts_user_source_ext
  on public.planned_workouts (user_id, source, external_source_id)
  where external_source_id is not null;

-- 2. Track TempoHQ 50% runner discount eligibility and one-time retroactive adjustment
alter table public.user_entitlements
  add column if not exists tempohq_discount_eligible boolean not null default false,
  add column if not exists tempohq_discount_verified_at timestamptz,
  add column if not exists tempohq_adjustment_claimed_at timestamptz,
  add column if not exists tempohq_adjustment_refund_id text,
  add column if not exists tempohq_adjustment_amount_cents integer;

-- 3. Server-only TempoHQ link registry (sync_token never exposed to browser clients)
create table if not exists public.tempohq_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tempohq_link_id text not null,
  tempohq_program_id text not null,
  team_name text not null default '',
  athlete_name text not null default '',
  sync_token text not null,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_sync_count integer not null default 0,
  updated_at timestamptz not null default now()
);

revoke all on table public.tempohq_links from public, anon, authenticated;
alter table public.tempohq_links enable row level security;
