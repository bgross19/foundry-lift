-- Foundry v2: Extend wearable providers for Wahoo Cloud (Plans API) & Fitbit Web API

alter table public.wearable_connections
  drop constraint if exists wearable_connections_provider_check;
alter table public.wearable_connections
  add constraint wearable_connections_provider_check
  check (provider in ('polar', 'oura', 'whoop', 'coros', 'wahoo', 'fitbit'));

alter table public.wearable_oauth_states
  drop constraint if exists wearable_oauth_states_provider_check;
alter table public.wearable_oauth_states
  add constraint wearable_oauth_states_provider_check
  check (provider in ('polar', 'oura', 'whoop', 'coros', 'wahoo', 'fitbit'));

alter table public.wearable_recovery_snapshots
  drop constraint if exists wearable_recovery_snapshots_provider_check;
alter table public.wearable_recovery_snapshots
  add constraint wearable_recovery_snapshots_provider_check
  check (
    provider in (
      'polar',
      'oura',
      'whoop',
      'coros',
      'wahoo',
      'fitbit',
      'apple_health',
      'health_connect'
    )
  );

alter table public.planned_workouts
  add column if not exists wahoo_plan_id text,
  add column if not exists wahoo_workout_id text;
