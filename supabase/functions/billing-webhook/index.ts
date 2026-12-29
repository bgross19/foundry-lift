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

const REFERRAL_REWARD_CENTS = 750;
const REFERRAL_MAX_REWARDED = 10;
const REFERRAL_MAX_CREDIT_CENTS = 7500;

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
  trialDays?: number;
}): { subject: string; html: string; text: string } {
  const monthlyRate = params.isTempoHqDiscount ? "$1.00/mo" : "$1.99/mo";
  const annualRate = params.isTempoHqDiscount ? "$7.50/yr" : "$14.99/yr";
  const yearlyMonthlyCost = params.isTempoHqDiscount ? "$12.00/yr" : "$23.88/yr";
  const annualSavings = params.isTempoHqDiscount ? "$4.50/yr" : "$8.89/yr";

  const isExtendedTrial = Number(params.trialDays ?? 30) >= 90;
  const trialLengthLabel = isExtendedTrial ? "3-month" : "30-day";
  const headingLabel = isExtendedTrial
    ? "Your 3 free months end in 3 days"
    : "Your 1st month free ends in 3 days";

  const switchAnnualUrl = "https://app.foundrylift.com/?billing=switch-annual";
  const manageUrl = "https://app.foundrylift.com/?billing=manage";
  const directPortalUrl = "https://billing.stripe.com/p/login/6oU14gdAq6tn7Sp3EidMI00";

  const subject = isExtendedTrial
    ? "Heads up: your free Foundry Sync Pass trial ends in 3 days"
    : "Heads up: your free Foundry Sync Pass month ends in 3 days";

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
                <h1 style="margin:8px 0 0 0;font-size:21px;line-height:1.3;font-weight:800;color:#111827;">${escapeHtml(headingLabel)}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 28px;font-size:14px;line-height:1.6;color:#374151;">
                <p style="margin:0 0 14px 0;">
                  Quick heads-up: your complimentary ${escapeHtml(trialLengthLabel)} <strong>Cloud &amp; Watch Sync Pass</strong> trial wraps up on <strong>${safeDate}</strong>. Unless you cancel or switch plans, your first <strong>${safeMonthly}</strong> charge will process on that date.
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
    `Foundry Lift — Free Sync Pass ${isExtendedTrial ? "Trial" : "Month"} Ends in 3 Days`,
    "",
    `Quick heads-up: your complimentary ${trialLengthLabel} Cloud & Watch Sync Pass trial wraps up on ${params.renewalDateLabel}.`,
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

function buildReferralRewardEmail(params: {
  creditEarnedTotalCents: number;
  rewardedCount: number;
  maxRewardedCount: number;
  appliedDirectlyToStripe: boolean;
}): { subject: string; html: string; text: string } {
  const totalDisplay = `$${(params.creditEarnedTotalCents / 100).toFixed(2)}`;
  const manageUrl = "https://app.foundrylift.com/?billing=manage";
  const subject = "You earned $7.50 in Foundry Sync Pass credit!";

  const statusNote = params.appliedDirectlyToStripe
    ? "This $7.50 credit has been added directly to your Stripe billing balance and applies automatically to your next Sync Pass invoice."
    : "We've banked this $7.50 credit on your Foundry account — it will automatically deduct from your first Sync Pass invoice whenever you activate Sync Pass.";

  const capNote =
    params.rewardedCount >= params.maxRewardedCount
      ? `You've hit the maximum cap of ${params.maxRewardedCount} rewarded referrals ($75.00 / 5 years of Annual Sync Pass credit)!`
      : `You've earned ${params.rewardedCount} of ${params.maxRewardedCount} referral rewards (${totalDisplay} total credit — stacking automatically across future years up to 5 years).`;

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
                <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#10B981;">Foundry Lift · Referral Reward</div>
                <h1 style="margin:8px 0 0 0;font-size:21px;line-height:1.3;font-weight:800;color:#111827;">You just earned $7.50 in Sync Pass credit!</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 28px;font-size:14px;line-height:1.6;color:#374151;">
                <p style="margin:0 0 14px 0;">
                  Great news — a friend you invited just unlocked Foundry! That puts <strong>$7.50</strong> (50% off an Annual Sync Pass) toward your Cloud &amp; Watch Sync Pass.
                </p>
                <div style="background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:16px 18px;margin:18px 0;">
                  <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:#047857;">Your Referral Progress</div>
                  <div style="font-size:16px;font-weight:800;color:#111827;margin-top:4px;">${params.rewardedCount}/${params.maxRewardedCount} referrals &middot; ${escapeHtml(totalDisplay)} total credit</div>
                  <p style="margin:6px 0 14px 0;font-size:13px;color:#374151;">
                    ${escapeHtml(statusNote)} ${escapeHtml(capNote)}
                  </p>
                  <a href="${manageUrl}" style="display:inline-block;background-color:#E94A27;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:10px;">
                    View Referral &amp; Billing Status
                  </a>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px;background-color:#F8FAFC;border-top:1px solid #F1F5F9;font-size:11px;line-height:1.5;color:#6B7280;">
                Foundry Lift is operated by Bebop Solutions LLC. Questions? Reply to <a href="mailto:support@foundrylift.com" style="color:#6B7280;">support@foundrylift.com</a>.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    "Foundry Lift — You earned $7.50 in Sync Pass credit!",
    "",
    "Great news — a friend you invited just unlocked Foundry! That puts $7.50 (50% off an Annual Sync Pass) toward your Cloud & Watch Sync Pass.",
    "",
    statusNote,
    capNote,
    "",
    `View your referral & billing status: ${manageUrl}`,
    "",
    "Foundry Lift · Bebop Solutions LLC · support@foundrylift.com",
  ].join("\n");

  return { subject, html, text };
}

function buildGiftRecipientEmail(params: {
  giftCode: string;
  senderName: string;
  recipientName: string;
  personalNote: string;
}): { subject: string; html: string; text: string } {
  const senderLabel = params.senderName.trim() || "A friend";
  const greetingName = params.recipientName.trim();
  const redeemUrl = `https://app.foundrylift.com/?gift=${encodeURIComponent(params.giftCode)}`;
  const subject = `${senderLabel} sent you a Lifetime Foundry Lift gift!`;

  const noteBlock = params.personalNote.trim()
    ? `<div style="background-color:#F8FAFC;border-left:3px solid #E94A27;padding:12px 14px;border-radius:8px;margin:14px 0;font-style:italic;color:#374151;">&ldquo;${escapeHtml(params.personalNote.trim())}&rdquo;<div style="font-style:normal;font-size:12px;font-weight:700;color:#6B7280;margin-top:6px;">&mdash; ${escapeHtml(senderLabel)}</div></div>`
    : "";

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
                <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#E94A27;">Foundry Lift · Gift Account</div>
                <h1 style="margin:8px 0 0 0;font-size:21px;line-height:1.3;font-weight:800;color:#111827;">You&rsquo;ve been gifted Foundry Forever!</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 28px;font-size:14px;line-height:1.6;color:#374151;">
                <p style="margin:0 0 12px 0;">${greetingName ? `Hi ${escapeHtml(greetingName)}, ` : ""}${escapeHtml(senderLabel)} bought you a <strong>Lifetime Foundry App Unlock</strong> &mdash; adaptive progressive overload lifting, readiness-driven mobility, and hybrid running tools with zero subscription required.</p>
                ${noteBlock}
                <div style="background-color:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;padding:16px 18px;margin:18px 0;text-align:center;">
                  <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#C2410C;">Your Gift Code</div>
                  <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:20px;font-weight:800;color:#111827;margin:6px 0 14px 0;">${escapeHtml(params.giftCode)}</div>
                  <a href="${redeemUrl}" style="display:inline-block;background-color:#E94A27;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">Claim Your Foundry Gift &rarr;</a>
                </div>
                <p style="margin:0;font-size:12px;color:#6B7280;">Sign in or create a free Foundry account with the link above and your Lifetime Unlock activates automatically.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px;background-color:#F8FAFC;border-top:1px solid #F1F5F9;font-size:11px;line-height:1.5;color:#6B7280;">
                Foundry Lift is operated by Bebop Solutions LLC. Questions? Reply to <a href="mailto:support@foundrylift.com" style="color:#6B7280;">support@foundrylift.com</a>.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `${senderLabel} sent you a Lifetime Foundry Lift gift!`,
    "",
    params.personalNote.trim() ? `"${params.personalNote.trim()}" — ${senderLabel}\n` : "",
    `Gift Code: ${params.giftCode}`,
    `Claim Your Foundry Gift: ${redeemUrl}`,
    "",
    "Sign in or create a free Foundry account using the link above to unlock the full offline strength, mobility, and running app forever.",
    "",
    "Foundry Lift · Bebop Solutions LLC · support@foundrylift.com",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

function buildGiftPurchaserReceiptEmail(params: {
  giftCode: string;
  recipientName: string;
  recipientEmail: string;
}): { subject: string; html: string; text: string } {
  const redeemUrl = `https://app.foundrylift.com/?gift=${encodeURIComponent(params.giftCode)}`;
  const targetLabel = params.recipientName.trim() || params.recipientEmail.trim() || "your recipient";
  const subject = `Your Foundry Lift gift is ready (${params.giftCode})`;

  const deliveryNote = params.recipientEmail.trim()
    ? `We emailed this gift card directly to <strong>${escapeHtml(params.recipientEmail.trim())}</strong>. You can also share the link or code below anytime.`
    : `Share the link or code below with <strong>${escapeHtml(targetLabel)}</strong> so they can claim their Lifetime App Unlock in one click.`;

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
                <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#10B981;">Foundry Lift · Gift Receipt</div>
                <h1 style="margin:8px 0 0 0;font-size:21px;line-height:1.3;font-weight:800;color:#111827;">Thanks for gifting Foundry!</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 28px;font-size:14px;line-height:1.6;color:#374151;">
                <p style="margin:0 0 12px 0;">${deliveryNote}</p>
                <div style="background-color:#F8FAFC;border:1px solid #E5E7EB;border-radius:12px;padding:16px 18px;margin:16px 0;">
                  <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#6B7280;">Gift Code</div>
                  <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:18px;font-weight:800;color:#111827;margin:4px 0 10px 0;">${escapeHtml(params.giftCode)}</div>
                  <div style="font-size:12px;word-break:break-all;color:#2563EB;"><a href="${redeemUrl}" style="color:#2563EB;">${escapeHtml(redeemUrl)}</a></div>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px;background-color:#F8FAFC;border-top:1px solid #F1F5F9;font-size:11px;line-height:1.5;color:#6B7280;">
                Foundry Lift is operated by Bebop Solutions LLC. Manage or view your purchased gifts anytime in Plans &amp; Billing.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `Your Foundry Lift gift is ready (${params.giftCode})`,
    "",
    params.recipientEmail.trim()
      ? `We emailed this gift directly to ${params.recipientEmail.trim()}.`
      : `Share this link with ${targetLabel} to unlock Foundry forever:`,
    `Gift Code: ${params.giftCode}`,
    `Claim Link: ${redeemUrl}`,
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

      const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
      const resendApiKey = Deno.env.get("RESEND_API_KEY") ?? "";

      if (product === "gift_app_unlock") {
        const paymentStatus = String(obj.payment_status ?? "");
        if (paymentStatus !== "paid" && paymentStatus !== "no_payment_required") {
          return jsonResponse({ received: true, ignored: "unpaid" });
        }
        const giftId = String(metadata.gift_id ?? "").trim();
        if (!giftId) {
          return jsonResponse({ received: true, ignored: "missing_gift_id" });
        }
        if (customerId) {
          await admin
            .from("user_entitlements")
            .update({ stripe_customer_id: customerId, updated_at: nowIso })
            .eq("user_id", userId)
            .is("stripe_customer_id", null);
        }

        const { data: paidGift, error: giftErr } = await admin
          .from("gift_purchases")
          .update({
            status: "paid",
            stripe_checkout_session_id: obj.id ? String(obj.id) : null,
            stripe_payment_intent_id: obj.payment_intent
              ? String(obj.payment_intent)
              : null,
            amount_cents: Number(obj.amount_total ?? 0),
            updated_at: nowIso,
          })
          .eq("id", giftId)
          .eq("status", "pending_payment")
          .select(
            "id, gift_code, purchaser_email, sender_name, recipient_name, recipient_email, personal_note"
          )
          .maybeSingle();

        if (giftErr) {
          return jsonResponse({ error: giftErr.message }, 500);
        }

        if (paidGift?.gift_code && resendApiKey) {
          const fromEmail =
            Deno.env.get("RESEND_FROM_EMAIL") ?? "Foundry <hello@foundrylift.com>";
          const recipientEmail = String(paidGift.recipient_email ?? "").trim();
          const purchaserEmail = String(paidGift.purchaser_email ?? "").trim();

          if (recipientEmail) {
            try {
              const recipEmailPayload = buildGiftRecipientEmail({
                giftCode: String(paidGift.gift_code),
                senderName: String(paidGift.sender_name ?? ""),
                recipientName: String(paidGift.recipient_name ?? ""),
                personalNote: String(paidGift.personal_note ?? ""),
              });
              await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${resendApiKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  from: fromEmail,
                  to: [recipientEmail],
                  reply_to: "support@foundrylift.com",
                  subject: recipEmailPayload.subject,
                  html: recipEmailPayload.html,
                  text: recipEmailPayload.text,
                }),
              });
            } catch {
              // Best-effort recipient email
            }
          }

          if (purchaserEmail) {
            try {
              const receiptPayload = buildGiftPurchaserReceiptEmail({
                giftCode: String(paidGift.gift_code),
                recipientName: String(paidGift.recipient_name ?? ""),
                recipientEmail,
              });
              await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${resendApiKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  from: fromEmail,
                  to: [purchaserEmail],
                  reply_to: "support@foundrylift.com",
                  subject: receiptPayload.subject,
                  html: receiptPayload.html,
                  text: receiptPayload.text,
                }),
              });
            } catch {
              // Best-effort purchaser email
            }
          }
        }

        return jsonResponse({
          received: true,
          event: event.type,
          product,
          giftTransitioned: Boolean(paidGift?.id),
        });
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
          if (dbErr.code === "23503") {
            return jsonResponse({ received: true, ignored: "deleted_user" });
          }
          return jsonResponse({ error: dbErr.message }, 500);
        }

        // Reward referrer ($7.50 Stripe credit per paid unlock, capped at 10 referrals / 5 years)
        const shouldRewardReferral =
          paymentStatus === "paid" && Number(obj.amount_total ?? 0) > 0;
        const { data: pendingRef } = shouldRewardReferral
          ? await admin
              .from("referrals")
              .select("id, referrer_user_id")
              .eq("referred_user_id", userId)
              .eq("status", "signed_up")
              .maybeSingle()
          : { data: null };

        if (pendingRef?.id && pendingRef?.referrer_user_id) {
          const referrerUserId = String(pendingRef.referrer_user_id);
          let claimedOutcome = "";
          let nextCount = 0;
          let nextEarned = 0;
          let nextPending = 0;
          let refStripeCustomerId = "";

          // Prefer atomic Postgres RPC (eliminates concurrent referral cap race)
          const { data: atomicRes, error: atomicErr } = await admin.rpc(
            "claim_referral_reward_atomic",
            {
              p_referral_id: pendingRef.id,
              p_reward_cents: REFERRAL_REWARD_CENTS,
              p_max_rewarded: REFERRAL_MAX_REWARDED,
              p_max_credit_cents: REFERRAL_MAX_CREDIT_CENTS,
            }
          );

          if (!atomicErr && atomicRes && typeof atomicRes === "object") {
            const resObj = atomicRes as Record<string, unknown>;
            claimedOutcome = String(resObj.outcome ?? "");
            nextCount = Number(resObj.next_count ?? 0);
            nextEarned = Number(resObj.next_earned_cents ?? 0);
            nextPending = Number(resObj.current_pending_cents ?? 0);
            refStripeCustomerId = resObj.stripe_customer_id
              ? String(resObj.stripe_customer_id)
              : "";
          } else {
            // Fallback path if RPC is not yet present
            const { data: refEnt } = await admin
              .from("user_entitlements")
              .select(
                "stripe_customer_id, referral_rewarded_count, referral_credit_earned_cents, referral_credit_pending_cents"
              )
              .eq("user_id", referrerUserId)
              .maybeSingle();

            const currentCount = Number(refEnt?.referral_rewarded_count ?? 0);
            if (currentCount >= REFERRAL_MAX_REWARDED) {
              await admin
                .from("referrals")
                .update({ status: "capped", reward_cents: 0, rewarded_at: nowIso })
                .eq("id", pendingRef.id)
                .eq("status", "signed_up");
              claimedOutcome = "capped";
            } else {
              const { data: claimedRow } = await admin
                .from("referrals")
                .update({
                  status: "rewarded",
                  reward_cents: REFERRAL_REWARD_CENTS,
                  rewarded_at: nowIso,
                })
                .eq("id", pendingRef.id)
                .eq("status", "signed_up")
                .select("id")
                .maybeSingle();
              if (claimedRow?.id) {
                claimedOutcome = "rewarded";
                nextCount = Math.min(REFERRAL_MAX_REWARDED, currentCount + 1);
                nextEarned = Math.min(
                  REFERRAL_MAX_CREDIT_CENTS,
                  Number(refEnt?.referral_credit_earned_cents ?? 0) + REFERRAL_REWARD_CENTS
                );
                nextPending = Number(refEnt?.referral_credit_pending_cents ?? 0);
                refStripeCustomerId = refEnt?.stripe_customer_id
                  ? String(refEnt.stripe_customer_id)
                  : "";
              }
            }
          }

          if (claimedOutcome === "rewarded") {
            let appliedDirectlyToStripe = false;
            let stripeTxnId: string | null = null;

            if (refStripeCustomerId && stripeSecretKey) {
              try {
                const txnForm = new URLSearchParams({
                  amount: String(-REFERRAL_REWARD_CENTS),
                  currency: "usd",
                  description:
                    "Foundry Lift referral reward — 50% Annual Sync Pass credit",
                  "metadata[referral_id]": String(pendingRef.id),
                  "metadata[referrer_user_id]": referrerUserId,
                });
                const txnRes = await fetch(
                  `https://api.stripe.com/v1/customers/${encodeURIComponent(refStripeCustomerId)}/balance_transactions`,
                  {
                    method: "POST",
                    headers: {
                      Authorization: `Bearer ${stripeSecretKey}`,
                      "Content-Type": "application/x-www-form-urlencoded",
                      "Idempotency-Key": `referral-reward-${pendingRef.id}`,
                    },
                    body: txnForm.toString(),
                  }
                );
                if (txnRes.ok) {
                  const txnJson = (await txnRes.json().catch(() => ({}))) as {
                    id?: string;
                  };
                  if (txnJson?.id) {
                    appliedDirectlyToStripe = true;
                    stripeTxnId = String(txnJson.id);
                    await admin
                      .from("referrals")
                      .update({ stripe_balance_txn_id: stripeTxnId })
                      .eq("id", pendingRef.id);
                  }
                }
              } catch {
                appliedDirectlyToStripe = false;
              }
            }

            if (!appliedDirectlyToStripe) {
              nextPending = Math.min(
                REFERRAL_MAX_CREDIT_CENTS,
                nextPending + REFERRAL_REWARD_CENTS
              );
              await admin.from("user_entitlements").upsert({
                user_id: referrerUserId,
                referral_rewarded_count: nextCount,
                referral_credit_earned_cents: nextEarned,
                referral_credit_pending_cents: nextPending,
                updated_at: nowIso,
              });
            }

            if (resendApiKey) {
              try {
                const { data: refAuth } = await admin.auth.admin.getUserById(referrerUserId);
                const refEmail = refAuth?.user?.email?.trim() ?? "";
                if (refEmail) {
                  const emailPayload = buildReferralRewardEmail({
                    creditEarnedTotalCents: nextEarned,
                    rewardedCount: nextCount,
                    maxRewardedCount: REFERRAL_MAX_REWARDED,
                    appliedDirectlyToStripe,
                  });
                  const fromEmail =
                    Deno.env.get("RESEND_FROM_EMAIL") ??
                    "Foundry <hello@foundrylift.com>";
                  await fetch("https://api.resend.com/emails", {
                    method: "POST",
                    headers: {
                      Authorization: `Bearer ${resendApiKey}`,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                      from: fromEmail,
                      to: [refEmail],
                      reply_to: "support@foundrylift.com",
                      subject: emailPayload.subject,
                      html: emailPayload.html,
                      text: emailPayload.text,
                    }),
                  });
                }
              } catch {
                // Best-effort reward email
              }
            }
          }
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
          if (dbErr.code === "23503") {
            return jsonResponse({ received: true, ignored: "deleted_user" });
          }
          return jsonResponse({ error: dbErr.message }, 500);
        }
      }

      // If this buyer already banked referral credits prior to their first Stripe customer creation, flush them now
      if (customerId && stripeSecretKey) {
        const { data: buyerEnt } = await admin
          .from("user_entitlements")
          .select("referral_credit_pending_cents")
          .eq("user_id", userId)
          .maybeSingle();
        const pendingCents = Number(buyerEnt?.referral_credit_pending_cents ?? 0);
        if (pendingCents > 0) {
          try {
            const flushForm = new URLSearchParams({
              amount: String(-pendingCents),
              currency: "usd",
              description:
                "Foundry Lift referral credit (50% Annual Sync Pass per referral)",
              "metadata[supabase_user_id]": userId,
            });
            const flushRes = await fetch(
              `https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}/balance_transactions`,
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${stripeSecretKey}`,
                  "Content-Type": "application/x-www-form-urlencoded",
                  "Idempotency-Key": `flush-ref-${userId}-${pendingCents}`,
                },
                body: flushForm.toString(),
              }
            );
            if (flushRes.ok) {
              await admin
                .from("user_entitlements")
                .update({
                  referral_credit_pending_cents: 0,
                  updated_at: nowIso,
                })
                .eq("user_id", userId);
            }
          } catch {
            // Leave pending cents intact for next attempt
          }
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
          if (dbErr.code === "23503") {
            return jsonResponse({ received: true, ignored: "deleted_user" });
          }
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
      const trialDays = Number(metadata.trial_days ?? 30);
      const renewalDateLabel = formatRenewalDate(trialEndSec);
      const emailPayload = buildTrialWillEndEmail({
        renewalDateLabel,
        isTempoHqDiscount,
        trialDays,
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

    if (event.type === "charge.refunded" || event.type === "charge.dispute.created") {
      const isDispute = event.type === "charge.dispute.created";
      const amount = Number(obj.amount ?? 0);
      const amountRefunded = Number(obj.amount_refunded ?? 0);
      const isFullRefund = isDispute || (amount > 0 && amountRefunded >= amount);
      if (!isFullRefund) {
        return jsonResponse({ received: true, ignored: "partial_refund" });
      }

      const piId = obj.payment_intent ? String(obj.payment_intent) : "";
      const customerId = obj.customer ? String(obj.customer) : "";
      const metadata = (obj.metadata as Record<string, unknown> | undefined) ?? {};
      const productMeta = String(metadata.product ?? "");

      if (piId) {
        const { data: giftRow } = await admin
          .from("gift_purchases")
          .select("id, status, redeemed_by_user_id")
          .eq("stripe_payment_intent_id", piId)
          .maybeSingle();

        if (giftRow?.id) {
          await admin
            .from("gift_purchases")
            .update({ status: "refunded", updated_at: nowIso })
            .eq("id", giftRow.id);
          return jsonResponse({ received: true, event: event.type, giftRefunded: true });
        }
      }

      if (
        customerId &&
        (productMeta === "app_unlock" ||
          productMeta === "app_unlock_with_sync_trial" ||
          isDispute ||
          amount === 1999 ||
          amount === 2499)
      ) {
        await admin
          .from("user_entitlements")
          .update({
            app_unlocked: false,
            updated_at: nowIso,
          })
          .eq("stripe_customer_id", customerId);
        return jsonResponse({ received: true, event: event.type, unlockRevoked: true });
      }

      return jsonResponse({ received: true, ignored: "unmatched_refund" });
    }

    return jsonResponse({ received: true, ignored: event.type });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Billing webhook error" },
      500
    );
  }
});
