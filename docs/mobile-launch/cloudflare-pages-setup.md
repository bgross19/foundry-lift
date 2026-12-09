# Cloudflare Hosting & Deployment Guide — Foundry (Bebop Solutions LLC)

> **Workers Static Assets (Active):** Root [`wrangler.jsonc`](../../wrangler.jsonc) serves **Cloudflare Workers Static Assets** at the live primary domain `https://foundrylift.com` (`www.foundrylift.com` 301-redirects to apex; `https://foundry-lift.bgross19.workers.dev` remains active as the `workers.dev` route) using `npm run build:pages` + `npx wrangler deploy`.

Moving web hosting from GitHub Pages to **Cloudflare Workers Static Assets / Pages** complies with commercial SaaS terms, provides unlimited static bandwidth on the free tier, and serves Foundry from your root domain (`/`).

---

## 1. Create the Cloudflare Pages Project
1. Log in to the **Cloudflare Dashboard** -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
2. Select repository **`bgross19/foundry-lift`** and set:
   - **Production branch:** `main`
   - **Framework preset:** `None` (or `Vite`)
   - **Build command:** `npm run build:pages` *(or standard `npm run build` — `vite.config.ts` also auto-detects `CF_PAGES=1` and sets `base: '/'`)*
   - **Build output directory:** `dist`
3. Under **Environment variables (Production & Preview)** add:
   - `NODE_VERSION` = `22`
   - `VITE_SUPABASE_URL` = *(same value as GitHub Actions `vars.VITE_SUPABASE_URL`)*
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = *(same value as GitHub Actions `vars.VITE_SUPABASE_PUBLISHABLE_KEY`)*

---

## 2. Custom Domain, Email Routing & Clean Legal URLs
1. `foundrylift.com` is declared directly in `wrangler.jsonc` under `routes` (`"custom_domain": true`) and bound to the `foundry-lift` Worker (`www.foundrylift.com` 301-redirects to `https://foundrylift.com`), while `support@foundrylift.com` is routed via Cloudflare Email Routing.
2. Included files in `public/`:
   - `public/_headers` configures security headers and immutable caching for `/assets/*` while keeping `/sw.js`, `/sw-notifications.js`, and `/manifest.webmanifest` always revalidated.
   - `wrangler.jsonc` (`"not_found_handling": "single-page-application"` with default HTML handling) natively serves `/privacy` -> `privacy.html`, `/terms` -> `terms.html`, `/support` -> `support.html`, and SPA routes without a `public/_redirects` file (which triggers Wrangler loop error `100324`).

---

## 3. Update OAuth Redirects After Connecting Domain
Once `foundrylift.com` is active:
1. **Supabase Dashboard -> Authentication -> URL Configuration**:
   - Update **Site URL** to `https://foundrylift.com/`.
   - Add `https://foundrylift.com/**` (and `https://foundry-lift.bgross19.workers.dev/**` if desired) to **Redirect URLs**.
2. **Strava API Application Settings (`strava.com/settings/api`)**:
   - Update **Authorization Callback Domain** to `foundrylift.com`.

---

## 4. Retire GitHub Pages (When Ready)
Once verified on Cloudflare Pages and DNS is pointed cleanly, disable GitHub Pages in GitHub -> **Settings -> Pages** so commercial traffic serves exclusively through Cloudflare Pages under **Bebop Solutions LLC**.
