import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
    const priceAppUnlock = Deno.env.get("STRIPE_PRICE_APP_UNLOCK") ?? "";
    const foundingCouponId = Deno.env.get("STRIPE_FOUNDING_COUPON_ID") ?? "";
    const priceSyncAnnual = Deno.env.get("STRIPE_PRICE_SYNC_PASS_ANNUAL") ?? "";
    const priceSyncMonthly = Deno.env.get("STRIPE_PRICE_SYNC_PASS_MONTHLY") ?? "";

    const configured = Boolean(stripeSecretKey && priceAppUnlock);

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action ?? "");

    if (action === "get_config") {
      return jsonResponse({
        configured,
        foundingCouponConfigured: Boolean(foundingCouponId),
        hasAnnualSyncPrice: Boolean(priceSyncAnnual),
        hasMonthlySyncPrice: Boolean(priceSyncMonthly),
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

    const { data: existingEnt } = await supabase
      .from("user_entitlements")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();

    const stripeCustomerId = existingEnt?.stripe_customer_id
      ? String(existingEnt.stripe_customer_id)
      : null;

    if (action === "create_portal") {
      if (!stripeCustomerId) {
        return jsonResponse(
          { error: "No Stripe billing profile is linked to this account yet." },
          400
        );
      }
      const returnUrl = String(payload?.returnUrl ?? "");
      if (!returnUrl || !isAllowedRedirectUrl(returnUrl)) {
        return jsonResponse({ error: "Invalid redirect URL" }, 400);
      }

      const form = new URLSearchParams({
        customer: stripeCustomerId,
        return_url: returnUrl,
      });

      const portalRes = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeSecretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
      });

      const portalJson = await portalRes.json();
      if (!portalRes.ok || !portalJson?.url) {
        return jsonResponse(
          {
            error:
              portalJson?.error?.message ??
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

      let priceId = priceAppUnlock;
      let mode: "payment" | "subscription" = "payment";

      if (product === "sync_pass_annual") {
        priceId = priceSyncAnnual;
        mode = "subscription";
      } else if (product === "sync_pass_monthly") {
        priceId = priceSyncMonthly;
        mode = "subscription";
      }

      if (!priceId) {
        return jsonResponse(
          { error: `Stripe Price ID not configured for product "${product}".` },
          400
        );
      }

      const form = new URLSearchParams({
        mode,
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
        "line_items[0][price]": priceId,
        "line_items[0][quantity]": "1",
        "metadata[supabase_user_id]": user.id,
        "metadata[product]": product,
      });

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

      if (product === "app_unlock" && applyFoundingPromo && foundingCouponId) {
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

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Stripe checkout error" },
      500
    );
  }
});
