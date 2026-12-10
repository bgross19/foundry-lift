# Foundry Operating Costs, Model 2 Pricing Strategy & Billing Architecture

Because Foundry’s core intelligence (workout generation, progressive overload, muscle freshness math, training pace zones, and binary `.fit` encoding) runs **directly on the athlete’s device** with a lightweight Postgres/Edge-Function backend, operating costs remain minimal as the user base grows.

---

## 1. Operating Cost Breakdown

### A. Fixed & Launch Overhead (0 – 2,000 Active Users): ~$50–$100 / month
| Item | Cost | Notes |
|---|---|---|
| **Supabase Pro** | **$25 / mo** | Production availability (prevents 7-day inactivity pause). Includes 100,000 MAU, 8 GB Postgres DB, 250 GB egress, daily backups, and 2M Edge Function calls. |
| **Cloudflare Workers & Domain** | **~$1–$2 / mo** | Free-tier Cloudflare Workers Static Assets hosting (`foundrylift.com` landing showcase + `app.foundrylift.com` PWA) + custom domain registration (~$12–$15/yr) + free Cloudflare Email Routing (`support@foundrylift.com`). |
| **Transactional Email** | **$0 – $20 / mo** | Resend or Postmark for auth & password resets when scaling past Supabase’s built-in quota. |
| **App Store & Play Store** | **~$9 / mo** | Apple Developer Program ($99/yr) + Google Play Console ($25 one-time). |
| **Bebop Solutions LLC** | **Formed** | Indiana LLC formed for business legal separation, Apple/Google company enrollment (D-U-N-S submitted), and Garmin Connect Business Access review. |
| **General Liability / E&O Insurance** | **$35 – $60 / mo** | Recommended once collecting paid unlocks alongside Terms of Service and fitness liability disclosures. |

### B. Variable Fees (Only Paid on Revenue)
- **Apple App Store & Google Play IAP:** **15%** commission once enrolled in the Apple App Store Small Business Program and Google Play 15% Tier (<$1M/yr revenue).
- **Web Checkout (Stripe):** **2.9% + $0.30** per charge for direct web purchases.
- **RevenueCat (Cross-Platform Entitlement Sync):** **$0/mo** up to $2,500/mo MTR, then **1%** to unify iOS, Android, and Web entitlements.
- **Third-Party Watch APIs:**
  - Intervals.icu Bridge: free developer API access for athlete-connected accounts.
  - Garmin Connect Developer Program: Business Access application submitted (`Activity API` + `Training API`).

### C. Scaling Efficiency (5,000 – 10,000+ Active Users)
With zero per-workout LLM inference calls and zero video CDN streaming costs, per-athlete infrastructure stays around **$0.02–$0.05 per active user/month** — making a one-time app purchase highly profitable.

---

## 2. Locked Monetization Model — Model 2 ("Buy Once, Optional Sync Pass")

Instead of competing on bloated $15–$20/month SaaS subscriptions that anyone can feel resentful paying for, Foundry differentiates itself as a **software product you actually own** — paired with a transparent optional server pass only for users who want live cloud and third-party watch infrastructure.

### Tier 1: Free 7-Day Trial (`TRIAL_DURATION_DAYS = 7`)
- Full offline access to all strength, mobility, and run features during evaluation with **no credit card required**.
- Interactive Demo Mode (`?demo=1`) remains available anytime with pre-loaded hybrid sample data.

### Tier 2: Foundry Lifetime App Unlock — **$24.99 One-Time** (**$19.99 Founding Members**) (`foundry_app_unlock_v2` / `foundry_app_unlock_v2_founding`)
- **Type:** Non-consumable IAP (Apple App Store / Google Play) + one-time Stripe web checkout, scoped to **Foundry v2**.
- **Founding Member Discount Mechanism:** Toggle `FOUNDING_MEMBER_PROMO_ENABLED` in `src/lib/featureFlags.ts` (`true` -> `$19.99` via `foundry_app_unlock_v2_founding` store SKU or Stripe `$5`-off promo code `FOUNDING`; flip to `false` to return all checkout links and UI badges to standard `$24.99` via `foundry_app_unlock_v2`). Uses `getActiveAppUnlockOffer()` in `src/data/pricing.ts`.
- **Includes permanently offline:**
  - All training splits (`PPL`, `Runner`, `Torso/Limbs`, `Upper/Lower`, `Full Body`, `Custom`), repeat-or-shuffle week generation, and customizable isolation set defaults.
  - Saved granular gym equipment profiles (`Home Gym`, `Commercial Gym`, `School Gym`, `Body Weight Workout`) across 4 collapsible categories and 12 specific machine toggles.
  - Smart progressive overload + RPE-aware weight/rep logic, barbell plate calculator, 3s-countdown mobility timer, readiness-targeted mobility, and 100+ custom movement illustrations.
  - Structured run workout builder, 5-zone pace calculator, 48h pre-long-run & race-taper leg volume adaptation, and unlimited local `.fit` / JSON / CSV exports.
  - **Zero ads, zero tracking, zero recurring fee to open the app.**

### Tier 3: Optional Cloud & Live Watch Sync Pass — **$14.99 / year** (or **$1.99 / mo**) (`foundry_sync_pass_annual` / `foundry_sync_pass_monthly`)
- **Type:** Optional auto-renewable pass (IAP / Stripe) that transparently pays for hosted infrastructure & third-party API maintenance:
  - Encrypted multi-device Supabase cloud backup & restore.
  - Live Strava auto-sync & automatic planned-run matching.
  - Live Watch Calendar & Activity Sync (Intervals.icu & upcoming Garmin Connect Training/Activity APIs).
- **Anti-Lock-In Promise:** Canceling or skipping the Sync Pass **never locks a buyer out** of Foundry v2 or their local training logs.

### Coaching & Teams (Shelved for TempoHQ)
- Coaching & Team workflows remain preserved in source behind `COACHING_FEATURES_ENABLED = false` (`src/lib/featureFlags.ts`) so Foundry stays sharply focused on solo hybrid athletes. Coaching & team rosters will launch separately under Bebop Solutions LLC's **TempoHQ** platform (with a future optional athlete "Connect TempoHQ" crossover).

---

## 3. Break-Even & Realistic Indie Volume Projections

- **Break-Even Point (~$100/mo fixed overhead):**
  - ~**5 new $24.99 buyers / month** (~$21.24 net after 15% store fee) or ~**6 new $19.99 Founding Member buyers / month**, **OR**
  - ~**80 active annual Sync Pass holders** ($14.99/yr), **OR** a realistic mix of **4 new buyers + 25 active Sync Pass holders**.
- **Realistic Indie Year-1 Milestones (Non-Viral Organic / Niche Store Discovery):**
  - **Modest Year 1 (~150–400 paid buyers, ~35% Sync Pass attach rate):** ~$3,500 – $10,000+ gross (~$2,800 – $8,300 net at ~80%+ margin).
  - **Established Niche Hybrid App (1,500+ cumulative buyers, 500+ active Sync Pass holders):** ~$2,500–$4,000+ monthly steady cash flow across new app unlocks + annual Sync Pass renewals with ~2 hours/week of async maintenance.

---

## 4. Technical Billing Architecture (Foundational Plumbing Ready)

1. **Feature Flag Guards (`src/lib/featureFlags.ts`)**:
   - `BILLING_ENFORCEMENT_ENABLED: boolean = false` keeps Early Access / Web / Beta builds completely unlocked until Apple IAP, Google Play Billing, and Stripe webhooks are configured and verified.
   - `FOUNDING_MEMBER_PROMO_ENABLED: boolean = true` switches `getActiveAppUnlockOffer()` cleanly between `$19.99` Founding Members (`foundry_app_unlock_v2_founding` / `FOUNDING`) and standard `$24.99` (`foundry_app_unlock_v2`).
2. **Canonical Pricing Constants & Pure Entitlement Resolver (`src/data/pricing.ts`, `src/lib/entitlements.ts`)**:
   - Defines `MODEL_2_PRICING` (`$24.99` `foundry_app_unlock_v2`, `$19.99` `foundry_app_unlock_v2_founding`, `$14.99/yr` `foundry_sync_pass_annual`, `$1.99/mo` `foundry_sync_pass_monthly`, 7-day trial, 7-day offline grace window).
   - `resolveEntitlementAccess()` guarantees a valid `appUnlocked` user retains `canUseApp === true` offline forever regardless of `syncPassStatus`, while granting a 7-day offline grace period (`SYNC_PASS_OFFLINE_GRACE_MS`) on Sync Pass renewals so dead-zone weight rooms never disrupt training.
3. **`user_entitlements` Table in Supabase (`supabase/migrations/008_user_entitlements.sql`)**:
   - Columns: `user_id uuid primary key references auth.users(id) on delete cascade`, `app_unlocked boolean`, `app_unlock_version text`, `app_unlock_source` (`'apple' | 'google' | 'stripe' | 'promo'`), `app_unlocked_at timestamptz`, `sync_pass_status` (`'none' | 'active' | 'grace' | 'expired'`), `sync_pass_source`, `sync_pass_expires_at timestamptz`, `revenuecat_app_user_id text`, `stripe_customer_id text`, `created_at`, `updated_at`.
   - Protected by RLS: `SELECT` only for `authenticated` (`(select auth.uid()) = user_id`), zero client write policies (only `service_role` webhook Edge Functions can grant or update entitlements), and included in `supabase/functions/delete-account/index.ts`.
4. **Future Webhook Edge Function (`billing-webhook`)**:
   - When billing turns on (`BILLING_ENFORCEMENT_ENABLED = true`), a `billing-webhook` Edge Function will verify **RevenueCat** (iOS non-consumable IAP + Google Play IAP + Sync Pass) and **Stripe** (web checkout) signed events and upsert rows into `public.user_entitlements`.
