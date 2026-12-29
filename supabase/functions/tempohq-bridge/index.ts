import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TRIAL_MS = 7 * 24 * 60 * 60 * 1000;
const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isTempoHqRestTitle(rawTitle: string): boolean {
  return /^(off|off\s+day|rest|rest\s+day|none)$/i.test(rawTitle.trim());
}

function cleanTempoHqWorkoutNotes(rawNotes: string | null | undefined): string {
  if (!rawNotes || !rawNotes.trim()) return "";

  const expandedLines = rawNotes
    .replace(/\r\n/g, "\n")
    .split("\n")
    .flatMap((line) => line.split(/\s+(?=Routines\s*:)/i))
    .flatMap((line) => line.split(/(?<!^)\s+(?=Strides\s*:)/i))
    .map((line) => line.trim())
    .filter(Boolean);

  if (expandedLines.length === 0) return "";

  const hasExplicitStridesRx = expandedLines.some((line) =>
    /^strides\s*:\s*\S/i.test(line)
  );

  const entries: Array<{ kind: "meta" | "detail"; text: string }> = [];
  const seenEntries = new Set<string>();

  for (const line of expandedLines) {
    let entry: { kind: "meta" | "detail"; text: string } | null = null;

    const routinesMatch = line.match(/^\s*routines\s*:\s*(.+)$/i);
    if (routinesMatch) {
      const seenItems = new Set<string>();
      const items: string[] = [];
      for (const rawItem of routinesMatch[1].split(",")) {
        const item = rawItem.trim();
        if (!item) continue;
        if (hasExplicitStridesRx && /^strides?$/i.test(item)) continue;
        const key = item.toLowerCase();
        if (seenItems.has(key)) continue;
        seenItems.add(key);
        items.push(item);
      }
      if (items.length > 0) {
        entry = { kind: "meta", text: `Routines: ${items.join(", ")}` };
      }
    } else {
      const stridesMatch = line.match(/^\s*strides\s*:\s*(.+)$/i);
      if (stridesMatch) {
        const val = stridesMatch[1].replace(/^(?:strides\s*:\s*)+/i, "").trim();
        if (val) {
          entry = { kind: "meta", text: `Strides: ${val}` };
        }
      } else {
        const seenSegs = new Set<string>();
        const segs: string[] = [];
        for (const rawSeg of line.split(/\s*·\s*/)) {
          const seg = rawSeg.trim();
          if (!seg) continue;
          const isOyo = /^(on\s+your\s+own|oyo)$/i.test(seg);
          const key = isOyo ? "oyo" : seg.toLowerCase().replace(/\s+/g, " ");
          if (seenSegs.has(key)) continue;
          seenSegs.add(key);
          segs.push(isOyo ? "On Your Own" : seg);
        }
        const cleanedLine = segs.join(" · ");
        if (cleanedLine) {
          const isMeta =
            line.includes("·") ||
            /^(on\s+your\s+own|oyo)$/i.test(cleanedLine) ||
            /^\d{1,2}(?::\d{2})?\s*[–\-—]\s*\d{1,2}(?::\d{2})?\s*[ap]?m?\b/i.test(
              cleanedLine
            );
          entry = { kind: isMeta ? "meta" : "detail", text: cleanedLine };
        }
      }
    }

    if (!entry) continue;
    const dedupeKey = entry.text.toLowerCase();
    if (seenEntries.has(dedupeKey)) continue;
    seenEntries.add(dedupeKey);
    entries.push(entry);
  }

  const outputLines: string[] = [];
  let metaBuffer: string[] = [];
  const flushMeta = () => {
    if (metaBuffer.length > 0) {
      outputLines.push(metaBuffer.join(" · "));
      metaBuffer = [];
    }
  };

  for (const entry of entries) {
    if (entry.kind === "meta") {
      metaBuffer.push(entry.text);
    } else {
      flushMeta();
      outputLines.push(entry.text);
    }
  }
  flushMeta();

  return outputLines.join("\n");
}

function hasActiveSyncPassOrTrial(
  userCreatedAt: string | undefined,
  entitlements: {
    sync_pass_status?: string | null;
    sync_pass_expires_at?: string | null;
  } | null,
  nowMs = Date.now()
): boolean {
  const billingEnforced = Deno.env.get("BILLING_ENFORCEMENT_ENABLED") === "true";
  if (!billingEnforced) return true;

  const status = entitlements?.sync_pass_status ?? "none";
  if (status === "active" || status === "grace") {
    const exp = entitlements?.sync_pass_expires_at;
    if (!exp) return true;
    const expMs = new Date(exp).getTime();
    if (Number.isFinite(expMs) && nowMs <= expMs + OFFLINE_GRACE_MS) {
      return true;
    }
  }

  if (userCreatedAt) {
    const createdMs = new Date(userCreatedAt).getTime();
    if (Number.isFinite(createdMs) && nowMs - createdMs <= TRIAL_MS) {
      return true;
    }
  }

  return false;
}

async function attachCouponToActiveSyncSubscription(
  stripeSecretKey: string,
  stripeCustomerId: string,
  couponId: string
): Promise<boolean> {
  if (!stripeSecretKey || !stripeCustomerId || !couponId) return false;
  try {
    const subsRes = await fetch(
      `https://api.stripe.com/v1/subscriptions?customer=${encodeURIComponent(stripeCustomerId)}&status=active&limit=5`,
      {
        headers: { Authorization: `Bearer ${stripeSecretKey}` },
      }
    );
    if (!subsRes.ok) return false;
    const subsJson = await subsRes.json();
    const subs = Array.isArray(subsJson?.data) ? subsJson.data : [];
    let attached = false;
    for (const sub of subs) {
      const existingCoupon = sub?.discount?.coupon?.id;
      if (existingCoupon === couponId) continue;
      const body = new URLSearchParams({
        "discounts[0][coupon]": couponId,
      });
      const updRes = await fetch(`https://api.stripe.com/v1/subscriptions/${sub.id}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeSecretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
      });
      if (updRes.ok) attached = true;
    }
    return attached;
  } catch {
    return false;
  }
}

async function performScheduleSync(params: {
  admin: ReturnType<typeof createClient>;
  userId: string;
  linkRow: {
    tempohq_link_id: string;
    sync_token: string;
    team_name: string;
    athlete_name: string;
    connected_at: string;
  };
  tempoBridgeUrl: string;
  bridgeSecret: string;
}) {
  const { admin, userId, linkRow, tempoBridgeUrl, bridgeSecret } = params;
  const startDate = new Date().toISOString().slice(0, 10);
  const endDate = new Date(Date.now() + 28 * 86400_000).toISOString().slice(0, 10);

  const tempoRes = await fetch(tempoBridgeUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-bridge-secret": bridgeSecret,
    },
    body: JSON.stringify({
      action: "fetch_schedule",
      syncToken: linkRow.sync_token,
      startDate,
      endDate,
    }),
  });

  const tempoJson = await tempoRes.json().catch(() => ({}));
  if (!tempoRes.ok) {
    throw new Error(
      String(tempoJson?.error ?? `TempoHQ schedule fetch failed (${tempoRes.status})`)
    );
  }

  const incoming = Array.isArray(tempoJson?.workouts) ? tempoJson.workouts : [];
  const { data: existingRows, error: exErr } = await admin
    .from("planned_workouts")
    .select("id, scheduled_date, status, external_source_id")
    .eq("user_id", userId)
    .eq("source", "tempohq")
    .gte("scheduled_date", startDate)
    .lte("scheduled_date", endDate);

  if (exErr) throw new Error(exErr.message);

  const existingByExtId = new Map<string, { id: string; status: string }>();
  for (const r of existingRows ?? []) {
    if (r.external_source_id) {
      existingByExtId.set(String(r.external_source_id), {
        id: String(r.id),
        status: String(r.status),
      });
    }
  }

  const incomingExtIds = new Set<string>();
  const upsertPayloads: Record<string, unknown>[] = [];
  let skippedCompletedCount = 0;
  const nowIso = new Date().toISOString();

  for (const rawW of incoming) {
    const w = rawW as Record<string, unknown>;
    const extId = String(w.externalWorkoutId ?? "");
    if (!extId) continue;
    incomingExtIds.add(extId);

    const prev = existingByExtId.get(extId);
    if (prev && (prev.status === "completed" || prev.status === "skipped")) {
      skippedCompletedCount++;
      continue;
    }

    const rowId = prev?.id ?? `tempohq:${linkRow.tempohq_link_id}:${extId}`;
    const title = String(w.title ?? "TempoHQ Run");
    const isRestDay = isTempoHqRestTitle(title);
    upsertPayloads.push({
      id: rowId,
      user_id: userId,
      scheduled_date: String(w.scheduledDate).slice(0, 10),
      sport: "run",
      title,
      notes: cleanTempoHqWorkoutNotes(String(w.notes ?? "")),
      status: "planned",
      run_category: w.runCategory ? String(w.runCategory) : "easy",
      priority: w.priority ? String(w.priority) : "easy",
      estimated_distance_meters: isRestDay
        ? null
        : w.estimatedDistanceMeters != null
          ? Number(w.estimatedDistanceMeters)
          : null,
      estimated_duration_sec: isRestDay
        ? null
        : w.estimatedDurationSec != null
          ? Math.round(Number(w.estimatedDurationSec))
          : null,
      steps: isRestDay ? [] : Array.isArray(w.steps) ? w.steps : [],
      source: "tempohq",
      external_source_id: extId,
      updated_at: nowIso,
    });
  }

  if (upsertPayloads.length > 0) {
    const { error: upErr } = await admin
      .from("planned_workouts")
      .upsert(upsertPayloads, { onConflict: "id" });
    if (upErr) throw new Error(upErr.message);
  }

  const staleIds = (existingRows ?? [])
    .filter(
      (r) =>
        r.status === "planned" &&
        r.external_source_id &&
        !incomingExtIds.has(String(r.external_source_id))
    )
    .map((r) => String(r.id));

  if (staleIds.length > 0) {
    await admin
      .from("planned_workouts")
      .delete()
      .eq("user_id", userId)
      .in("id", staleIds);
  }

  await admin
    .from("tempohq_links")
    .update({
      team_name: String(tempoJson?.teamName ?? linkRow.team_name ?? "TempoHQ"),
      athlete_name: String(tempoJson?.athleteName ?? linkRow.athlete_name ?? "TempoHQ Runner"),
      last_synced_at: nowIso,
      last_sync_count: upsertPayloads.length,
      updated_at: nowIso,
    })
    .eq("user_id", userId);

  return {
    synced: true,
    upsertedCount: upsertPayloads.length,
    removedCount: staleIds.length,
    skippedCompletedCount,
    lastSyncedAt: nowIso,
  };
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
    const anonKey =
      req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: "Supabase service environment incomplete." }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey || serviceKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser(token);

    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const bridgeSecret = Deno.env.get("TEMPOHQ_FOUNDRY_BRIDGE_SECRET") ?? "";
    const tempoBridgeUrl =
      Deno.env.get("TEMPOHQ_BRIDGE_URL") ??
      "https://cbfqwcibvmwisnnnctyb.supabase.co/functions/v1/foundry-bridge";
    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
    const tempohqCouponId =
      Deno.env.get("STRIPE_TEMPOHQ_COUPON_ID") ?? "TEMPOHQ_50_FOREVER";

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action ?? "");

    if (action === "get_status") {
      const [{ data: link }, { data: ent }] = await Promise.all([
        admin
          .from("tempohq_links")
          .select("team_name, athlete_name, connected_at, last_synced_at, last_sync_count")
          .eq("user_id", user.id)
          .maybeSingle(),
        admin
          .from("user_entitlements")
          .select("tempohq_discount_eligible")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      return jsonResponse({
        configured: Boolean(bridgeSecret),
        connected: Boolean(link),
        teamName: link?.team_name ?? null,
        athleteName: link?.athlete_name ?? null,
        connectedAt: link?.connected_at ?? null,
        lastSyncedAt: link?.last_synced_at ?? null,
        lastSyncCount: link?.last_sync_count ?? 0,
        discountEligible: Boolean(ent?.tempohq_discount_eligible),
      });
    }

    if (action === "disconnect") {
      const removeFuturePlanned = Boolean(payload?.removeFuturePlanned);
      const { data: link } = await admin
        .from("tempohq_links")
        .select("sync_token")
        .eq("user_id", user.id)
        .maybeSingle();

      if (link?.sync_token && bridgeSecret) {
        await fetch(tempoBridgeUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-bridge-secret": bridgeSecret,
          },
          body: JSON.stringify({
            action: "revoke_from_foundry",
            syncToken: link.sync_token,
          }),
        }).catch(() => {});
      }

      await admin.from("tempohq_links").delete().eq("user_id", user.id);

      // Clear discount flag for disconnected accounts unless they already permanently unlocked
      await admin
        .from("user_entitlements")
        .update({
          tempohq_discount_eligible: false,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id)
        .eq("app_unlocked", false);

      if (removeFuturePlanned) {
        const today = new Date().toISOString().slice(0, 10);
        await admin
          .from("planned_workouts")
          .delete()
          .eq("user_id", user.id)
          .eq("source", "tempohq")
          .eq("status", "planned")
          .gte("scheduled_date", today);
      }

      return jsonResponse({ connected: false });
    }

    if (!bridgeSecret) {
      return jsonResponse(
        { error: "TEMPOHQ_FOUNDRY_BRIDGE_SECRET is not configured yet." },
        503
      );
    }

    if (action === "exchange_token") {
      const handoffCode = String(payload?.handoffCode ?? "").trim();
      if (!handoffCode) {
        return jsonResponse({ error: "handoffCode is required" }, 400);
      }

      const redeemRes = await fetch(tempoBridgeUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-bridge-secret": bridgeSecret,
        },
        body: JSON.stringify({
          action: "redeem_handoff",
          handoffCode,
          foundryUserId: user.id,
        }),
      });

      const redeemJson = await redeemRes.json().catch(() => ({}));
      if (!redeemRes.ok || !redeemJson?.syncToken) {
        return jsonResponse(
          { error: String(redeemJson?.error ?? "Unable to verify TempoHQ connect token.") },
          redeemRes.status >= 400 ? redeemRes.status : 400
        );
      }

      const nowIso = new Date().toISOString();
      const linkRow = {
        user_id: user.id,
        tempohq_link_id: String(redeemJson.linkId),
        tempohq_program_id: String(redeemJson.programId ?? "cathedral"),
        team_name: String(redeemJson.teamName ?? "TempoHQ"),
        athlete_name: String(redeemJson.athleteName ?? "TempoHQ Runner"),
        sync_token: String(redeemJson.syncToken),
        connected_at: nowIso,
        updated_at: nowIso,
      };

      const { error: linkUpErr } = await admin
        .from("tempohq_links")
        .upsert(linkRow, { onConflict: "user_id" });
      if (linkUpErr) {
        if (linkUpErr.code === "23505") {
          return jsonResponse(
            {
              error:
                "This TempoHQ athlete account is already linked to another Foundry account.",
            },
            409
          );
        }
        return jsonResponse({ error: linkUpErr.message }, 500);
      }

      const { data: existingEnt } = await admin
        .from("user_entitlements")
        .select("stripe_customer_id, sync_pass_status, sync_pass_expires_at")
        .eq("user_id", user.id)
        .maybeSingle();

      await admin.from("user_entitlements").upsert(
        {
          user_id: user.id,
          tempohq_discount_eligible: true,
          tempohq_discount_verified_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "user_id" }
      );

      let couponAttachedToExistingSub = false;
      if (existingEnt?.stripe_customer_id) {
        couponAttachedToExistingSub = await attachCouponToActiveSyncSubscription(
          stripeSecretKey,
          String(existingEnt.stripe_customer_id),
          tempohqCouponId
        );
      }

      let syncResult = null;
      const canSync = hasActiveSyncPassOrTrial(user.created_at, existingEnt);
      if (canSync) {
        syncResult = await performScheduleSync({
          admin,
          userId: user.id,
          linkRow,
          tempoBridgeUrl,
          bridgeSecret,
        });
      }

      return jsonResponse({
        connected: true,
        teamName: linkRow.team_name,
        athleteName: linkRow.athlete_name,
        discountUnlocked: true,
        couponAttachedToExistingSub,
        requiresSyncPass: !canSync,
        syncResult,
      });
    }

    if (action === "sync_workouts") {
      const [{ data: linkRow }, { data: entRow }] = await Promise.all([
        admin.from("tempohq_links").select("*").eq("user_id", user.id).maybeSingle(),
        admin
          .from("user_entitlements")
          .select("sync_pass_status, sync_pass_expires_at")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      if (!linkRow) {
        return jsonResponse({ error: "No TempoHQ account is linked yet." }, 404);
      }

      if (!hasActiveSyncPassOrTrial(user.created_at, entRow)) {
        return jsonResponse(
          {
            error: "SYNC_PASS_REQUIRED",
            requiresSyncPass: true,
            message:
              "Active Sync Pass is required to sync TempoHQ runs. TempoHQ runners get 50% off!",
          },
          402
        );
      }

      const syncResult = await performScheduleSync({
        admin,
        userId: user.id,
        linkRow,
        tempoBridgeUrl,
        bridgeSecret,
      });

      return jsonResponse(syncResult);
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "TempoHQ bridge error" },
      500
    );
  }
});
