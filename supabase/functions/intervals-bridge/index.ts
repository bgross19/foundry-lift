import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYNC_PASS_GRACE_MS = 7 * 86400 * 1000;
const TRIAL_WINDOW_MS = 7 * 86400 * 1000;

async function hasActiveSyncPassOrEarlyAccess(
  admin: ReturnType<typeof createClient>,
  userId: string
): Promise<boolean> {
  if (Deno.env.get("BILLING_ENFORCEMENT_ENABLED") !== "true") {
    return true;
  }
  const nowMs = Date.now();
  const { data: ent } = await admin
    .from("user_entitlements")
    .select("sync_pass_status, sync_pass_expires_at")
    .eq("user_id", userId)
    .maybeSingle();

  const status = String(ent?.sync_pass_status ?? "none");
  if (status === "active" || status === "grace") {
    if (!ent?.sync_pass_expires_at) return true;
    const expMs = new Date(String(ent.sync_pass_expires_at)).getTime();
    if (Number.isFinite(expMs) && nowMs <= expMs + SYNC_PASS_GRACE_MS) {
      return true;
    }
  }

  const { data: userRes } = await admin.auth.admin.getUserById(userId);
  const createdAt = userRes?.user?.created_at;
  if (createdAt) {
    const createdMs = new Date(createdAt).getTime();
    if (Number.isFinite(createdMs) && nowMs - createdMs <= TRIAL_WINDOW_MS) {
      return true;
    }
  }
  return false;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface IntervalsConnectionRow {
  user_id: string;
  athlete_id: string;
  athlete_name: string;
  auth_mode: "api_key" | "oauth";
  api_key: string | null;
  access_token: string | null;
  connected_at: string;
}

function buildIntervalsAuthHeader(conn: IntervalsConnectionRow): string {
  if (conn.auth_mode === "oauth" && conn.access_token) {
    return `Bearer ${conn.access_token}`;
  }
  if (!conn.api_key) {
    throw new Error("Intervals.icu credentials missing");
  }
  return `Basic ${btoa(`API_KEY:${conn.api_key}`)}`;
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
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const apiKeyHeader =
      req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const supabase = createClient(supabaseUrl, apiKeyHeader, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(token);

    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    if (!serviceRoleKey) {
      return jsonResponse({ error: "Server configuration missing" }, 500);
    }
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const oauthConfigured = Boolean(
      Deno.env.get("INTERVALS_CLIENT_ID") && Deno.env.get("INTERVALS_CLIENT_SECRET")
    );

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action ?? "");

    if (action === "status") {
      const { data: conn, error } = await admin
        .from("intervals_connections")
        .select("athlete_id, athlete_name, auth_mode, connected_at")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;

      return jsonResponse({
        connected: Boolean(conn),
        athleteId: conn?.athlete_id ?? null,
        athleteName: conn?.athlete_name ?? null,
        authMode: conn?.auth_mode ?? null,
        oauthConfigured,
        connectedAt: conn?.connected_at ?? null,
      });
    }

    if (action === "connect_api_key") {
      const rawKey = String(payload?.apiKey ?? "").trim();
      const requestedId = String(payload?.athleteId ?? "").trim() || "0";

      if (!rawKey) {
        return jsonResponse({ error: "Intervals.icu API key is required" }, 400);
      }

      const verifyRes = await fetch(
        `https://intervals.icu/api/v1/athlete/${encodeURIComponent(requestedId)}`,
        {
          headers: {
            Authorization: `Basic ${btoa(`API_KEY:${rawKey}`)}`,
            Accept: "application/json",
          },
        }
      );

      if (!verifyRes.ok) {
        const text = await verifyRes.text();
        return jsonResponse(
          {
            error:
              verifyRes.status === 401 || verifyRes.status === 403
                ? "Intervals.icu rejected that API key or Athlete ID."
                : `Intervals.icu verification failed (${verifyRes.status}): ${text}`,
          },
          400
        );
      }

      const athlete = await verifyRes.json();
      const verifiedId = String(athlete?.id ?? requestedId);
      const verifiedName = String(athlete?.name ?? athlete?.firstname ?? "Intervals Athlete");
      const now = new Date().toISOString();

      const { error: upsertErr } = await admin.from("intervals_connections").upsert({
        user_id: user.id,
        athlete_id: verifiedId,
        athlete_name: verifiedName,
        auth_mode: "api_key",
        api_key: rawKey,
        access_token: null,
        connected_at: now,
        updated_at: now,
      });

      if (upsertErr) throw upsertErr;

      return jsonResponse({
        connected: true,
        athleteId: verifiedId,
        athleteName: verifiedName,
        authMode: "api_key",
        oauthConfigured,
        connectedAt: now,
      });
    }

    if (action === "disconnect") {
      const { error } = await admin
        .from("intervals_connections")
        .delete()
        .eq("user_id", user.id);

      if (error) throw error;

      return jsonResponse({
        connected: false,
        athleteId: null,
        athleteName: null,
        authMode: null,
        oauthConfigured,
        connectedAt: null,
      });
    }

    if (action === "push_workout") {
      if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
        return jsonResponse(
          { error: "Cloud & Watch Sync Pass required for Watch Sync.", requiresSyncPass: true },
          402
        );
      }
      const plannedWorkoutId = String(payload?.plannedWorkoutId ?? "").trim();
      const scheduledDate = String(payload?.scheduledDate ?? "").trim();
      const title = String(payload?.title ?? "Foundry Run").trim();
      const description = String(payload?.description ?? "");

      if (!plannedWorkoutId || !scheduledDate) {
        return jsonResponse(
          { error: "plannedWorkoutId and scheduledDate are required" },
          400
        );
      }

      const { data: conn, error: connErr } = await admin
        .from("intervals_connections")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (connErr) throw connErr;
      if (!conn) {
        return jsonResponse({ error: "Intervals.icu account is not connected" }, 400);
      }

      const typedConn = conn as IntervalsConnectionRow;
      const authHeaderOut = buildIntervalsAuthHeader(typedConn);
      const athleteSeg = encodeURIComponent(typedConn.athlete_id || "0");

      const pushRes = await fetch(
        `https://intervals.icu/api/v1/athlete/${athleteSeg}/events/bulk?upsert=true`,
        {
          method: "POST",
          headers: {
            Authorization: authHeaderOut,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify([
            {
              category: "WORKOUT",
              type: payload?.sport === "bike" ? "Ride" : "Run",
              start_date_local: `${scheduledDate}T08:00:00`,
              name: title,
              description,
              external_id: `foundry_${plannedWorkoutId}`,
            },
          ]),
        }
      );

      if (!pushRes.ok) {
        const text = await pushRes.text();
        throw new Error(`Intervals.icu push failed (${pushRes.status}): ${text}`);
      }

      const created = await pushRes.json();
      const firstEvent = Array.isArray(created) ? created[0] : created;
      const intervalsEventId =
        firstEvent?.id != null ? Number(firstEvent.id) : null;

      if (intervalsEventId != null) {
        await admin
          .from("planned_workouts")
          .update({
            intervals_event_id: intervalsEventId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", plannedWorkoutId)
          .eq("user_id", user.id);
      }

      return jsonResponse({
        synced: true,
        intervalsEventId,
      });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Intervals bridge error" },
      500
    );
  }
});
