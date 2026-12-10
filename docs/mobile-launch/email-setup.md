# Weekly Progress Emails & Scheduled Workout Reminders Setup Guide

This guide activates live email delivery for:
1. **Opt-In Weekly Progress Emails** (`weekly-digest` Edge Function, delivered on the athlete's chosen weekday, hour, and timezone)
2. **Scheduled Workout Email Reminders** (`planned_workouts` rows with `reminder_enabled = true`)

Until you complete these steps, all in-app scheduling, saved workout lineups, in-app reminder banners, and the **Preview Email** modal still work cleanly in Foundry.

---

## 1. Apply Database Migration `010`
Run [`supabase/migrations/010_scheduled_reminders_and_weekly_digest.sql`](../../supabase/migrations/010_scheduled_reminders_and_weekly_digest.sql) in the Supabase SQL Editor (or `supabase db push`) for project `wsjwfusjjpxpmtplsasq`.

---

## 2. Verify `foundrylift.com` in Resend
1. Create a free Resend account at https://resend.com (3,000 emails/month free tier).
2. Add sending domain `foundrylift.com` and add the SPF / DKIM TXT + MX DNS records inside **Cloudflare DNS → `foundrylift.com`**.
3. Ensure a **DMARC** TXT record exists on `_dmarc.foundrylift.com`:
   ```text
   v=DMARC1; p=none; rua=mailto:support@foundrylift.com; adkim=r; aspf=r;
   ```
4. Create an API key (`re_...`) with **Sending access** for `foundrylift.com`.

---

## 3. Configure Supabase Edge Function Secrets & Deploy
In **Supabase Dashboard → Edge Functions → Secrets** (or via CLI):
- `RESEND_API_KEY`: your Resend API key (`re_...`)
- `RESEND_FROM_EMAIL`: `Foundry <hello@foundrylift.com>`
- `DIGEST_CRON_SECRET`: a strong random string (e.g. generated via `openssl rand -hex 32`)

Deploy the Edge Function (`--no-verify-jwt` is needed so 1-click GET unsubscribe links and the `x-cron-secret` hourly cron trigger can invoke it):
```bash
supabase functions deploy weekly-digest --no-verify-jwt
```

---

## 4. Enable Hourly Delivery with Supabase `pg_cron`
Enable `pg_cron` and `pg_net` in **Supabase Dashboard → Database → Extensions**, then run in the SQL Editor (replacing `<YOUR_DIGEST_CRON_SECRET>` with your secret):

```sql
select cron.schedule(
  'foundry-weekly-digest-hourly',
  '5 * * * *',
  $$
  select net.http_post(
    url := 'https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/weekly-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<YOUR_DIGEST_CRON_SECRET>'
    ),
    body := jsonb_build_object('action', 'run_hourly_dispatch')
  );
  $$
);
```

This runs at `:05` past every UTC hour, matching each opted-in user's configured local weekday + hour and any pending scheduled workout reminders.

---

## 5. Verify End-to-End
1. Open Foundry **Settings → App Behavior & Theme → Weekly Progress Email (Opt-In)**.
2. Toggle it on, choose your weekday/time/timezone, and click **Send Test Email**.
3. Confirm you receive the **Foundry Weekly** email cleanly in your inbox and that clicking the footer **Unsubscribe** link (`https://app.foundrylift.com/unsubscribe?token=...`) loads cleanly.
