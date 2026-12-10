# Garmin Connect Activation Guide (Post-Approval Runbook)

All client, Edge Function, database schema, OAuth 2.0 PKCE, and Training API v2 wiring for direct **Garmin Connect** sync is built into Foundry. Once Garmin approves Business Access (`Activity API` + `Training API`), activate it in 4 quick steps:

---

## 1. Apply the Database Migration
Run [`supabase/migrations/009_garmin_integration.sql`](../../supabase/migrations/009_garmin_integration.sql) in the Supabase SQL Editor (or via `supabase db push`) on project `wsjwfusjjpxpmtplsasq`. This creates:
- `public.garmin_connections` (owner-only RLS + partial index on `garmin_user_id`)
- `public.garmin_oauth_states` (short-lived PKCE verifier store, owner-only RLS)
- `public.garmin_activities` (webhook-ingested Garmin runs, owner read/delete RLS)
- `garmin_workout_id` and `garmin_schedule_id` columns on `public.planned_workouts`

---

## 2. Configure Edge Function Secrets
In Supabase Dashboard → **Edge Functions → Secrets** (or `supabase secrets set`):
- `GARMIN_CLIENT_ID`: Consumer/Client ID issued in Garmin Connect Developer Portal
- `GARMIN_CLIENT_SECRET`: Client Secret issued in Garmin Connect Developer Portal
- `GARMIN_WEBHOOK_SECRET` *(optional)*: Shared secret checked on `x-garmin-webhook-secret` header or `?secret=` query param on `garmin-webhook`

*(Optional endpoint overrides if Garmin assigns sandbox/staging URLs during evaluation: `GARMIN_AUTH_URL`, `GARMIN_TOKEN_URL`, `GARMIN_WELLNESS_API_BASE`, `GARMIN_TRAINING_API_BASE`.)*

---

## 3. Deploy the Edge Functions
Deploy the three Garmin-aware Edge Functions:
- `garmin-bridge` (OAuth 2.0 PKCE authorize/token exchange, token refresh, deregistration, Training API v2 workout upload + calendar schedule)
- `garmin-webhook` (receives Garmin `activities`, `activityDetails`, `userPermissionsChange`, and `deregistrations` push events)
- `delete-account` (includes Garmin `/user/registration` deregistration & `garmin_*` purge steps)

---

## 4. Register Redirect URIs & Webhook URL in Garmin Developer Portal
- **OAuth Redirect URIs**:
  - Web PWA: `https://app.foundrylift.com/`
  - Native iOS / Android (Capacitor): `com.foundrylift.app://auth-callback`
- **Activity / Permission / Deregistration Webhook URL**:
  - `https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/garmin-webhook`
  - *(If using `GARMIN_WEBHOOK_SECRET`, append `?secret=<your-secret>` if Garmin doesn't pass custom headers.)*

Once `GARMIN_CLIENT_ID` and `GARMIN_CLIENT_SECRET` are set, Settings automatically switches from **Awaiting API Approval** to **Connect with Garmin**, and connecting unlocks 1-tap **Garmin** workout push on planned runs in **Plan**.
