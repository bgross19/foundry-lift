import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type CloudProvider = "polar" | "oura" | "whoop" | "coros" | "wahoo" | "fitbit";
const CLOUD_PROVIDERS: CloudProvider[] = [
  "polar",
  "oura",
  "whoop",
  "coros",
  "wahoo",
  "fitbit",
];
const NATIVE_PROVIDERS = new Set(["apple_health", "health_connect"]);

const OAUTH_STATE_PREFIX = "foundry_wearable:";
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;
const SYNC_PASS_GRACE_MS = 7 * 86400 * 1000;
const TRIAL_WINDOW_MS = 7 * 86400 * 1000;

interface ProviderConfig {
  provider: CloudProvider;
  clientId: string;
  clientSecret: string;
  authUrl: string;
  tokenUrl: string;
  apiBase: string;
  scope: string;
  useBasicAuthOnToken: boolean;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = error.message ?? "";
  return msg.includes("Could not find the table") || msg.includes("does not exist");
}

function isAllowedOAuthRedirectUri(raw: string): boolean {
  if (
    raw === "com.foundrylift.app://auth-callback" ||
    raw === "foundrylift://auth-callback"
  ) {
    return true;
  }
  try {
    const u = new URL(raw);
    if (
      u.protocol === "https:" &&
      (u.hostname === "app.foundrylift.com" || u.hostname === "foundrylift.com")
    ) {
      return true;
    }
    if (
      (u.protocol === "http:" || u.protocol === "https:") &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function generateState(provider: CloudProvider): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${OAUTH_STATE_PREFIX}${provider}:${hex}`;
}

function getProviderConfig(provider: CloudProvider): ProviderConfig {
  if (provider === "polar") {
    return {
      provider,
      clientId: Deno.env.get("POLAR_CLIENT_ID") ?? "",
      clientSecret: Deno.env.get("POLAR_CLIENT_SECRET") ?? "",
      authUrl: "https://flow.polar.com/oauth2/authorization",
      tokenUrl: "https://polarremote.com/v2/oauth2/token",
      apiBase: "https://www.polaraccesslink.com/v3",
      scope: "accesslink.read_all",
      useBasicAuthOnToken: true,
    };
  }
  if (provider === "oura") {
    return {
      provider,
      clientId: Deno.env.get("OURA_CLIENT_ID") ?? "",
      clientSecret: Deno.env.get("OURA_CLIENT_SECRET") ?? "",
      authUrl: "https://cloud.ouraring.com/oauth/authorize",
      tokenUrl: "https://api.ouraring.com/oauth/token",
      apiBase: "https://api.ouraring.com/v2",
      scope: "daily heartrate personal",
      useBasicAuthOnToken: false,
    };
  }
  if (provider === "whoop") {
    return {
      provider,
      clientId: Deno.env.get("WHOOP_CLIENT_ID") ?? "",
      clientSecret: Deno.env.get("WHOOP_CLIENT_SECRET") ?? "",
      authUrl: "https://api.prod.whoop.com/oauth/oauth2/auth",
      tokenUrl: "https://api.prod.whoop.com/oauth/oauth2/token",
      apiBase: "https://api.prod.whoop.com/developer",
      scope: "read:recovery read:sleep read:cycles read:profile offline",
      useBasicAuthOnToken: false,
    };
  }
  if (provider === "wahoo") {
    return {
      provider,
      clientId: Deno.env.get("WAHOO_CLIENT_ID") ?? "",
      clientSecret: Deno.env.get("WAHOO_CLIENT_SECRET") ?? "",
      authUrl: "https://api.wahooligan.com/oauth/authorize",
      tokenUrl: "https://api.wahooligan.com/oauth/token",
      apiBase: "https://api.wahooligan.com/v1",
      scope: "user_read workouts_read workouts_write plans_read plans_write offline_data",
      useBasicAuthOnToken: false,
    };
  }
  if (provider === "fitbit") {
    return {
      provider,
      clientId: Deno.env.get("FITBIT_CLIENT_ID") ?? "",
      clientSecret: Deno.env.get("FITBIT_CLIENT_SECRET") ?? "",
      authUrl: "https://www.fitbit.com/oauth2/authorize",
      tokenUrl: "https://api.fitbit.com/oauth2/token",
      apiBase: "https://api.fitbit.com",
      scope: "activity heartrate sleep profile",
      useBasicAuthOnToken: true,
    };
  }
  return {
    provider: "coros",
    clientId: Deno.env.get("COROS_CLIENT_ID") ?? "",
    clientSecret: Deno.env.get("COROS_CLIENT_SECRET") ?? "",
    authUrl: Deno.env.get("COROS_AUTH_URL") ?? "https://open.coros.com/oauth2/authorize",
    tokenUrl: Deno.env.get("COROS_TOKEN_URL") ?? "https://open.coros.com/oauth2/accesstoken",
    apiBase: (Deno.env.get("COROS_API_BASE") ?? "https://open.coros.com").replace(/\/+$/, ""),
    scope: "",
    useBasicAuthOnToken: false,
  };
}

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

async function getStatusesPayload(
  admin: ReturnType<typeof createClient>,
  userId: string
) {
  const [connsRes, recRes] = await Promise.all([
    admin
      .from("wearable_connections")
      .select("provider, external_user_id, connected_at, last_synced_at")
      .eq("user_id", userId),
    admin
      .from("wearable_recovery_snapshots")
      .select(
        "provider, recorded_date, readiness_score, sleep_score, sleep_duration_min, hrv_ms, resting_hr, strain_score, updated_at"
      )
      .eq("user_id", userId)
      .gte("recorded_date", new Date(Date.now() - 7 * 86400 * 1000).toISOString().slice(0, 10))
      .order("recorded_date", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (connsRes.error && !isMissingRelationError(connsRes.error)) {
    throw new Error(connsRes.error.message);
  }

  const connMap = new Map<string, Record<string, unknown>>();
  for (const row of connsRes.data ?? []) {
    connMap.set(String(row.provider), row as Record<string, unknown>);
  }

  const statuses: Record<string, Record<string, unknown>> = {};
  for (const p of CLOUD_PROVIDERS) {
    const cfg = getProviderConfig(p);
    const row = connMap.get(p);
    statuses[p] = {
      provider: p,
      configured: Boolean(cfg.clientId && cfg.clientSecret),
      connected: Boolean(row),
      externalUserId: row?.external_user_id ? String(row.external_user_id) : null,
      connectedAt: row?.connected_at ? String(row.connected_at) : null,
      lastSyncedAt: row?.last_synced_at ? String(row.last_synced_at) : null,
    };
  }

  const r = recRes.data;
  const latestRecovery = r
    ? {
        provider: String(r.provider),
        recordedDate: String(r.recorded_date),
        readinessScore: r.readiness_score != null ? Number(r.readiness_score) : null,
        sleepScore: r.sleep_score != null ? Number(r.sleep_score) : null,
        sleepDurationMin: r.sleep_duration_min != null ? Number(r.sleep_duration_min) : null,
        hrvMs: r.hrv_ms != null ? Number(r.hrv_ms) : null,
        restingHr: r.resting_hr != null ? Number(r.resting_hr) : null,
        strainScore: r.strain_score != null ? Number(r.strain_score) : null,
        updatedAt: r.updated_at ? String(r.updated_at) : null,
      }
    : null;

  return { statuses, latestRecovery };
}

async function ensureFreshToken(
  admin: ReturnType<typeof createClient>,
  userId: string,
  conn: Record<string, unknown>,
  cfg: ProviderConfig
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = conn.expires_at != null ? Number(conn.expires_at) : null;
  const refreshToken = conn.refresh_token ? String(conn.refresh_token) : "";
  const accessToken = String(conn.access_token ?? "");

  if (!expSec || expSec > nowSec + 120 || !refreshToken) {
    return accessToken;
  }

  const form = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (cfg.useBasicAuthOnToken) {
    headers.Authorization = `Basic ${btoa(`${cfg.clientId}:${cfg.clientSecret}`)}`;
  } else {
    form.set("client_id", cfg.clientId);
    form.set("client_secret", cfg.clientSecret);
  }

  const res = await fetch(cfg.tokenUrl, {
    method: "POST",
    headers,
    body: form.toString(),
  });
  if (!res.ok) {
    return accessToken;
  }
  const refreshed = await res.json().catch(() => ({}));
  const nextAccess = String(refreshed?.access_token ?? "");
  if (!nextAccess) return accessToken;

  const nextRefresh = refreshed?.refresh_token ? String(refreshed.refresh_token) : refreshToken;
  const nextExpiresAt =
    refreshed?.expires_in != null
      ? nowSec + Math.max(60, Number(refreshed.expires_in))
      : expSec;

  await admin
    .from("wearable_connections")
    .update({
      access_token: nextAccess,
      refresh_token: nextRefresh,
      expires_at: nextExpiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("provider", cfg.provider);

  return nextAccess;
}

async function syncProviderRecovery(
  admin: ReturnType<typeof createClient>,
  userId: string,
  conn: Record<string, unknown>,
  cfg: ProviderConfig
): Promise<number> {
  const token = await ensureFreshToken(admin, userId, conn, cfg);
  const now = new Date();
  const todayYmd = now.toISOString().slice(0, 10);
  const weekAgoYmd = new Date(now.getTime() - 7 * 86400 * 1000).toISOString().slice(0, 10);
  const snapshots = new Map<string, Record<string, unknown>>();

  const ensureDay = (ymd: string) => {
    const existing = snapshots.get(ymd) ?? {
      user_id: userId,
      provider: cfg.provider,
      recorded_date: ymd,
      readiness_score: null,
      sleep_score: null,
      sleep_duration_min: null,
      hrv_ms: null,
      resting_hr: null,
      strain_score: null,
      raw_json: {},
      updated_at: now.toISOString(),
    };
    snapshots.set(ymd, existing);
    return existing;
  };

  if (cfg.provider === "oura") {
    const [readinessRes, sleepRes] = await Promise.all([
      fetch(
        `${cfg.apiBase}/usercollection/daily_readiness?start_date=${weekAgoYmd}&end_date=${todayYmd}`,
        { headers: { Authorization: `Bearer ${token}` } }
      ),
      fetch(
        `${cfg.apiBase}/usercollection/daily_sleep?start_date=${weekAgoYmd}&end_date=${todayYmd}`,
        { headers: { Authorization: `Bearer ${token}` } }
      ),
    ]);
    if (readinessRes.ok) {
      const json = await readinessRes.json().catch(() => ({}));
      for (const item of json?.data ?? []) {
        const day = String(item.day ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const row = ensureDay(day);
        if (item.score != null) row.readiness_score = Number(item.score);
        if (item.contributors?.resting_heart_rate != null) {
          row.resting_hr = Number(item.contributors.resting_heart_rate);
        }
        if (item.contributors?.hrv_balance != null && row.hrv_ms == null) {
          row.hrv_ms = Number(item.contributors.hrv_balance);
        }
        row.raw_json = { ...(row.raw_json as object), readiness: item };
      }
    }
    if (sleepRes.ok) {
      const json = await sleepRes.json().catch(() => ({}));
      for (const item of json?.data ?? []) {
        const day = String(item.day ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const row = ensureDay(day);
        if (item.score != null) row.sleep_score = Number(item.score);
        row.raw_json = { ...(row.raw_json as object), sleep: item };
      }
    }
  } else if (cfg.provider === "polar") {
    const [nrRes, sleepRes] = await Promise.all([
      fetch(`${cfg.apiBase}/users/nightly-recharge`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      }),
      fetch(`${cfg.apiBase}/users/sleep`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      }),
    ]);
    if (nrRes.ok) {
      const json = await nrRes.json().catch(() => ({}));
      for (const item of json?.recharges ?? []) {
        const day = String(item.date ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const row = ensureDay(day);
        if (item.ans_charge != null) {
          // Polar ans_charge is -10..+10; map to 0..100 readiness estimate
          row.readiness_score = Math.max(0, Math.min(100, Math.round((Number(item.ans_charge) + 10) * 5)));
        }
        if (item.hrv_avg != null) row.hrv_ms = Number(item.hrv_avg);
        if (item.heart_rate_avg != null) row.resting_hr = Number(item.heart_rate_avg);
        row.raw_json = { ...(row.raw_json as object), nightlyRecharge: item };
      }
    }
    if (sleepRes.ok) {
      const json = await sleepRes.json().catch(() => ({}));
      for (const item of json?.nights ?? []) {
        const day = String(item.date ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const row = ensureDay(day);
        if (item.sleep_score != null) row.sleep_score = Number(item.sleep_score);
        if (item.sleep_start_time && item.sleep_end_time) {
          const mins = Math.round(
            (new Date(item.sleep_end_time).getTime() - new Date(item.sleep_start_time).getTime()) /
              60000
          );
          if (mins > 0 && mins < 1440) row.sleep_duration_min = mins;
        }
        row.raw_json = { ...(row.raw_json as object), sleep: item };
      }
    }
  } else if (cfg.provider === "whoop") {
    const startIso = new Date(now.getTime() - 7 * 86400 * 1000).toISOString();
    const [recRes, sleepRes] = await Promise.all([
      fetch(`${cfg.apiBase}/v2/recovery?start=${encodeURIComponent(startIso)}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${cfg.apiBase}/v2/activity/sleep?start=${encodeURIComponent(startIso)}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);
    if (recRes.ok) {
      const json = await recRes.json().catch(() => ({}));
      for (const item of json?.records ?? []) {
        const day = String(item.created_at ?? todayYmd).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const row = ensureDay(day);
        const score = item.score ?? {};
        if (score.recovery_score != null) row.readiness_score = Number(score.recovery_score);
        if (score.hrv_rmssd_milli != null) row.hrv_ms = Math.round(Number(score.hrv_rmssd_milli));
        if (score.resting_heart_rate != null) row.resting_hr = Number(score.resting_heart_rate);
        row.raw_json = { ...(row.raw_json as object), recovery: item };
      }
    }
    if (sleepRes.ok) {
      const json = await sleepRes.json().catch(() => ({}));
      for (const item of json?.records ?? []) {
        const day = String(item.start ?? todayYmd).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const row = ensureDay(day);
        const score = item.score ?? {};
        if (score.sleep_performance_percentage != null) {
          row.sleep_score = Number(score.sleep_performance_percentage);
        }
        const stageMs =
          Number(score?.stage_summary?.total_in_bed_time_milli ?? 0) -
          Number(score?.stage_summary?.total_awake_time_milli ?? 0);
        if (stageMs > 0) row.sleep_duration_min = Math.round(stageMs / 60000);
        row.raw_json = { ...(row.raw_json as object), sleep: item };
      }
    }
  } else if (cfg.provider === "fitbit") {
    const [sleepRes, hrRes, hrvRes] = await Promise.all([
      fetch(`${cfg.apiBase}/1.2/user/-/sleep/date/${weekAgoYmd}/${todayYmd}.json`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${cfg.apiBase}/1/user/-/activities/heart/date/today/7d.json`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${cfg.apiBase}/1/user/-/hrv/date/${weekAgoYmd}/${todayYmd}.json`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);

    if (sleepRes.ok) {
      const json = await sleepRes.json().catch(() => ({}));
      for (const item of json?.sleep ?? []) {
        const day = String(item.dateOfSleep ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const row = ensureDay(day);
        if (item.minutesAsleep != null) {
          const prev = Number(row.sleep_duration_min ?? 0);
          row.sleep_duration_min = prev + Math.round(Number(item.minutesAsleep));
        }
        if (item.efficiency != null && row.sleep_score == null) {
          row.sleep_score = Number(item.efficiency);
        }
        row.raw_json = { ...(row.raw_json as object), sleep: item };
      }
    }
    if (hrRes.ok) {
      const json = await hrRes.json().catch(() => ({}));
      for (const item of json?.["activities-heart"] ?? []) {
        const day = String(item.dateTime ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const rhr = item.value?.restingHeartRate;
        if (rhr != null) {
          const row = ensureDay(day);
          row.resting_hr = Number(rhr);
          row.raw_json = { ...(row.raw_json as object), heart: item };
        }
      }
    }
    if (hrvRes.ok) {
      const json = await hrvRes.json().catch(() => ({}));
      for (const item of json?.hrv ?? []) {
        const day = String(item.dateTime ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const rmssd = item.value?.dailyRmssd;
        if (rmssd != null) {
          const row = ensureDay(day);
          row.hrv_ms = Math.round(Number(rmssd));
          row.raw_json = { ...(row.raw_json as object), hrv: item };
        }
      }
    }
  }

  const rows = Array.from(snapshots.values());
  if (rows.length > 0) {
    await admin
      .from("wearable_recovery_snapshots")
      .upsert(rows, { onConflict: "user_id,provider,recorded_date" });
  }

  await admin
    .from("wearable_connections")
    .update({ last_synced_at: now.toISOString(), updated_at: now.toISOString() })
    .eq("user_id", userId)
    .eq("provider", cfg.provider);

  return rows.length;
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
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser(token);
    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "");

    if (action === "get_statuses") {
      return jsonResponse(await getStatusesPayload(admin, user.id));
    }

    if (action === "save_native_recovery") {
      const provider = String(body?.provider ?? "");
      if (!NATIVE_PROVIDERS.has(provider)) {
        return jsonResponse({ error: "provider must be apple_health or health_connect" }, 400);
      }
      const recordedDate = String(
        body?.recordedDate ?? new Date().toISOString().slice(0, 10)
      ).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(recordedDate)) {
        return jsonResponse({ error: "recordedDate must be YYYY-MM-DD" }, 400);
      }

      await admin.from("wearable_recovery_snapshots").upsert(
        {
          user_id: user.id,
          provider,
          recorded_date: recordedDate,
          readiness_score:
            body?.readinessScore != null ? Number(body.readinessScore) : null,
          sleep_score: body?.sleepScore != null ? Number(body.sleepScore) : null,
          sleep_duration_min:
            body?.sleepDurationMin != null ? Math.round(Number(body.sleepDurationMin)) : null,
          hrv_ms: body?.hrvMs != null ? Number(body.hrvMs) : null,
          resting_hr: body?.restingHr != null ? Number(body.restingHr) : null,
          strain_score: body?.strainScore != null ? Number(body.strainScore) : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,provider,recorded_date" }
      );

      return jsonResponse(await getStatusesPayload(admin, user.id));
    }

    const provider = String(body?.provider ?? "") as CloudProvider;
    if (!CLOUD_PROVIDERS.includes(provider)) {
      return jsonResponse({ error: `Unsupported wearable provider: ${provider}` }, 400);
    }
    const cfg = getProviderConfig(provider);

    if (action === "get_authorize_url") {
      if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
        return jsonResponse(
          {
            error: "Cloud & Watch Sync Pass required for wearable connections.",
            requiresSyncPass: true,
          },
          402
        );
      }
      if (!cfg.clientId || !cfg.clientSecret) {
        return jsonResponse(
          { error: `${provider.toUpperCase()} API credentials are not configured yet.` },
          400
        );
      }
      const redirectUri = String(body?.redirectUri ?? "https://app.foundrylift.com/").trim();
      if (!isAllowedOAuthRedirectUri(redirectUri)) {
        return jsonResponse({ error: "Invalid redirectUri" }, 400);
      }
      const state = generateState(provider);
      const { error: stateErr } = await admin.from("wearable_oauth_states").insert({
        state,
        user_id: user.id,
        provider,
        redirect_uri: redirectUri,
      });
      if (stateErr) return jsonResponse({ error: stateErr.message }, 400);

      const authParams = new URLSearchParams({
        response_type: "code",
        client_id: cfg.clientId,
        redirect_uri: redirectUri,
        state,
      });
      if (cfg.scope) {
        authParams.set("scope", cfg.scope);
      }
      return jsonResponse({ url: `${cfg.authUrl}?${authParams.toString()}`, state });
    }

    if (action === "exchange_code") {
      const code = String(body?.code ?? "").trim();
      const state = String(body?.state ?? "").trim();
      if (!code || !state) {
        return jsonResponse({ error: "Missing OAuth code or state" }, 400);
      }

      const { data: stateRow, error: stateErr } = await admin
        .from("wearable_oauth_states")
        .select("*")
        .eq("state", state)
        .eq("user_id", user.id)
        .eq("provider", provider)
        .maybeSingle();

      if (stateErr || !stateRow) {
        return jsonResponse({ error: "Invalid or expired wearable OAuth state" }, 400);
      }
      const ageMs = Date.now() - new Date(String(stateRow.created_at)).getTime();
      if (!Number.isFinite(ageMs) || ageMs > OAUTH_STATE_TTL_MS) {
        return jsonResponse({ error: "Wearable OAuth session expired. Try again." }, 400);
      }

      const form = new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: String(stateRow.redirect_uri),
      });
      const headers: Record<string, string> = {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      };
      if (cfg.useBasicAuthOnToken) {
        headers.Authorization = `Basic ${btoa(`${cfg.clientId}:${cfg.clientSecret}`)}`;
      } else {
        form.set("client_id", cfg.clientId);
        form.set("client_secret", cfg.clientSecret);
      }

      const tokRes = await fetch(cfg.tokenUrl, {
        method: "POST",
        headers,
        body: form.toString(),
      });
      const tokJson = await tokRes.json().catch(() => ({}));
      if (!tokRes.ok || !tokJson?.access_token) {
        return jsonResponse(
          {
            error:
              typeof tokJson?.error_description === "string"
                ? tokJson.error_description
                : `Failed exchanging ${provider} OAuth code (${tokRes.status})`,
          },
          400
        );
      }

      const accessToken = String(tokJson.access_token);
      const refreshToken = tokJson.refresh_token ? String(tokJson.refresh_token) : null;
      const nowSec = Math.floor(Date.now() / 1000);
      const expiresAt =
        tokJson.expires_in != null ? nowSec + Math.max(60, Number(tokJson.expires_in)) : null;

      let externalUserId = tokJson.x_user_id
        ? String(tokJson.x_user_id)
        : tokJson.user_id
        ? String(tokJson.user_id)
        : null;

      // Polar AccessLink requires registering the user with our member-id once per connection
      if (provider === "polar") {
        const regRes = await fetch(`${cfg.apiBase}/users`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ "member-id": user.id }),
        }).catch(() => null);
        if (regRes && (regRes.ok || regRes.status === 409)) {
          const regJson = await regRes.json().catch(() => null);
          if (regJson?.["polar-user-id"]) {
            externalUserId = String(regJson["polar-user-id"]);
          }
        }
      }

      // WHOOP v2 user id lookup
      if (provider === "whoop" && !externalUserId) {
        const profRes = await fetch(`${cfg.apiBase}/v2/user/profile/basic`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        }).catch(() => null);
        if (profRes?.ok) {
          const profJson = await profRes.json().catch(() => null);
          if (profJson?.user_id != null) externalUserId = String(profJson.user_id);
        }
      }

      // Wahoo v1 user id lookup
      if (provider === "wahoo" && !externalUserId) {
        const profRes = await fetch(`${cfg.apiBase}/user`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        }).catch(() => null);
        if (profRes?.ok) {
          const profJson = await profRes.json().catch(() => null);
          if (profJson?.id != null) externalUserId = String(profJson.id);
        }
      }

      const nowIso = new Date().toISOString();
      const connRow = {
        user_id: user.id,
        provider,
        external_user_id: externalUserId,
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
        scopes: cfg.scope ? cfg.scope.split(/\s+/) : [],
        connected_at: nowIso,
        updated_at: nowIso,
      };

      const { error: upsertErr } = await admin
        .from("wearable_connections")
        .upsert(connRow, { onConflict: "user_id,provider" });
      if (upsertErr) return jsonResponse({ error: upsertErr.message }, 400);

      await admin.from("wearable_oauth_states").delete().eq("state", state);

      try {
        await syncProviderRecovery(admin, user.id, connRow, cfg);
      } catch {
        // Non-fatal: connection succeeded even if initial metrics fetch had no recent nights
      }

      return jsonResponse(await getStatusesPayload(admin, user.id));
    }

    if (action === "sync_recovery") {
      if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
        return jsonResponse(
          { error: "Cloud & Watch Sync Pass required.", requiresSyncPass: true },
          402
        );
      }
      const { data: conn } = await admin
        .from("wearable_connections")
        .select("*")
        .eq("user_id", user.id)
        .eq("provider", provider)
        .maybeSingle();
      if (!conn) {
        return jsonResponse({ error: `${provider} is not connected.` }, 404);
      }

      const syncedCount = await syncProviderRecovery(admin, user.id, conn, cfg);
      const statusPayload = await getStatusesPayload(admin, user.id);
      return jsonResponse({ ...statusPayload, syncedCount });
    }

    if (action === "disconnect") {
      const { data: conn } = await admin
        .from("wearable_connections")
        .select("external_user_id, access_token")
        .eq("user_id", user.id)
        .eq("provider", provider)
        .maybeSingle();

      if (provider === "polar" && conn?.external_user_id && conn?.access_token) {
        await fetch(`${cfg.apiBase}/users/${encodeURIComponent(String(conn.external_user_id))}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${String(conn.access_token)}` },
        }).catch(() => {});
      }

      await admin
        .from("wearable_connections")
        .delete()
        .eq("user_id", user.id)
        .eq("provider", provider);

      return jsonResponse(await getStatusesPayload(admin, user.id));
    }

    if (action === "push_wahoo_workout" && provider === "wahoo") {
      if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
        return jsonResponse(
          { error: "Cloud & Watch Sync Pass required to push workouts to Wahoo.", requiresSyncPass: true },
          402
        );
      }
      const { data: conn } = await admin
        .from("wearable_connections")
        .select("*")
        .eq("user_id", user.id)
        .eq("provider", "wahoo")
        .maybeSingle();
      if (!conn) {
        return jsonResponse({ error: "Wahoo is not connected." }, 404);
      }

      const freshToken = await ensureFreshToken(admin, user.id, conn, cfg);
      const plannedWorkoutId = String(body?.plannedWorkoutId ?? "");
      const scheduledDate = String(
        body?.scheduledDate ?? new Date().toISOString().slice(0, 10)
      ).slice(0, 10);
      const workoutPayload = (body?.workoutPayload as Record<string, unknown> | undefined) ?? {};
      const title = String(workoutPayload.name ?? "Foundry Run");
      const durationMin = Math.max(
        10,
        Math.round(Number(workoutPayload.estimated_duration_sec ?? 2700) / 60)
      );

      const family =
        workoutPayload.workout_type_family === "cycling" ? "cycling" : "running";
      const planForm = new URLSearchParams({
        "plan[name]": title,
        "plan[description]": String(workoutPayload.description ?? "Synced from Foundry"),
        "plan[external_id]": `foundry-${plannedWorkoutId || crypto.randomUUID()}`,
        "plan[provider_updated_at]": new Date().toISOString(),
        "plan[workout_type_family]": family,
      });

      const planRes = await fetch(`${cfg.apiBase}/plans`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${freshToken}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: planForm.toString(),
      });
      const planJson = await planRes.json().catch(() => ({}));
      if (!planRes.ok) {
        return jsonResponse(
          {
            error:
              typeof planJson?.error === "string"
                ? planJson.error
                : `Wahoo Plans API error (${planRes.status})`,
          },
          400
        );
      }
      const wahooPlanId =
        planJson?.id != null
          ? String(planJson.id)
          : planJson?.plan?.id != null
          ? String(planJson.plan.id)
          : null;

      let wahooWorkoutId: string | null = null;
      const wForm = new URLSearchParams({
        "workout[name]": title,
        "workout[starts]": `${scheduledDate}T08:00:00Z`,
        "workout[minutes]": String(durationMin),
        "workout[workout_type_id]": family === "cycling" ? "0" : "1",
      });
      if (wahooPlanId) {
        wForm.set("workout[plan_id]", wahooPlanId);
      }
      const wRes = await fetch(`${cfg.apiBase}/workouts`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${freshToken}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: wForm.toString(),
      }).catch(() => null);
      if (wRes?.ok) {
        const wJson = await wRes.json().catch(() => ({}));
        if (wJson?.id != null) wahooWorkoutId = String(wJson.id);
        else if (wJson?.workout?.id != null) wahooWorkoutId = String(wJson.workout.id);
      }

      if (plannedWorkoutId) {
        await admin
          .from("planned_workouts")
          .update({
            wahoo_plan_id: wahooPlanId,
            wahoo_workout_id: wahooWorkoutId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", plannedWorkoutId)
          .eq("user_id", user.id);
      }

      return jsonResponse({ synced: true, wahooPlanId, wahooWorkoutId });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Wearables bridge error" },
      500
    );
  }
});
