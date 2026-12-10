import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyStripeSignature(
  rawBody: string,
  sigHeader: string,
  secret: string
): Promise<boolean> {
  const parts = sigHeader.split(",").map((s) => s.trim());
  let timestamp = "";
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split("=");
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }

  if (!timestamp || signatures.length === 0) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signedPayload = `${timestamp}.${rawBody}`;
  const macBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(signedPayload)
  );
  const expectedHex = Array.from(new Uint8Array(macBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return signatures.some((sig) => constantTimeEqual(sig, expectedHex));
}

function mapStripeSubStatus(
  status: string
): "active" | "grace" | "expired" {
  if (status === "active" || status === "trialing") return "active";
  if (status === "past_due" || status === "unpaid") return "grace";
  return "expired";
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!webhookSecret || !supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Stripe webhook configuration missing" }, 500);
    }

    const sigHeader = req.headers.get("stripe-signature") ?? "";
    const rawBody = await req.text();
    const valid = await verifyStripeSignature(rawBody, sigHeader, webhookSecret);
    if (!valid) {
      return jsonResponse({ error: "Invalid Stripe signature" }, 400);
    }

    const event = JSON.parse(rawBody) as {
      type: string;
      data?: { object?: Record<string, unknown> };
    };
    const obj = event.data?.object ?? {};

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const nowIso = new Date().toISOString();

    if (event.type === "checkout.session.completed") {
      const metadata = (obj.metadata as Record<string, unknown> | undefined) ?? {};
      const userId = String(
        metadata.supabase_user_id ?? obj.client_reference_id ?? ""
      ).trim();
      const product = String(metadata.product ?? "app_unlock");
      const customerId = obj.customer ? String(obj.customer) : null;

      if (!userId) {
        return jsonResponse({ received: true, ignored: "missing_user_id" });
      }

      if (product === "app_unlock") {
        const paymentStatus = String(obj.payment_status ?? "");
        if (paymentStatus !== "paid" && paymentStatus !== "no_payment_required") {
          return jsonResponse({ received: true, ignored: "unpaid" });
        }
        const { error: dbErr } = await admin.from("user_entitlements").upsert({
          user_id: userId,
          app_unlocked: true,
          app_unlock_version: "v2",
          app_unlock_source: "stripe",
          app_unlocked_at: nowIso,
          ...(customerId ? { stripe_customer_id: customerId } : {}),
          updated_at: nowIso,
        });
        if (dbErr) {
          return jsonResponse({ error: dbErr.message }, 500);
        }
      } else if (
        product === "sync_pass_annual" ||
        product === "sync_pass_monthly"
      ) {
        const { error: dbErr } = await admin.from("user_entitlements").upsert({
          user_id: userId,
          sync_pass_status: "active",
          sync_pass_source: "stripe",
          ...(customerId ? { stripe_customer_id: customerId } : {}),
          updated_at: nowIso,
        });
        if (dbErr) {
          return jsonResponse({ error: dbErr.message }, 500);
        }
      }

      return jsonResponse({ received: true, event: event.type, product });
    }

    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const metadata = (obj.metadata as Record<string, unknown> | undefined) ?? {};
      const userIdFromMeta = metadata.supabase_user_id
        ? String(metadata.supabase_user_id)
        : null;
      const customerId = obj.customer ? String(obj.customer) : null;
      const periodEndSec = Number(obj.current_period_end ?? 0);
      const expiresAtIso =
        Number.isFinite(periodEndSec) && periodEndSec > 0
          ? new Date(periodEndSec * 1000).toISOString()
          : null;

      const nextStatus =
        event.type === "customer.subscription.deleted"
          ? "expired"
          : mapStripeSubStatus(String(obj.status ?? "active"));

      if (userIdFromMeta) {
        const { error: dbErr } = await admin.from("user_entitlements").upsert({
          user_id: userIdFromMeta,
          sync_pass_status: nextStatus,
          sync_pass_source: "stripe",
          sync_pass_expires_at: expiresAtIso,
          ...(customerId ? { stripe_customer_id: customerId } : {}),
          updated_at: nowIso,
        });
        if (dbErr) {
          return jsonResponse({ error: dbErr.message }, 500);
        }
      } else if (customerId) {
        const { error: dbErr } = await admin
          .from("user_entitlements")
          .update({
            sync_pass_status: nextStatus,
            sync_pass_source: "stripe",
            sync_pass_expires_at: expiresAtIso,
            updated_at: nowIso,
          })
          .eq("stripe_customer_id", customerId);
        if (dbErr) {
          return jsonResponse({ error: dbErr.message }, 500);
        }
      }

      return jsonResponse({ received: true, event: event.type, status: nextStatus });
    }

    return jsonResponse({ received: true, ignored: event.type });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Billing webhook error" },
      500
    );
  }
});
