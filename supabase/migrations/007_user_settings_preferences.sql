-- Foundry v2.18: Cross-device sync for extended user preferences & hybrid/coach settings

alter table public.user_settings
  add column if not exists preferences_json jsonb not null default '{}'::jsonb;
