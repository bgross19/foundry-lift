# COROS Partner API Application & Activation Guide

Foundry's direct COROS OAuth 2.0 scaffold is wired into `supabase/functions/wearables-bridge` (`provider: "coros"`). Because COROS requires Partner API review (similar to Garmin Connect), submit the form below now while using **Intervals.icu Watch Sync** for immediate COROS workout pushing.

---

## 1. Copy-Paste Partner Application Answers

- **Portal / Contact Page:** [COROS Open API / Developer Portal](https://open.coros.com) (or `api@coros.com` via COROS Support)
- **Company / Legal Entity:** `Bebop Solutions LLC`
- **Tax ID / EIN:** `[Your EIN]` *(look up your LLC IRS CP 575 / EIN confirmation letter before submitting)*
- **Support / Developer Contact Email:** `support@foundrylift.com`
- **Application Name:** `Foundry`
- **Website / App URL:** `https://foundrylift.com`
- **Web App URL:** `https://app.foundrylift.com`
- **Privacy Policy URL:** `https://app.foundrylift.com/privacy.html`
- **Terms of Service URL:** `https://app.foundrylift.com/terms.html`

### Short Product Description (copy-paste)
> Foundry (by Bebop Solutions LLC) is a progressive-overload strength, mobility, physical therapy, and hybrid running web & mobile training app (`foundrylift.com` / `app.foundrylift.com`). We help strength-and-run athletes coordinate running volume and structured interval workouts alongside lower-body lifting fatigue, muscle readiness, and recovery.

### Intended API Usage / Scopes (copy-paste)
> Two-way athlete training sync via OAuth 2.0:
> 1. Read completed running activities, daily sleep/HRV recovery metrics, and resting heart rate so Foundry can adjust lower-body lifting readiness and training load recommendations.
> 2. Push athlete-scheduled structured running workouts and training calendar plans to the user's COROS account.
> No data is resold, shared with third parties, or used for advertising; athletes can disconnect or purge all stored COROS tokens and metrics in one click inside Settings.

### OAuth 2.0 Redirect URIs
- `https://app.foundrylift.com/`
- `com.foundrylift.app://auth-callback`

---

## 2. Activation Steps (Once Approved)

Set these secrets in **Supabase Dashboard → Edge Functions → Secrets** (or CLI):
- `COROS_CLIENT_ID`
- `COROS_CLIENT_SECRET`
- *(Optional overrides if COROS assigns regional endpoints)*: `COROS_AUTH_URL`, `COROS_TOKEN_URL`, `COROS_API_BASE`

As soon as `COROS_CLIENT_ID` and `COROS_CLIENT_SECRET` are saved, **Settings → Watches & Recovery Wearables → COROS** automatically switches from **Awaiting API Approval** to **Connect COROS**.
