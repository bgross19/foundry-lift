import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ADJUSTMENT_WINDOW_SEC = 30 * 24 * 60 * 60;
const REFERRAL_REWARD_CENTS = 750;
const REFERRAL_MAX_REWARDED = 10;
const REFERRAL_MAX_CREDIT_CENTS = 7500;
const REFERRAL_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateGiftCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let part1 = "";
  let part2 = "";
  for (let i = 0; i < 4; i++) {
    part1 += REFERRAL_ALPHABET[bytes[i] % REFERRAL_ALPHABET.length];
    part2 += REFERRAL_ALPHABET[bytes[i + 4] % REFERRAL_ALPHABET.length];
  }
  return `GIFT-${part1}-${part2}`;
}

function normalizeGiftCodeInput(raw: string): string | null {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (/^GIFT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(clean)) return clean;
  const alnum = clean.replace(/-/g, "");
  if (/^[A-Z0-9]{8}$/.test(alnum)) {
    return `GIFT-${alnum.slice(0, 4)}-${alnum.slice(4)}`;
  }
  return null;
}

function generateReferralCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += REFERRAL_ALPHABET[bytes[i] % REFERRAL_ALPHABET.length];
  }
  return out;
}

function normalizeEmailForAntiAbuse(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) return trimmed;
  let local = trimmed.slice(0, atIdx);
  let domain = trimmed.slice(atIdx + 1);
  // Strip +tag sub-addressing across all email domains
  const plusIdx = local.indexOf("+");
  if (plusIdx >= 0) local = local.slice(0, plusIdx);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") {
    local = local.replaceAll(".", "");
  }
  return `${local}@${domain}`;
}

async function ensureUserReferralCode(
  admin: ReturnType<typeof createClient>,
  userId: string
): Promise<string | null> {
  const { data: row } = await admin
    .from("user_entitlements")
    .select("referral_code")
    .eq("user_id", userId)
    .maybeSingle();

  if (row?.referral_code) {
    return String(row.referral_code).toUpperCase();
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateReferralCode();
    const { error } = await admin.from("user_entitlements").upsert({
      user_id: userId,
      referral_code: candidate,
      updated_at: new Date().toISOString(),
    });
    if (!error) return candidate;
    if (error.code !== "23505") break;
  }

  const { data: retryRow } = await admin
    .from("user_entitlements")
    .select("referral_code")
    .eq("user_id", userId)
    .maybeSingle();
  return retryRow?.referral_code ? String(retryRow.referral_code).toUpperCase() : null;
}

async function flushPendingReferralCredit(params: {
  admin: ReturnType<typeof createClient>;
  stripeSecretKey: string;
  userId: string;
  stripeCustomerId: string;
  pendingCents: number;
  earnedCents?: number;
}): Promise<boolean> {
  const { admin, stripeSecretKey, userId, stripeCustomerId, pendingCents, earnedCents = 0 } = params;
  if (!stripeSecretKey || !stripeCustomerId || pendingCents <= 0) return false;

  const txnForm = new URLSearchParams({
    amount: String(-pendingCents),
    currency: "usd",
    description: "Foundry Lift referral credit (50% Annual Sync Pass per referral)",
    "metadata[supabase_user_id]": userId,
  });

  const txnRes = await fetch(
    `https://api.stripe.com/v1/customers/${encodeURIComponent(stripeCustomerId)}/balance_transactions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": `flush-ref-${userId}-${earnedCents}-${pendingCents}`,
      },
      body: txnForm.toString(),
    }
  );
  if (!txnRes.ok) return false;

  await admin
    .from("user_entitlements")
    .update({
      referral_credit_pending_cents: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
  return true;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isAllowedRedirectUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (
      u.protocol === "https:" &&
      (u.hostname === "app.foundrylift.com" || u.hostname === "foundrylift.com")
    ) {
      return true;
    }
    if (
      u.protocol === "http:" &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

interface ChargeCandidate {
  chargeId: string;
  amountNetCents: number;
  target50Cents: number;
  refundCents: number;
}

function resolveTarget50CentsForCharge(
  amountNetCents: number,
  priceIds: {
    appUnlock: string;
    syncAnnual: string;
    syncMonthly: string;
  }
): number | null {
  // Known Foundry Lift full / Founding prices in cents:
  // App Unlock: 2499 regular / 1999 founding -> 50% of regular = 1250
  // Annual Sync Pass: 1499 -> 50% = 750
  // Monthly Sync Pass: 199 -> 50% = 100
  if (amountNetCents === 2499 || amountNetCents === 1999) return 1250;
  if (amountNetCents === 1499) return 750;
  if (amountNetCents === 199) return 100;
  void priceIds;
  return null;
}

async function inspectStripeAdjustmentEligibility(params: {
  admin: ReturnType<typeof createClient>;
  userId: string;
  appUnlocked: boolean;
  stripeSecretKey: string;
  stripeCustomerId: string;
  tempohqCouponId: string;
  priceIds: { appUnlock: string; syncAnnual: string; syncMonthly: string };
}): Promise<{
  chargeCandidates: ChargeCandidate[];
  subIdsToDiscount: string[];
}> {
  const {
    admin,
    userId,
    appUnlocked,
    stripeSecretKey,
    stripeCustomerId,
    tempohqCouponId,
    priceIds,
  } = params;
  const cutoffSec = Math.floor(Date.now() / 1000) - ADJUSTMENT_WINDOW_SEC;

  const [chargesRes, subsRes, giftRes] = await Promise.all([
    fetch(
      `https://api.stripe.com/v1/charges?customer=${encodeURIComponent(stripeCustomerId)}&limit=15`,
      { headers: { Authorization: `Bearer ${stripeSecretKey}` } }
    ),
    fetch(
      `https://api.stripe.com/v1/subscriptions?customer=${encodeURIComponent(stripeCustomerId)}&status=all&limit=10`,
      { headers: { Authorization: `Bearer ${stripeSecretKey}` } }
    ),
    admin
      .from("gift_purchases")
      .select("stripe_checkout_session_id, stripe_payment_intent_id")
      .eq("purchaser_user_id", userId),
  ]);

  const chargesJson = chargesRes.ok ? await chargesRes.json() : { data: [] };
  const subsJson = subsRes.ok ? await subsRes.json() : { data: [] };
  const giftPaymentIntents = new Set<string>();
  for (const g of giftRes.data ?? []) {
    if (g.stripe_payment_intent_id) {
      giftPaymentIntents.add(String(g.stripe_payment_intent_id));
    }
  }

  const chargeCandidates: ChargeCandidate[] = [];
  let appUnlockCandidatesIncluded = 0;
  for (const ch of Array.isArray(chargesJson?.data) ? chargesJson.data : []) {
    if (!ch?.paid || ch?.status !== "succeeded") continue;
    if (Number(ch.created ?? 0) < cutoffSec) continue;
    const chMeta = (ch.metadata as Record<string, unknown> | undefined) ?? {};
    if (String(chMeta.product ?? "") === "gift_app_unlock") continue;
    const piId = ch.payment_intent ? String(ch.payment_intent) : "";
    if (piId && giftPaymentIntents.has(piId)) continue;

    const captured = Number(ch.amount_captured ?? ch.amount ?? 0);
    const refunded = Number(ch.amount_refunded ?? 0);
    const net = captured - refunded;
    if (net <= 0) continue;

    const isUnlockAmount = net === 2499 || net === 1999;
    if (isUnlockAmount) {
      if (!appUnlocked || appUnlockCandidatesIncluded >= 1) continue;
      appUnlockCandidatesIncluded += 1;
    }

    const target50 = resolveTarget50CentsForCharge(net, priceIds);
    if (target50 == null || net <= target50) continue;

    chargeCandidates.push({
      chargeId: String(ch.id),
      amountNetCents: net,
      target50Cents: target50,
      refundCents: net - target50,
    });
  }

  const subIdsToDiscount: string[] = [];
  for (const sub of Array.isArray(subsJson?.data) ? subsJson.data : []) {
    if (sub?.status !== "active" && sub?.status !== "trialing") continue;
    const existingCoupon = sub?.discount?.coupon?.id;
    if (existingCoupon !== tempohqCouponId && sub?.id) {
      subIdsToDiscount.push(String(sub.id));
    }
  }

  return { chargeCandidates, subIdsToDiscount };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const apiKey =
      req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const supabase = createClient(supabaseUrl, apiKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(token);

    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const admin = serviceKey ? createClient(supabaseUrl, serviceKey) : supabase;

    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
    const priceAppUnlock = Deno.env.get("STRIPE_PRICE_APP_UNLOCK") ?? "";
    const foundingCouponId = Deno.env.get("STRIPE_FOUNDING_COUPON_ID") ?? "";
    const tempohqCouponId =
      Deno.env.get("STRIPE_TEMPOHQ_COUPON_ID") ?? "TEMPOHQ_50_FOREVER";
    const priceSyncAnnual = Deno.env.get("STRIPE_PRICE_SYNC_PASS_ANNUAL") ?? "";
    const priceSyncMonthly = Deno.env.get("STRIPE_PRICE_SYNC_PASS_MONTHLY") ?? "";

    const configured = Boolean(stripeSecretKey && priceAppUnlock);

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action ?? "");

    if (action === "get_config") {
      return jsonResponse({
        configured,
        foundingCouponConfigured: Boolean(foundingCouponId),
        tempohqCouponConfigured: Boolean(tempohqCouponId),
        hasAnnualSyncPrice: Boolean(priceSyncAnnual),
        hasMonthlySyncPrice: Boolean(priceSyncMonthly),
      });
    }

    if (action === "get_referral_summary") {
      const referralCode = await ensureUserReferralCode(admin, user.id);
      const [{ data: refEnt }, { count: signedUpPendingCount }] = await Promise.all([
        admin
          .from("user_entitlements")
          .select(
            "referral_code, referred_by_user_id, referral_credit_earned_cents, referral_credit_pending_cents, referral_rewarded_count"
          )
          .eq("user_id", user.id)
          .maybeSingle(),
        admin
          .from("referrals")
          .select("id", { count: "exact", head: true })
          .eq("referrer_user_id", user.id)
          .eq("status", "signed_up"),
      ]);

      const finalCode = refEnt?.referral_code
        ? String(refEnt.referral_code).toUpperCase()
        : referralCode ?? "";

      return jsonResponse({
        referralCode: finalCode,
        shareUrl: finalCode ? `https://foundrylift.com/?ref=${finalCode}` : "",
        rewardedCount: Number(refEnt?.referral_rewarded_count ?? 0),
        signedUpPendingCount: Number(signedUpPendingCount ?? 0),
        maxRewardedCount: REFERRAL_MAX_REWARDED,
        creditEarnedCents: Number(refEnt?.referral_credit_earned_cents ?? 0),
        creditPendingCents: Number(refEnt?.referral_credit_pending_cents ?? 0),
        rewardPerReferralCents: REFERRAL_REWARD_CENTS,
        maxCreditCents: REFERRAL_MAX_CREDIT_CENTS,
        isReferredFriend: Boolean(refEnt?.referred_by_user_id),
      });
    }

    if (action === "claim_referral") {
      const rawCode = String(payload?.code ?? "").trim().toUpperCase();
      if (!/^[A-Z0-9_-]{4,24}$/.test(rawCode)) {
        return jsonResponse({ claimed: false, reason: "invalid_code" });
      }

      const { data: callerEnt } = await admin
        .from("user_entitlements")
        .select("referred_by_user_id, app_unlocked")
        .eq("user_id", user.id)
        .maybeSingle();

      if (callerEnt?.referred_by_user_id) {
        return jsonResponse({ claimed: false, alreadyReferred: true });
      }
      if (callerEnt?.app_unlocked) {
        return jsonResponse({ claimed: false, reason: "already_unlocked" });
      }

      const { data: referrerEnt } = await admin
        .from("user_entitlements")
        .select("user_id, referral_code")
        .ilike("referral_code", rawCode)
        .maybeSingle();

      if (!referrerEnt?.user_id || !referrerEnt?.referral_code) {
        return jsonResponse({ claimed: false, reason: "invalid_code" });
      }
      if (referrerEnt.user_id === user.id) {
        return jsonResponse({ claimed: false, reason: "self_referral" });
      }

      const { data: referrerAuth } = await admin.auth.admin.getUserById(
        String(referrerEnt.user_id)
      );
      const callerNormEmail = normalizeEmailForAntiAbuse(user.email ?? "");
      const referrerNormEmail = normalizeEmailForAntiAbuse(
        referrerAuth?.user?.email ?? ""
      );
      if (callerNormEmail && referrerNormEmail && callerNormEmail === referrerNormEmail) {
        return jsonResponse({ claimed: false, reason: "self_referral" });
      }

      const nowIso = new Date().toISOString();
      const { error: insertErr } = await admin.from("referrals").insert({
        referrer_user_id: referrerEnt.user_id,
        referred_user_id: user.id,
        referral_code: String(referrerEnt.referral_code).toUpperCase(),
        status: "signed_up",
      });

      if (insertErr) {
        if (insertErr.code === "23505") {
          return jsonResponse({ claimed: false, alreadyReferred: true });
        }
        return jsonResponse({ error: insertErr.message }, 500);
      }

      const { error: entUpdErr } = await admin.from("user_entitlements").upsert({
        user_id: user.id,
        referred_by_user_id: referrerEnt.user_id,
        referred_at: nowIso,
        updated_at: nowIso,
      });
      if (entUpdErr) {
        return jsonResponse({ error: entUpdErr.message }, 500);
      }

      return jsonResponse({ claimed: true, friendFreeSyncMonths: 3 });
    }

    if (action === "list_gifts") {
      const { data: giftRows, error: listErr } = await admin
        .from("gift_purchases")
        .select(
          "id, gift_code, recipient_name, recipient_email, personal_note, status, amount_cents, created_at, redeemed_at"
        )
        .eq("purchaser_user_id", user.id)
        .in("status", ["paid", "redeemed"])
        .order("created_at", { ascending: false })
        .limit(25);

      if (listErr) {
        return jsonResponse({ error: listErr.message }, 500);
      }

      const gifts = (giftRows ?? []).map((g) => ({
        id: String(g.id),
        giftCode: String(g.gift_code),
        recipientName: String(g.recipient_name ?? ""),
        recipientEmail: String(g.recipient_email ?? ""),
        personalNote: String(g.personal_note ?? ""),
        status: String(g.status),
        amountCents: Number(g.amount_cents ?? 0),
        createdAt: String(g.created_at),
        redeemedAt: g.redeemed_at ? String(g.redeemed_at) : null,
        redeemUrl: `https://app.foundrylift.com/?gift=${encodeURIComponent(
          String(g.gift_code)
        )}`,
      }));
      return jsonResponse({ gifts });
    }

    if (action === "redeem_gift") {
      const normalized = normalizeGiftCodeInput(String(payload?.code ?? ""));
      if (!normalized) {
        return jsonResponse({ redeemed: false, reason: "invalid" });
      }

      const { data: callerEnt } = await admin
        .from("user_entitlements")
        .select("app_unlocked")
        .eq("user_id", user.id)
        .maybeSingle();

      if (callerEnt?.app_unlocked) {
        return jsonResponse({ redeemed: false, reason: "already_unlocked" });
      }

      const { data: giftRow } = await admin
        .from("gift_purchases")
        .select(
          "id, gift_code, sender_name, recipient_name, personal_note, status, redeemed_by_user_id"
        )
        .ilike("gift_code", normalized)
        .maybeSingle();

      if (!giftRow?.id) {
        return jsonResponse({ redeemed: false, reason: "invalid" });
      }
      if (giftRow.status === "redeemed") {
        return jsonResponse({
          redeemed: false,
          reason:
            giftRow.redeemed_by_user_id === user.id
              ? "already_unlocked"
              : "already_redeemed",
        });
      }
      if (giftRow.status !== "paid") {
        return jsonResponse({ redeemed: false, reason: String(giftRow.status) });
      }

      const nowIso = new Date().toISOString();
      const { data: claimedGift, error: claimErr } = await admin
        .from("gift_purchases")
        .update({
          status: "redeemed",
          redeemed_by_user_id: user.id,
          redeemed_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", giftRow.id)
        .eq("status", "paid")
        .select("id")
        .maybeSingle();

      if (claimErr) {
        return jsonResponse({ error: claimErr.message }, 500);
      }
      if (!claimedGift?.id) {
        return jsonResponse({ redeemed: false, reason: "already_redeemed" });
      }

      const { error: entErr } = await admin.from("user_entitlements").upsert({
        user_id: user.id,
        app_unlocked: true,
        app_unlock_version: "v2",
        app_unlock_source: "stripe",
        app_unlocked_at: nowIso,
        updated_at: nowIso,
      });
      if (entErr) {
        return jsonResponse({ error: entErr.message }, 500);
      }

      return jsonResponse({
        redeemed: true,
        giftCode: String(giftRow.gift_code),
        senderName: String(giftRow.sender_name ?? ""),
        recipientName: String(giftRow.recipient_name ?? ""),
        personalNote: String(giftRow.personal_note ?? ""),
      });
    }

    if (!configured) {
      return jsonResponse(
        {
          error:
            "Stripe secrets not configured yet. Set STRIPE_SECRET_KEY and STRIPE_PRICE_* in Supabase Edge Function Secrets.",
        },
        400
      );
    }

    const [{ data: existingEnt }, { data: activeTempoLink }] = await Promise.all([
      admin
        .from("user_entitlements")
        .select(
          "app_unlocked, stripe_customer_id, tempohq_discount_eligible, tempohq_adjustment_claimed_at, referred_by_user_id, referral_credit_earned_cents, referral_credit_pending_cents"
        )
        .eq("user_id", user.id)
        .maybeSingle(),
      admin
        .from("tempohq_links")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    const stripeCustomerId = existingEnt?.stripe_customer_id
      ? String(existingEnt.stripe_customer_id)
      : null;
    // Require an active TempoHQ link at checkout/adjustment time so disconnected accounts cannot keep the 50% discount
    const isTempoHqDiscountEligible = Boolean(activeTempoLink);

    if (action === "check_tempohq_adjustment") {
      const alreadyClaimed = Boolean(existingEnt?.tempohq_adjustment_claimed_at);
      if (alreadyClaimed || !activeTempoLink || !stripeCustomerId || !tempohqCouponId) {
        return jsonResponse({
          eligible: false,
          estimatedRefundCents: 0,
          eligibleChargesCount: 0,
          willDiscountActiveSubscription: false,
          alreadyClaimed,
        });
      }

      const { chargeCandidates, subIdsToDiscount } =
        await inspectStripeAdjustmentEligibility({
          admin,
          userId: user.id,
          appUnlocked: Boolean(existingEnt?.app_unlocked),
          stripeSecretKey,
          stripeCustomerId,
          tempohqCouponId,
          priceIds: {
            appUnlock: priceAppUnlock,
            syncAnnual: priceSyncAnnual,
            syncMonthly: priceSyncMonthly,
          },
        });

      const estimatedRefundCents = chargeCandidates.reduce(
        (sum, c) => sum + c.refundCents,
        0
      );

      return jsonResponse({
        eligible: chargeCandidates.length > 0 || subIdsToDiscount.length > 0,
        estimatedRefundCents,
        eligibleChargesCount: chargeCandidates.length,
        willDiscountActiveSubscription: subIdsToDiscount.length > 0,
        alreadyClaimed: false,
      });
    }

    if (action === "claim_tempohq_adjustment") {
      if (!activeTempoLink) {
        return jsonResponse(
          { error: "Connect your TempoHQ account first to claim the 50% adjustment." },
          403
        );
      }
      if (existingEnt?.tempohq_adjustment_claimed_at) {
        return jsonResponse(
          { error: "Your one-time TempoHQ 50% adjustment has already been claimed." },
          409
        );
      }
      if (!stripeCustomerId || !tempohqCouponId) {
        return jsonResponse(
          { error: "No prior Stripe purchase found on this account." },
          400
        );
      }

      const { chargeCandidates, subIdsToDiscount } =
        await inspectStripeAdjustmentEligibility({
          admin,
          userId: user.id,
          appUnlocked: Boolean(existingEnt?.app_unlocked),
          stripeSecretKey,
          stripeCustomerId,
          tempohqCouponId,
          priceIds: {
            appUnlock: priceAppUnlock,
            syncAnnual: priceSyncAnnual,
            syncMonthly: priceSyncMonthly,
          },
        });

      if (chargeCandidates.length === 0 && subIdsToDiscount.length === 0) {
        return jsonResponse(
          {
            error:
              "No undiscounted Stripe charges from the last 30 days or full-price active Sync Pass found.",
          },
          400
        );
      }

      let subscriptionDiscounted = false;
      for (const subId of subIdsToDiscount) {
        const subForm = new URLSearchParams({
          "discounts[0][coupon]": tempohqCouponId,
        });
        const subUpdRes = await fetch(`https://api.stripe.com/v1/subscriptions/${subId}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${stripeSecretKey}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: subForm.toString(),
        });
        if (subUpdRes.ok) subscriptionDiscounted = true;
      }

      let refundedCents = 0;
      const refundIds: string[] = [];
      for (const cand of chargeCandidates) {
        const refForm = new URLSearchParams({
          charge: cand.chargeId,
          amount: String(cand.refundCents),
          reason: "requested_by_customer",
          "metadata[reason]": "tempohq_50_price_adjustment",
          "metadata[supabase_user_id]": user.id,
        });
        const refRes = await fetch("https://api.stripe.com/v1/refunds", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${stripeSecretKey}`,
            "Content-Type": "application/x-www-form-urlencoded",
            "Idempotency-Key": `tempohq-adj-${user.id}-${cand.chargeId}`,
          },
          body: refForm.toString(),
        });
        const refJson = await refRes.json().catch(() => ({}));
        if (!refRes.ok || !refJson?.id) {
          return jsonResponse(
            {
              error:
                refJson?.error?.message ??
                `Stripe partial refund failed (${refRes.status})`,
            },
            400
          );
        }
        refundIds.push(String(refJson.id));
        refundedCents += cand.refundCents;
      }

      const nowIso = new Date().toISOString();
      await admin
        .from("user_entitlements")
        .update({
          tempohq_discount_eligible: true,
          tempohq_adjustment_claimed_at: nowIso,
          tempohq_adjustment_refund_id: refundIds[0] ?? null,
          tempohq_adjustment_amount_cents: refundedCents,
          updated_at: nowIso,
        })
        .eq("user_id", user.id);

      return jsonResponse({
        claimed: true,
        refundedCents,
        refundIds,
        subscriptionDiscounted,
      });
    }

    if (action === "create_portal") {
      if (!stripeCustomerId) {
        return jsonResponse(
          { error: "No Stripe billing profile is linked to this account yet." },
          400
        );
      }
      const returnUrl = String(payload?.returnUrl ?? "");
      const flow = String(payload?.flow ?? "default");
      if (!returnUrl || !isAllowedRedirectUrl(returnUrl)) {
        return jsonResponse({ error: "Invalid redirect URL" }, 400);
      }

      const createStandardPortal = async () => {
        const form = new URLSearchParams({
          customer: stripeCustomerId,
          return_url: returnUrl,
        });
        return fetch("https://api.stripe.com/v1/billing_portal/sessions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${stripeSecretKey}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: form.toString(),
        });
      };

      let portalRes: Response | null = null;
      let portalJson: Record<string, unknown> = {};

      if (flow === "switch_annual" && priceSyncAnnual) {
        const subsRes = await fetch(
          `https://api.stripe.com/v1/subscriptions?customer=${encodeURIComponent(stripeCustomerId)}&status=all&limit=10`,
          { headers: { Authorization: `Bearer ${stripeSecretKey}` } }
        );
        const subsData = subsRes.ok ? await subsRes.json().catch(() => ({ data: [] })) : { data: [] };
        const activeSub = (Array.isArray(subsData?.data) ? subsData.data : []).find(
          (s: { status?: string }) => s?.status === "trialing" || s?.status === "active"
        );
        const subItem = activeSub?.items?.data?.[0];
        if (activeSub?.id && subItem?.id && subItem?.price?.id !== priceSyncAnnual) {
          const confirmReturnUrl = `${returnUrl}${returnUrl.includes("?") ? "&" : "?"}billing=success`;
          const flowForm = new URLSearchParams({
            customer: stripeCustomerId,
            return_url: returnUrl,
            "flow_data[type]": "subscription_update_confirm",
            "flow_data[subscription_update_confirm][subscription]": String(activeSub.id),
            "flow_data[subscription_update_confirm][items][0][id]": String(subItem.id),
            "flow_data[subscription_update_confirm][items][0][price]": priceSyncAnnual,
            "flow_data[subscription_update_confirm][items][0][quantity]": "1",
            "flow_data[after_completion][type]": "redirect",
            "flow_data[after_completion][redirect][return_url]": confirmReturnUrl,
          });
          portalRes = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${stripeSecretKey}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: flowForm.toString(),
          });
          portalJson = (await portalRes.json().catch(() => ({}))) as Record<string, unknown>;
          if (!portalRes.ok || !portalJson?.url) {
            portalRes = null;
            portalJson = {};
          }
        }
      }

      if (!portalRes) {
        portalRes = await createStandardPortal();
        portalJson = (await portalRes.json().catch(() => ({}))) as Record<string, unknown>;
      }

      if (!portalRes.ok || !portalJson?.url) {
        const stripeErr = portalJson?.error as { message?: string } | undefined;
        return jsonResponse(
          {
            error:
              stripeErr?.message ??
              `Stripe portal creation failed (${portalRes.status})`,
          },
          400
        );
      }

      return jsonResponse({ url: portalJson.url });
    }

    if (action === "create_checkout") {
      const product = String(payload?.product ?? "app_unlock");
      const successUrl = String(payload?.successUrl ?? "");
      const cancelUrl = String(payload?.cancelUrl ?? "");
      const applyFoundingPromo = Boolean(payload?.applyFoundingPromo);

      if (!successUrl || !cancelUrl) {
        return jsonResponse({ error: "successUrl and cancelUrl are required" }, 400);
      }
      if (!isAllowedRedirectUrl(successUrl) || !isAllowedRedirectUrl(cancelUrl)) {
        return jsonResponse({ error: "Invalid redirect URL" }, 400);
      }

      const isBundleTrial = product === "app_unlock_with_sync_trial";
      if (
        (product === "app_unlock" || isBundleTrial) &&
        Boolean(existingEnt?.app_unlocked)
      ) {
        return jsonResponse(
          { error: "Foundry App Unlock is already active on your account." },
          409
        );
      }
      let priceId = priceAppUnlock;
      let mode: "payment" | "subscription" = "payment";

      if (isBundleTrial) {
        if (!priceAppUnlock || !priceSyncMonthly) {
          return jsonResponse(
            {
              error:
                'Stripe Price IDs for both app unlock and monthly sync pass are required for "app_unlock_with_sync_trial".',
            },
            400
          );
        }
        mode = "subscription";
      } else if (product === "sync_pass_annual") {
        priceId = priceSyncAnnual;
        mode = "subscription";
      } else if (product === "sync_pass_monthly") {
        priceId = priceSyncMonthly;
        mode = "subscription";
      }

      if (!isBundleTrial && !priceId) {
        return jsonResponse(
          { error: `Stripe Price ID not configured for product "${product}".` },
          400
        );
      }

      if (stripeCustomerId && Number(existingEnt?.referral_credit_pending_cents ?? 0) > 0) {
        await flushPendingReferralCredit({
          admin,
          stripeSecretKey,
          userId: user.id,
          stripeCustomerId,
          pendingCents: Number(existingEnt?.referral_credit_pending_cents ?? 0),
          earnedCents: Number(existingEnt?.referral_credit_earned_cents ?? 0),
        });
      }

      const isReferredFriend = Boolean(existingEnt?.referred_by_user_id);
      const bundleTrialDays = isReferredFriend ? 90 : 30;
      const submitMessage = isBundleTrial
        ? isReferredFriend
          ? "Foundry Lift (Bebop Solutions LLC). Friend Invite applied: you pay only the one-time App Unlock today. Sync Pass is $0 for 3 months (90 days), then renews monthly — cancel anytime in Settings → Billing."
          : "Foundry Lift (Bebop Solutions LLC). You pay only the one-time App Unlock today. Sync Pass is $0 for 30 days, then renews monthly — cancel anytime in Settings → Billing."
        : "Foundry Lift is operated by Bebop Solutions LLC. Manage or cancel anytime in Settings → Billing.";

      const form = new URLSearchParams({
        mode,
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
        "metadata[supabase_user_id]": user.id,
        "metadata[product]": product,
        "branding_settings[display_name]": "Foundry Lift",
        "branding_settings[background_color]": "#F4F6FA",
        "branding_settings[button_color]": "#E94A27",
        "branding_settings[font_family]": "inter",
        "branding_settings[border_style]": "rounded",
        "branding_settings[icon][type]": "url",
        "branding_settings[icon][url]": "https://foundrylift.com/icon-192.png",
        "custom_text[submit][message]": submitMessage,
      });

      if (isBundleTrial) {
        form.set("line_items[0][price]", priceAppUnlock);
        form.set("line_items[0][quantity]", "1");
        form.set("line_items[1][price]", priceSyncMonthly);
        form.set("line_items[1][quantity]", "1");
        form.set("subscription_data[trial_period_days]", String(bundleTrialDays));
        form.set("subscription_data[metadata][bundle_sync_trial]", "true");
        form.set("subscription_data[metadata][trial_days]", String(bundleTrialDays));
      } else {
        form.set("line_items[0][price]", priceId);
        form.set("line_items[0][quantity]", "1");
      }

      if (stripeCustomerId) {
        form.set("customer", stripeCustomerId);
      } else if (user.email) {
        form.set("customer_email", user.email);
      }

      if (mode === "payment" && !stripeCustomerId) {
        form.set("customer_creation", "always");
      } else if (mode === "subscription") {
        form.set("subscription_data[metadata][supabase_user_id]", user.id);
        form.set("subscription_data[metadata][product]", product);
      }

      // 50% TempoHQ Runner discount overrides Founding Member promo (never stacks)
      if (isTempoHqDiscountEligible && tempohqCouponId) {
        form.set("discounts[0][coupon]", tempohqCouponId);
      } else if (
        (product === "app_unlock" || product === "app_unlock_with_sync_trial") &&
        applyFoundingPromo &&
        foundingCouponId
      ) {
        form.set("discounts[0][coupon]", foundingCouponId);
      } else {
        form.set("allow_promotion_codes", "true");
      }

      const sessionRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeSecretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
      });

      const sessionJson = await sessionRes.json();
      if (!sessionRes.ok || !sessionJson?.url) {
        return jsonResponse(
          {
            error:
              sessionJson?.error?.message ??
              `Stripe Checkout creation failed (${sessionRes.status})`,
          },
          400
        );
      }

      return jsonResponse({ url: sessionJson.url });
    }

    if (action === "create_gift_checkout") {
      const successUrl = String(payload?.successUrl ?? "");
      const cancelUrl = String(payload?.cancelUrl ?? "");
      const applyFoundingPromo = Boolean(payload?.applyFoundingPromo);
      const recipientEmail = String(payload?.recipientEmail ?? "")
        .trim()
        .toLowerCase()
        .slice(0, 120);
      const recipientName = String(payload?.recipientName ?? "").trim().slice(0, 80);
      const senderName = String(payload?.senderName ?? "").trim().slice(0, 80);
      const personalNote = String(payload?.personalNote ?? "").trim().slice(0, 280);

      if (!successUrl || !cancelUrl) {
        return jsonResponse({ error: "successUrl and cancelUrl are required" }, 400);
      }
      if (!isAllowedRedirectUrl(successUrl) || !isAllowedRedirectUrl(cancelUrl)) {
        return jsonResponse({ error: "Invalid redirect URL" }, 400);
      }
      if (recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
        return jsonResponse({ error: "Please enter a valid recipient email address." }, 400);
      }

      let createdGift: { id: string; gift_code: string } | null = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidateCode = generateGiftCode();
        const { data: inserted, error: insertErr } = await admin
          .from("gift_purchases")
          .insert({
            gift_code: candidateCode,
            purchaser_user_id: user.id,
            purchaser_email: (user.email ?? "").trim().toLowerCase(),
            sender_name: senderName,
            recipient_name: recipientName,
            recipient_email: recipientEmail,
            personal_note: personalNote,
            status: "pending_payment",
          })
          .select("id, gift_code")
          .single();

        if (!insertErr && inserted?.id) {
          createdGift = {
            id: String(inserted.id),
            gift_code: String(inserted.gift_code),
          };
          break;
        }
        if (insertErr?.code !== "23505") {
          return jsonResponse(
            { error: insertErr?.message ?? "Unable to initialize gift record." },
            500
          );
        }
      }

      if (!createdGift) {
        return jsonResponse({ error: "Could not allocate a unique gift code." }, 500);
      }

      const form = new URLSearchParams({
        mode: "payment",
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
        "line_items[0][price]": priceAppUnlock,
        "line_items[0][quantity]": "1",
        "metadata[supabase_user_id]": user.id,
        "metadata[product]": "gift_app_unlock",
        "metadata[gift_id]": createdGift.id,
        "metadata[gift_code]": createdGift.gift_code,
        "payment_intent_data[metadata][product]": "gift_app_unlock",
        "payment_intent_data[metadata][foundry_user_id]": user.id,
        "payment_intent_data[metadata][gift_id]": createdGift.id,
        "branding_settings[display_name]": "Foundry Lift",
        "branding_settings[background_color]": "#F4F6FA",
        "branding_settings[button_color]": "#E94A27",
        "branding_settings[font_family]": "inter",
        "branding_settings[border_style]": "rounded",
        "branding_settings[icon][type]": "url",
        "branding_settings[icon][url]": "https://foundrylift.com/icon-192.png",
        "custom_text[submit][message]":
          "Foundry Lift Gift (Bebop Solutions LLC). One-time gift of Lifetime Foundry App Unlock — you will never be billed again for this gift.",
      });

      if (stripeCustomerId) {
        form.set("customer", stripeCustomerId);
      } else {
        if (user.email) form.set("customer_email", user.email);
        form.set("customer_creation", "always");
      }

      if (applyFoundingPromo && foundingCouponId) {
        form.set("discounts[0][coupon]", foundingCouponId);
      } else {
        form.set("allow_promotion_codes", "true");
      }

      const sessionRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeSecretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
      });

      const sessionJson = await sessionRes.json();
      if (!sessionRes.ok || !sessionJson?.url) {
        return jsonResponse(
          {
            error:
              sessionJson?.error?.message ??
              `Stripe Gift Checkout creation failed (${sessionRes.status})`,
          },
          400
        );
      }

      if (sessionJson?.id) {
        await admin
          .from("gift_purchases")
          .update({
            stripe_checkout_session_id: String(sessionJson.id),
            updated_at: new Date().toISOString(),
          })
          .eq("id", createdGift.id);
      }

      return jsonResponse({ url: sessionJson.url, giftCode: createdGift.gift_code });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Stripe checkout error" },
      500
    );
  }
});
