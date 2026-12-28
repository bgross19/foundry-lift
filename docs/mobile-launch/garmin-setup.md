# Garmin Connect Integration Runbook (Live as of `v2.46.0`)

Direct two-way **Garmin Connect** integration is **live in production** on Foundry (`wsjwfusjjpxpmtplsasq` / `https://app.foundrylift.com/`).

---

## Live Architecture (`v2.44.0` – `v2.46.0`)

1. **Database Migrations (Applied):**
   - [`supabase/migrations/009_garmin_integration.sql`](../../supabase/migrations/009_garmin_integration.sql): `public.garmin_connections`, `public.garmin_oauth_states`, `public.garmin_activities`, and `garmin_workout_id` / `garmin_schedule_id` columns on `public.planned_workouts`.
   - [`supabase/migrations/022_garmin_auto_sync.sql`](../../supabase/migrations/022_garmin_auto_sync.sql): `user_settings.preferences_json`, `user_settings.garmin_auto_sync`, `planned_workouts.garmin_synced_hash`, `garmin_connections.timezone`, RLS-locked `garmin_internal_cron_secrets`, and daily `pg_cron` job `foundry-garmin-rolling-sync` (`0 9 * * *` UTC = **4:00 AM EST**).

2. **Edge Function Secrets (`wsjwfusjjpxpmtplsasq`):**
   - `GARMIN_CLIENT_ID`: Issued in Garmin Connect Developer Portal (`Foundry` app)
   - `GARMIN_CLIENT_SECRET`: Issued in Garmin Connect Developer Portal (`Foundry` app)
   - `GARMIN_WEBHOOK_SECRET` *(optional)*: Shared secret checked on `x-garmin-webhook-secret` header or `?secret=` query param on `garmin-webhook`
   - *(Optional endpoint overrides: `GARMIN_AUTH_URL`, `GARMIN_TOKEN_URL`, `GARMIN_WELLNESS_API_BASE`, `GARMIN_TRAINING_API_BASE`.)*

3. **Deployed Edge Functions (`verify_jwt: false`):**
   - `garmin-bridge` (**v6**): OAuth 2.0 PKCE authorize/token exchange, token refresh, deregistration, Partner Training API v2 workout upload & calendar scheduling (`RUNNING`, `CYCLING`, and `STRENGTH_TRAINING` with `WorkoutRepeatStep` groups, target reps/holds, weights in kg + `POUND`/`KILOGRAM` display unit, and rest timers), rolling 4-day `sync_window` batching with content-hash diffing, nightly `cron_sync_all` roll-forward, and `get_recent_runs` / `get_recent_activities` (including `raw_summary`).
   - `garmin-webhook` (**v3**): Receives Garmin push notifications, auto-matches completed runs/rides/strength sessions onto same-day `planned_workouts`, and downloads/decodes `ACTIVITY - Activity Files` (`.FIT` `set` messages via `@garmin/fitsdk`) straight into `public.workouts`, `public.workout_exercises`, and `public.workout_sets`.
   - `delete-account`: Performs Garmin `/user/registration` deregistration and `garmin_*` purge on account deletion.

4. **Garmin Developer Portal & API Tools Endpoints:**
   - **OAuth Redirect URI (Web PWA & Native fallback):** `https://app.foundrylift.com/`
   - **Webhook Push URL:** `https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/garmin-webhook`
   - **Enabled Push Feeds (`apis.garmin.com/tools/endpoints`):**
     - `ACTIVITY - Activities`
     - `ACTIVITY - Activity Details`
     - `ACTIVITY - Activity Files` (`.FIT` strength set/rep/weight decoding)
     - `COMMON - Deregistrations`
     - `COMMON - User Permissions Change`
