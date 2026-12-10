# Stripe Web Checkout & Billing Activation Guide (Model 2)

Foundry keeps `BILLING_ENFORCEMENT_ENABLED = false` (`src/lib/featureFlags.ts`) during Early Access so users can train freely on `app.foundrylift.com` while you finish setting up Stripe and mobile stores. When you are ready to accept web payments via Stripe (keeping ~97% per sale vs 15–30% App Store fees):

---

## 1. Apply the Entitlements Table Migration
Run [`supabase/migrations/008_user_entitlements.sql`](../../supabase/migrations/008_user_entitlements.sql) in the Supabase SQL Editor (or `supabase db push`) on project `wsjwfusjjpxpmtplsasq`.

---

## 2. Create Products, Prices & Founding Coupon in Stripe Dashboard
1. **Product 1 — Foundry Lifetime App Unlock (`foundry_app_unlock_v2`)**:
   - One-time price: **$24.99 USD** (`STRIPE_PRICE_APP_UNLOCK`)
   - Enable Apple Pay, Google Pay, Link, and Card under Stripe Checkout Payment Methods.
2. **Founding Member Coupon (`FOUNDING`)**:
   - Create a **$5.00 USD off** fixed-amount coupon (`once`) with customer-facing promo code `FOUNDING`, and copy the Stripe Coupon ID (`STRIPE_FOUNDING_COUPON_ID`).
   - Controlled in Foundry by `FOUNDING_MEMBER_PROMO_ENABLED` in `src/lib/featureFlags.ts`.
3. **Product 2 — Optional Cloud & Watch Sync Pass**:
   - Recurring Annual price: **$14.99 / year** (`STRIPE_PRICE_SYNC_PASS_ANNUAL`)
   - Recurring Monthly price: **$1.99 / month** (`STRIPE_PRICE_SYNC_PASS_MONTHLY`)

---

## 3. Configure Supabase Secrets & Deploy Functions
Set secrets in **Supabase Dashboard → Edge Functions → Secrets**:
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_APP_UNLOCK`
- `STRIPE_FOUNDING_COUPON_ID`
- `STRIPE_PRICE_SYNC_PASS_ANNUAL`
- `STRIPE_PRICE_SYNC_PASS_MONTHLY`

Deploy:
- `stripe-checkout`
- `billing-webhook` (disable JWT verification on `billing-webhook` since Stripe signs requests via `Stripe-Signature` header)

In Stripe **Developers → Webhooks**, add endpoint:
- URL: `https://wsjwfusjjpxpmtplsasq.supabase.co/functions/v1/billing-webhook`
- Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`

---

## 4. Enable Enforcement When Ready
Set `BILLING_ENFORCEMENT_ENABLED: boolean = true` in `src/lib/featureFlags.ts` once your test purchase succeeds end-to-end. Canceling the optional Sync Pass updates `sync_pass_status = 'expired'` while preserving `app_unlocked = true` forever.
