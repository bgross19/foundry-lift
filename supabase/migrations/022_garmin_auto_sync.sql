-- Foundry v2.44.0: Rolling 4-Day Garmin Connect Auto-Sync + Nightly pg_cron Roll-Forward

alter table public.user_settings
  add column if not exists preferences_json jsonb not null default '{}'::jsonb,
  add column if not exists garmin_auto_sync boolean not null default true;

alter table public.planned_workouts
  add column if not exists garmin_synced_hash text;

alter table public.garmin_connections
  add column if not exists timezone text not null default 'America/Indiana/Indianapolis';

create table if not exists public.garmin_internal_cron_secrets (
  id text primary key default 'default',
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  created_at timestamptz not null default now()
);

insert into public.garmin_internal_cron_secrets (id)
values ('default')
on conflict (id) do nothing;

revoke all on table public.garmin_internal_cron_secrets from public, anon, authenticated;
grant select on table public.garmin_internal_cron_secrets to service_role;

alter table public.garmin_internal_cron_secrets enable row level security;

drop policy if exists "garmin_internal_cron_secrets_service_only" on public.garmin_internal_cron_secrets;
create policy "garmin_internal_cron_secrets_service_only"
  on public.garmin_internal_cron_secrets
  for select to service_role
  using (true);

do $$
begin
  if exists (select 1 from cron.job where jobname = 'foundry-garmin-rolling-sync') then
    perform cron.unschedule('foundry-garmin-rolling-sync');
  end if;
end $$;

select cron.schedule(
  'foundry-garmin-rolling-sync',
  '0 9 * * *',
  $cron$
  select net.http_post(
    url := 'https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/garmin-bridge',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-garmin-cron-secret', (select secret from public.garmin_internal_cron_secrets where id = 'default')
    ),
    body := '{"action":"cron_sync_all","days":4}'::jsonb
  );
  $cron$
);
