# Polar, Oura & WHOOP Cloud API Setup Guide

Unlike Garmin and COROS (which require multi-week partner reviews), **Polar Flow**, **Oura Ring**, and **WHOOP** provide **self-service developer dashboards**. Once you add their Client ID + Client Secret to Supabase Edge Function Secrets, Foundry's **Settings → Watches & Recovery Wearables** buttons go live immediately.

---

## Common OAuth Redirect URIs (Register on Every App)
Add both URLs in each developer dashboard:
- **Web PWA:** `https://app.foundrylift.com/`
- **Native iOS / Android (Capacitor):** `com.foundrylift.app://auth-callback`

Privacy / Terms URLs (if requested):
- **Website:** `https://foundrylift.com`
- **Privacy:** `https://app.foundrylift.com/privacy.html`
- **Terms:** `https://app.foundrylift.com/terms.html`
- **Support:** `support@foundrylift.com`

---

## 1. Polar Flow (AccessLink API) — Instant Approval
1. Sign in with any Polar Flow account at **https://admin.polaraccesslink.com/**.
2. Click **Create new client**:
   - **Name:** `Foundry`
   - **Authorization callback URL:** `https://app.foundrylift.com/` *(and `com.foundrylift.app://auth-callback` if comma-separated is supported, or register a second client for mobile)*
   - **Terms & Scopes:** Accept terms (`accesslink.read_all`).
3. Copy **Client ID** and **Client Secret** into **Supabase Dashboard → Edge Functions → Secrets**:
   - `POLAR_CLIENT_ID`
   - `POLAR_CLIENT_SECRET`

---

## 2. Oura Ring (OAuth 2.0 API v2) — Instant Approval
1. Sign in at **https://cloud.ouraring.com/oauth/applications**.
2. Click **Create New Application**:
   - **Application Name:** `Foundry`
   - **Redirect URIs:** `https://app.foundrylift.com/` and `com.foundrylift.app://auth-callback`
   - **Scopes:** `daily`, `heartrate`, `personal`
3. Add to **Supabase Edge Functions → Secrets**:
   - `OURA_CLIENT_ID`
   - `OURA_CLIENT_SECRET`

---

## 3. WHOOP Developer API (v2) — Self-Service Approval
1. Sign in at **https://developer-dashboard.whoop.com/**.
2. Click **Create App**:
   - **Name:** `Foundry`
   - **Redirect URIs:** `https://app.foundrylift.com/` and `com.foundrylift.app://auth-callback`
   - **Scopes:** `read:recovery`, `read:sleep`, `read:cycles`, `read:profile`, `offline`
3. Add to **Supabase Edge Functions → Secrets**:
   - `WHOOP_CLIENT_ID`
   - `WHOOP_CLIENT_SECRET`

---

## Verification
After adding any pair of secrets above in Supabase, open **Settings → Watches & Recovery Wearables** inside Foundry and refresh. That provider badge immediately switches from **Setup Needed** to **Ready**, and linking pulls Readiness, Sleep duration/score, HRV, and Resting HR straight onto the **Train** readiness card.
