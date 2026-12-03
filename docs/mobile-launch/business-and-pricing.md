# Foundry Operating Costs, Pricing Strategy & Billing Architecture

Because Foundry’s core intelligence (workout generation, progressive overload, muscle freshness math, training pace zones, and binary `.fit` encoding) runs **directly on the athlete’s device** with a lightweight Postgres/Edge-Function backend, operating costs remain minimal as the user base grows.

---

## 1. Operating Cost Breakdown

### A. Fixed & Launch Overhead (0 – 2,000 Active Users): ~\$50–\$100 / month
| Item | Cost | Notes |
|---|---|---|
| **Supabase Pro** | **\$25 / mo** | Needed for production availability (Free tier pauses after 7 days inactivity). Includes 100,000 MAU, 8 GB Postgres DB, 250 GB egress, daily backups, and 2M Edge Function calls. |
| **Static Web Hosting & Domain** | **\$1–\$2 / mo** | Cloudflare Pages / GitHub Pages / Vercel free tier + ~\$12–\$15/yr custom domain (e.g. `foundrylift.com`). |
| **Transactional Email** | **\$0 – \$20 / mo** | Resend or Postmark for auth, password resets, and team alerts (free tier up to ~3,000 emails/mo). |
| **App Store & Play Store** | **~\$9 / mo** | Apple Developer Program (\$99/yr) + Google Play Console (\$25 one-time). |
| **LLC Formation** | **~\$100–\$150 setup** | Required for business legal separation, App Store company enrollment, and Garmin Starter API business verification. |
| **General Liability / E&O Insurance** | **\$35 – \$60 / mo** | Recommended once collecting paid subscriptions alongside Terms of Service and fitness liability disclosures. |

### B. Variable Fees (Only Paid on Revenue)
- **Apple App Store & Google Play IAP:** **15%** commission once enrolled in both Apple App Store Small Business Program and Google Play 15% Tier (<\$1M/yr revenue).
- **Web Subscriptions (Stripe):** **2.9% + \$0.30** per charge — ideal for **Coach / Team** plans, since coaches manage rosters on desktop/web anyway.
- **RevenueCat (Cross-Platform Entitlement Sync):** **\$0/mo** up to \$2,500/mo MTR, then **1%** to unify iOS, Android, and Web subscriptions.
- **Third-Party Watch APIs:**
  - Intervals.icu Bridge: free developer API access for athlete-connected accounts.
  - Garmin Connect Developer Program: Starter Access is free while launching; commercial MAU pricing applies later only at Enterprise scale.

### C. Scaling Efficiency (5,000 – 10,000+ Active Users)
With zero per-workout LLM inference calls and zero video CDN streaming costs, infrastructure stays around **\$100–\$250/month** (~**\$0.02–\$0.05 per active user/month**).

---

## 2. Recommended Undercut Pricing Model

Conventional strength apps cost \$15.99/mo (\$95.99/yr), while legacy endurance calendars cost \$19.95/mo (\$134.99/yr) — forcing hybrid athletes to pay **\$200+/year** across disconnected platforms, while coaching suites charge **\$19–\$55+/mo** plus per-athlete fees.

Foundry can cleanly undercut the market with a simple 3-tier structure:

### Tier 1: Free Forever (Growth & Coach Flywheel)
- Offline strength & mobility tracking, standard training splits, equipment presets, and basic workout history.
- **Coached Athletes Join Free:** Any athlete invited by a paying **Foundry Coach** gets full hybrid calendar + workout prescription access at no extra cost — creating an organic word-of-mouth acquisition loop whenever a coach onboards a team or training group.

### Tier 2: Foundry Pro — **\$4.99 / mo** or **\$39.99 / yr** (~\$3.33 / mo)
- Everything in Free plus:
  - Hybrid Run Calendar + Structured Workout Builder & Pace Zone Calculator
  - Proactive hybrid strength adaptation (48h Long Run / Key session awareness & Race Taper Deload)
  - Multi-device Supabase Cloud Sync
  - Strava two-way structured `.fit` exports & GPS watch `.fit` workout exports (plus Phase 1B/3 direct watch sync)
- **Optional Launch Boost:** **Founding Member Lifetime Pass (\$79–\$89 one-time)** capped at early adopters — selling ~10–15 passes covers first-year LLC, domain, and store fees immediately.

### Tier 3: Foundry Coach & Teams (Web-Billed via Stripe)
- **Coach Starter — \$14.99 / mo** (or **\$149 / yr**): Up to **10 active athletes**, unlimited training groups, reusable multi-week hybrid templates, unified compliance dashboard.
- **Coach / Team Pro — \$29.00 / mo** (or **\$290 / yr**): Up to **100 active athletes**, ideal for high school XC/Track squads, club coaches, and high-volume hybrid/marathon coaching businesses.

---

## 3. Break-Even & Margin Projections

- **Break-Even Point (~\$100/mo overhead):**
  - ~**30 annual Pro subscribers** (\$39.99/yr), **OR**
  - **4 Coach Pro accounts** (\$29/mo).
- **Modest Indie Milestone (250 Annual Pro + 15 Coach Pro):**
  - **Gross Revenue:** ~\$1,270 / month (~\$15,200 / yr)
  - **Platform + Payment Fees (~12% blended):** ~\$150 / month
  - **Infrastructure + Insurance:** ~\$100 / month
  - **Net Margin:** **~\$1,000+ / month (~80% net margin)**

---

## 4. Technical Billing Architecture (When Ready to Monetize)

1. **`user_entitlements` Table in Supabase (RLS Read-Only for Owner)**:
   - Columns: `user_id uuid primary key`, `plan text check (plan in ('free', 'pro', 'coach_starter', 'coach_pro', 'lifetime'))`, `athlete_seat_limit integer not null default 0`, `source text` (`'stripe' | 'apple' | 'google' | 'promo'`), `status text` (`'active' | 'past_due' | 'canceled'`), `current_period_end timestamptz`.
   - Enforce `athlete_seat_limit` inside `accept_coach_invite()` and RLS/Edge Functions before creating active roster seats.
   - Allow `status = 'active'` linked athletes to access Coach-prescribed workouts without needing their own Pro subscription.
2. **Webhook Edge Function (`billing-webhook`)**:
   - Receives verified **Stripe** (web checkout & coach plans) and **RevenueCat** (iOS App Store & Google Play IAP) webhook events and updates `user_entitlements` using the Supabase Service Role key.
3. **Client Gating Helper (`src/lib/entitlements.ts`)**:
   - Reads cached entitlements + offline grace period so gym/track offline sessions never lock out paying athletes in dead zones.
