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

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatRenewalDate(trialEndSec: number): string {
  if (!Number.isFinite(trialEndSec) || trialEndSec <= 0) {
    return "3 days from today";
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Indiana/Indianapolis",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(trialEndSec * 1000));
}

function buildTrialWillEndEmail(params: {
  renewalDateLabel: string;
  isTempoHqDiscount: boolean;
}): { subject: string; html: string; text: string } {
  const monthlyRate = params.isTempoHqDiscount ? "$1.00/mo" : "$1.99/mo";
  const annualRate = params.isTempoHqDiscount ? "$7.50/yr" : "$14.99/yr";
  const yearlyMonthlyCost = params.isTempoHqDiscount ? "$12.00/yr" : "$23.88/yr";
  const annualSavings = params.isTempoHqDiscount ? "$4.50/yr" : "$8.89/yr";

  const switchAnnualUrl = "https://app.foundrylift.com/?billing=switch-annual";
  const manageUrl = "https://app.foundrylift.com/?billing=manage";
  const directPortalUrl = "https://billing.stripe.com/p/login/6oU14gdAq6tn7Sp3EidMI00";

  const subject = "Heads up: your free Foundry Sync Pass month ends in 3 days";

  const safeDate = escapeHtml(params.renewalDateLabel);
  const safeMonthly = escapeHtml(monthlyRate);
  const safeAnnual = escapeHtml(annualRate);
  const safeYearlyMonthly = escapeHtml(yearlyMonthlyCost);
  const safeSavings = escapeHtml(annualSavings);

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F6FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F4F6FA;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border-radius:16px;border:1px solid #E5E7EB;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px 16px 28px;border-bottom:1px solid #F1F5F9;">
                <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#E94A27;">Foundry Lift · Billing Reminder</div>
                <h1 style="margin:8px 0 0 0;font-size:21px;line-height:1.3;font-weight:800;color:#111827;">Your 1st month free ends in 3 days</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 28px;font-size:14px;line-height:1.6;color:#374151;">
                <p style="margin:0 0 14px 0;">
                  Quick heads-up: your complimentary 30-day <strong>Cloud &amp; Watch Sync Pass</strong> trial wraps up on <strong>${safeDate}</strong>. Unless you cancel or switch plans, your first <strong>${safeMonthly}</strong> charge will process on that date.
                </p>
                <div style="background-color:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;padding:16px 18px;margin:18px 0;">
                  <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:#C2410C;">Switch &amp; Save 37%</div>
                  <div style="font-size:16px;font-weight:800;color:#111827;margin-top:4px;">Go Annual for ${safeAnnual} (instead of ${safeYearlyMonthly})</div>
                  <p style="margin:6px 0 14px 0;font-size:13px;color:#4B5563;">
                    Save <strong>${safeSavings}</strong> — over 4 months free every year. You still keep your remaining 3 free trial days, so you won't be billed until ${safeDate}.
                  </p>
                  <a href="${switchAnnualUrl}" style="display:inline-block;background-color:#E94A27;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:10px;">
                    Switch to Annual (${safeAnnual})
                  </a>
                </div>
                <p style="margin:0 0 12px 0;">
                  <strong>Zero lock-in:</strong> if Sync Pass isn't for you right now, cancel before <strong>${safeDate}</strong> and you'll pay <strong>$0</strong>. You already own the complete Foundry offline strength, mobility, and running app forever.
                </p>
                <p style="margin:0;font-size:13px;color:#6B7280;">
                  <a href="${manageUrl}" style="color:#2563EB;text-decoration:underline;font-weight:600;">Manage in Foundry</a>
                  &nbsp;&middot;&nbsp;
                  <a href="${directPortalUrl}" style="color:#2563EB;text-decoration:underline;font-weight:600;">Cancel or update directly in Stripe Portal</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px;background-color:#F8FAFC;border-top:1px solid #F1F5F9;font-size:11px;line-height:1.5;color:#6B7280;">
                Foundry Lift is operated by Bebop Solutions LLC. Questions? Reply directly to this email (<a href="mailto:support@foundrylift.com" style="color:#6B7280;">support@foundrylift.com</a>).
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    "Foundry Lift — Free Sync Pass Month Ends in 3 Days",
    "",
    `Quick heads-up: your complimentary 30-day Cloud & Watch Sync Pass trial wraps up on ${params.renewalDateLabel}.`,
    `Unless you cancel or switch plans, your first ${monthlyRate} charge will process on that date.`,
    "",
    `Want to save 37%? Switch to the Annual Sync Pass for ${annualRate} (instead of ${yearlyMonthlyCost} monthly — saving ${annualSavings}, over 4 months free). You still keep your remaining 3 free trial days.`,
    `Switch to Annual: ${switchAnnualUrl}`,
    "",
    `Zero lock-in: if you cancel before ${params.renewalDateLabel}, you'll pay $0 and you still own the complete Foundry offline app forever.`,
    `Manage in Foundry: ${manageUrl}`,
    `Direct Stripe Billing Portal: ${directPortalUrl}`,
    "",
    "Foundry Lift · Bebop Solutions LLC · support@foundrylift.com",
  ].join("\n");

  return { subject, html, text };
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

      if (product === "app_unlock" || product === "app_unlock_with_sync_trial") {
        const paymentStatus = String(obj.payment_status ?? "");
        if (paymentStatus !== "paid" && paymentStatus !== "no_payment_required") {
          return jsonResponse({ received: true, ignored: "unpaid" });
        }
        const upsertPayload: Record<string, unknown> = {
          user_id: userId,
          app_unlocked: true,
          app_unlock_version: "v2",
          app_unlock_source: "stripe",
          app_unlocked_at: nowIso,
          ...(customerId ? { stripe_customer_id: customerId } : {}),
          updated_at: nowIso,
        };
        if (product === "app_unlock_with_sync_trial") {
          upsertPayload.sync_pass_status = "active";
          upsertPayload.sync_pass_source = "stripe";
        }
        const { error: dbErr } = await admin.from("user_entitlements").upsert(upsertPayload);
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

    if (event.type === "customer.subscription.trial_will_end") {
      if (obj.cancel_at_period_end === true) {
        return jsonResponse({ received: true, skipped: "cancel_scheduled" });
      }

      const itemsObj = obj.items as { data?: Array<Record<string, unknown>> } | undefined;
      const firstItem = Array.isArray(itemsObj?.data) ? itemsObj.data[0] : undefined;
      const itemPrice = firstItem?.price as { recurring?: { interval?: string } } | undefined;
      const itemPlan = firstItem?.plan as { interval?: string } | undefined;
      const interval = itemPrice?.recurring?.interval ?? itemPlan?.interval ?? "";
      if (interval !== "month") {
        return jsonResponse({ received: true, skipped: "non_monthly_interval", interval });
      }

      const metadata = (obj.metadata as Record<string, unknown> | undefined) ?? {};
      let userId = metadata.supabase_user_id
        ? String(metadata.supabase_user_id).trim()
        : "";
      const customerId = obj.customer ? String(obj.customer) : null;

      let tempohqEligibleFromDb = false;
      if (userId) {
        const { data: entRow } = await admin
          .from("user_entitlements")
          .select("tempohq_discount_eligible")
          .eq("user_id", userId)
          .maybeSingle();
        tempohqEligibleFromDb = Boolean(entRow?.tempohq_discount_eligible);
      } else if (customerId) {
        const { data: entRow } = await admin
          .from("user_entitlements")
          .select("user_id, tempohq_discount_eligible")
          .eq("stripe_customer_id", customerId)
          .maybeSingle();
        if (entRow?.user_id) userId = String(entRow.user_id);
        tempohqEligibleFromDb = Boolean(entRow?.tempohq_discount_eligible);
      }

      let recipientEmail = "";
      if (userId) {
        const { data: authData } = await admin.auth.admin.getUserById(userId);
        recipientEmail = authData?.user?.email?.trim() ?? "";
      }

      const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
      if (!recipientEmail && customerId && stripeSecretKey) {
        try {
          const custRes = await fetch(
            `https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`,
            { headers: { Authorization: `Bearer ${stripeSecretKey}` } }
          );
          if (custRes.ok) {
            const custJson = (await custRes.json()) as { email?: string | null };
            recipientEmail = String(custJson?.email ?? "").trim();
          }
        } catch {
          // Best-effort lookup only
        }
      }

      const resendApiKey = Deno.env.get("RESEND_API_KEY") ?? "";
      if (!recipientEmail || !resendApiKey) {
        return jsonResponse({
          received: true,
          skipped: "missing_email_or_resend",
        });
      }

      const objDiscount = obj.discount as
        | { coupon?: { id?: string; percent_off?: number | null } }
        | undefined;
      const objDiscounts = Array.isArray(obj.discounts)
        ? (obj.discounts as Array<{ coupon?: { id?: string; percent_off?: number | null } }>)
        : [];
      const hasCoupon50 =
        objDiscount?.coupon?.percent_off === 50 ||
        objDiscount?.coupon?.id === "TEMPOHQ_50_FOREVER" ||
        objDiscounts.some(
          (d) => d?.coupon?.percent_off === 50 || d?.coupon?.id === "TEMPOHQ_50_FOREVER"
        );
      const isTempoHqDiscount = Boolean(hasCoupon50 || tempohqEligibleFromDb);

      const trialEndSec = Number(obj.trial_end ?? 0);
      const renewalDateLabel = formatRenewalDate(trialEndSec);
      const emailPayload = buildTrialWillEndEmail({
        renewalDateLabel,
        isTempoHqDiscount,
      });

      const fromEmail =
        Deno.env.get("RESEND_FROM_EMAIL") ?? "Foundry <hello@foundrylift.com>";
      let emailed = false;
      try {
        const resendRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [recipientEmail],
            reply_to: "support@foundrylift.com",
            subject: emailPayload.subject,
            html: emailPayload.html,
            text: emailPayload.text,
          }),
        });
        emailed = resendRes.ok;
      } catch {
        emailed = false;
      }

      return jsonResponse({ received: true, event: event.type, emailed });
    }

    return jsonResponse({ received: true, ignored: event.type });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Billing webhook error" },
      500
    );
  }
});
