import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;
const SYNC_PASS_GRACE_MS = 7 * 86400 * 1000;
const TRIAL_WINDOW_MS = 7 * 86400 * 1000;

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

function generateStravaState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `foundry_strava:${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractDuplicateActivityId(errText: string): number | null {
  const match = errText.match(/duplicate of activity\s+(\d+)/i);
  return match ? Number(match[1]) : null;
}

interface StravaConnectionRow {
  user_id: string;
  athlete_id: number;
  athlete_name: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  scope: string;
  connected_at: string;
}

async function ensureFreshToken(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  conn: StravaConnectionRow,
  clientId: string,
  clientSecret: string
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (conn.expires_at > nowSec + 120) {
    return conn.access_token;
  }

  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: conn.refresh_token,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Strava token refresh failed (${res.status}): ${text}`);
  }

  const refreshed = await res.json();
  const { error } = await supabase
    .from("strava_connections")
    .update({
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token,
      expires_at: refreshed.expires_at,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);

  if (error) throw new Error(`Failed saving refreshed Strava token: ${error.message}`);
  return refreshed.access_token as string;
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

    if (!serviceRoleKey) {
      return jsonResponse({ error: "Server configuration missing" }, 500);
    }
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const clientId = Deno.env.get("STRAVA_CLIENT_ID") ?? "";
    const clientSecret = Deno.env.get("STRAVA_CLIENT_SECRET") ?? "";
    const configured = Boolean(clientId && clientSecret);

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action ?? "");

    if (action === "get_status") {
      const { data: conn, error } = await admin
        .from("strava_connections")
        .select("athlete_id, athlete_name, scope, connected_at")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;

      return jsonResponse({
        configured,
        connected: Boolean(conn),
        athleteId: conn?.athlete_id ?? null,
        athleteName: conn?.athlete_name ?? null,
        scope: conn?.scope ?? null,
        connectedAt: conn?.connected_at ?? null,
      });
    }

    if (!configured) {
      return jsonResponse(
        {
          error:
            "Strava secrets not configured yet. Set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET in Supabase Edge Function Secrets.",
          configured: false,
        },
        400
      );
    }

    if (action === "get_authorize_url") {
      const redirectUri = String(payload?.redirectUri ?? "").trim();
      if (!redirectUri) {
        return jsonResponse({ error: "redirectUri is required" }, 400);
      }
      if (!isAllowedOAuthRedirectUri(redirectUri)) {
        return jsonResponse({ error: "Invalid redirectUri" }, 400);
      }

      let state = "foundry_strava";
      if (payload?.useNonceState === true) {
        const candidateState = generateStravaState();
        const { error: stateErr } = await admin.from("strava_oauth_states").insert({
          state: candidateState,
          user_id: user.id,
          redirect_uri: redirectUri,
        });
        if (!stateErr) {
          state = candidateState;
        } else if (stateErr.code !== "42P01" && stateErr.code !== "PGRST205") {
          throw stateErr;
        }
      }

      const url = new URL("https://www.strava.com/oauth/authorize");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("approval_prompt", "auto");
      url.searchParams.set("scope", "read,activity:read_all,activity:write");
      url.searchParams.set("state", state);

      return jsonResponse({ url: url.toString(), state });
    }

    if (action === "exchange_code") {
      const code = String(payload?.code ?? "");
      const incomingState = typeof payload?.state === "string" ? payload.state.trim() : "";
      if (!code) return jsonResponse({ error: "OAuth code is required" }, 400);

      if (incomingState.startsWith("foundry_strava:")) {
        const { data: stateRow, error: stateErr } = await admin
          .from("strava_oauth_states")
          .select("state, created_at")
          .eq("state", incomingState)
          .eq("user_id", user.id)
          .maybeSingle();
        if (stateErr) throw stateErr;
        if (!stateRow) {
          return jsonResponse({ error: "Strava OAuth state expired or invalid. Please try again." }, 400);
        }
        await admin
          .from("strava_oauth_states")
          .delete()
          .eq("state", incomingState)
          .eq("user_id", user.id);
        const createdAtMs = new Date(String(stateRow.created_at)).getTime();
        if (!Number.isFinite(createdAtMs) || Date.now() - createdAtMs > OAUTH_STATE_TTL_MS) {
          return jsonResponse({ error: "Strava authorization window expired. Please try again." }, 400);
        }
      }

      const res = await fetch("https://www.strava.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: "authorization_code",
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        return jsonResponse(
          { error: `Strava token exchange failed (${res.status}): ${text}` },
          400
        );
      }

      const data = await res.json();
      const athlete = data.athlete ?? {};
      const athleteName =
        [athlete.firstname, athlete.lastname].filter(Boolean).join(" ").trim() ||
        athlete.username ||
        "Strava Athlete";

      const nowIso = new Date().toISOString();
      const { error: upsertErr } = await admin.from("strava_connections").upsert({
        user_id: user.id,
        athlete_id: Number(athlete.id ?? 0),
        athlete_name: athleteName,
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: Number(data.expires_at ?? 0),
        scope: String(payload?.scope ?? "read,activity:read_all,activity:write"),
        connected_at: nowIso,
        updated_at: nowIso,
      });

      if (upsertErr) throw upsertErr;

      return jsonResponse({
        configured: true,
        connected: true,
        athleteId: Number(athlete.id ?? 0),
        athleteName,
        connectedAt: nowIso,
      });
    }

    // Remaining actions require an existing Strava connection
    const { data: conn, error: connErr } = await admin
      .from("strava_connections")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (connErr) throw connErr;
    if (!conn) {
      return jsonResponse({ error: "Strava is not connected" }, 400);
    }

    if (action === "disconnect") {
      try {
        const freshToken = await ensureFreshToken(
          admin,
          user.id,
          conn as StravaConnectionRow,
          clientId,
          clientSecret
        );
        await fetch("https://www.strava.com/oauth/deauthorize", {
          method: "POST",
          headers: { Authorization: `Bearer ${freshToken}` },
        });
      } catch {
        // Best-effort deauthorize; always remove local DB row
      }

      const { error: delErr } = await admin
        .from("strava_connections")
        .delete()
        .eq("user_id", user.id);
      if (delErr) throw delErr;

      return jsonResponse({ configured: true, connected: false });
    }

    if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
      return jsonResponse(
        { error: "Cloud & Watch Sync Pass required for Strava sync.", requiresSyncPass: true },
        402
      );
    }

    const accessToken = await ensureFreshToken(
      admin,
      user.id,
      conn as StravaConnectionRow,
      clientId,
      clientSecret
    );

    if (action === "post_workout") {
      const workoutId = String(payload?.workoutId ?? "");
      const rawName = String(payload?.name ?? "Strength Training").trim();
      const name = /^\s*foundry\b/i.test(rawName)
        ? rawName
        : `Foundry: ${rawName.replace(/^\s*foundry\s*[:·\-—]\s*/i, "").trim() || "Strength Workout"}`;
      const startDateLocal = String(payload?.startDateLocal ?? new Date().toISOString());
      const startedAtIso = typeof payload?.startedAtIso === "string" ? payload.startedAtIso : "";
      const elapsedTimeSec = Math.max(60, Math.round(Number(payload?.elapsedTimeSec ?? 1800)));
      const description = String(payload?.description ?? "");
      const fitBase64 = typeof payload?.fitBase64 === "string" ? payload.fitBase64 : "";

      if (workoutId) {
        const { data: existingW } = await admin
          .from("workouts")
          .select("strava_activity_id")
          .eq("id", workoutId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (existingW?.strava_activity_id) {
          return jsonResponse({
            stravaActivityId: Number(existingW.strava_activity_id),
            stravaUrl: `https://www.strava.com/activities/${existingW.strava_activity_id}`,
            alreadyPosted: true,
          });
        }
      }

      const persistStravaActivityId = async (activityId: number) => {
        if (!workoutId) return;
        await admin
          .from("workouts")
          .update({
            strava_activity_id: activityId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", workoutId)
          .eq("user_id", user.id);
      };

      // Check for an already-synced strength activity (e.g. Garmin Watch -> Strava) and upgrade in place
      try {
        const targetLocalKey = startDateLocal.slice(0, 19);
        const targetUtcMs = startedAtIso ? Date.parse(startedAtIso) : NaN;
        const recentRes = await fetch(
          "https://www.strava.com/api/v3/athlete/activities?per_page=10",
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (recentRes.ok) {
          const recentList = (await recentRes.json()) as Array<Record<string, unknown>>;
          const matchedAct = recentList.find((act) => {
            const st = String(act.sport_type ?? act.type ?? "");
            if (st !== "WeightTraining" && st !== "Workout") return false;
            const actUtcMs = Date.parse(String(act.start_date ?? ""));
            if (Number.isFinite(targetUtcMs) && Number.isFinite(actUtcMs)) {
              if (Math.abs(actUtcMs - targetUtcMs) <= 240_000) return true;
            }
            const actLocal = String(act.start_date_local ?? "").slice(0, 19);
            const actLocalMs = Date.parse(`${actLocal}Z`);
            const targetLocalMs = Date.parse(`${targetLocalKey}Z`);
            return (
              Number.isFinite(actLocalMs) &&
              Number.isFinite(targetLocalMs) &&
              Math.abs(actLocalMs - targetLocalMs) <= 240_000
            );
          });
          if (matchedAct?.id) {
            const existingId = Number(matchedAct.id);
            const updRes = await fetch(
              `https://www.strava.com/api/v3/activities/${existingId}`,
              {
                method: "PUT",
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  name,
                  ...(description ? { description } : {}),
                }),
              }
            );
            if (updRes.ok) {
              await persistStravaActivityId(existingId);
              return jsonResponse({
                stravaActivityId: existingId,
                stravaUrl: `https://www.strava.com/activities/${existingId}`,
                alreadyPosted: false,
                upgradedExisting: true,
              });
            }
          }
        }
      } catch {
        // Non-fatal; proceed to standard upload/post
      }

      if (fitBase64.length > 0) {
        try {
          const fitBytes = decodeBase64ToBytes(fitBase64);
          const formData = new FormData();
          formData.append(
            "file",
            new Blob([fitBytes], { type: "application/octet-stream" }),
            `foundry-${workoutId || Date.now()}.fit`
          );
          formData.append("data_type", "fit");
          formData.append("name", name);
          if (description) formData.append("description", description);
          formData.append("external_id", `foundry-${workoutId || Date.now()}`);

          const uploadRes = await fetch("https://www.strava.com/api/v3/uploads", {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}` },
            body: formData,
          });

          if (uploadRes.ok) {
            let uploadState = await uploadRes.json();
            const uploadId = Number(uploadState?.id ?? 0);

            for (
              let attempt = 0;
              attempt < 12 &&
              uploadId > 0 &&
              !uploadState?.activity_id &&
              !uploadState?.error;
              attempt++
            ) {
              await sleep(1000);
              const pollRes = await fetch(
                `https://www.strava.com/api/v3/uploads/${uploadId}`,
                {
                  headers: { Authorization: `Bearer ${accessToken}` },
                }
              );
              if (!pollRes.ok) break;
              uploadState = await pollRes.json();
            }

            if (uploadState?.activity_id) {
              const stravaActivityId = Number(uploadState.activity_id);
              await persistStravaActivityId(stravaActivityId);
              return jsonResponse({
                stravaActivityId,
                stravaUrl: `https://www.strava.com/activities/${stravaActivityId}`,
                alreadyPosted: false,
                structured: true,
              });
            }

            if (uploadState?.error) {
              const errMsg = String(uploadState.error);
              const dupId = extractDuplicateActivityId(errMsg);
              if (dupId) {
                await persistStravaActivityId(dupId);
                return jsonResponse({
                  stravaActivityId: dupId,
                  stravaUrl: `https://www.strava.com/activities/${dupId}`,
                  alreadyPosted: true,
                  structured: true,
                });
              }
              console.warn("Strava FIT upload rejected, falling back to /activities:", errMsg);
            } else {
              return jsonResponse({
                stravaActivityId: null,
                stravaUrl: null,
                alreadyPosted: false,
                structured: true,
                pending: true,
                uploadId: uploadId || undefined,
              });
            }
          } else {
            const errText = await uploadRes.text();
            const dupId = extractDuplicateActivityId(errText);
            if (dupId) {
              await persistStravaActivityId(dupId);
              return jsonResponse({
                stravaActivityId: dupId,
                stravaUrl: `https://www.strava.com/activities/${dupId}`,
                alreadyPosted: true,
                structured: true,
              });
            }
            console.warn(
              `Strava /uploads HTTP ${uploadRes.status}, falling back to /activities:`,
              errText
            );
          }
        } catch (fitErr) {
          console.warn("Strava FIT upload exception, falling back to /activities:", fitErr);
        }
      }

      const stravaRes = await fetch("https://www.strava.com/api/v3/activities", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          sport_type: "WeightTraining",
          start_date_local: startDateLocal,
          elapsed_time: elapsedTimeSec,
          description,
        }),
      });

      if (!stravaRes.ok) {
        const text = await stravaRes.text();
        return jsonResponse(
          { error: `Strava activity post failed (${stravaRes.status}): ${text}` },
          400
        );
      }

      const created = await stravaRes.json();
      const stravaActivityId = Number(created.id);
      await persistStravaActivityId(stravaActivityId);

      return jsonResponse({
        stravaActivityId,
        stravaUrl: `https://www.strava.com/activities/${stravaActivityId}`,
        alreadyPosted: false,
        structured: false,
      });
    }

    if (action === "get_recent_runs") {
      const days = Math.min(30, Math.max(1, Number(payload?.days ?? 7)));
      const includeCycling = Boolean(payload?.includeCycling);
      const afterUnix = Math.floor((Date.now() - days * 24 * 60 * 60 * 1000) / 1000);

      const actRes = await fetch(
        `https://www.strava.com/api/v3/athlete/activities?after=${afterUnix}&per_page=50`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      if (!actRes.ok) {
        const text = await actRes.text();
        return jsonResponse(
          { error: `Strava activities fetch failed (${actRes.status}): ${text}` },
          400
        );
      }

      const activities = (await actRes.json()) as Array<Record<string, unknown>>;
      const allowedTypes = new Set([
        "Run",
        "TrailRun",
        "VirtualRun",
        ...(includeCycling
          ? [
              "Ride",
              "VirtualRide",
              "GravelRide",
              "MountainBikeRide",
              "EBikeRide",
              "EMountainBikeRide",
              "Handcycle",
              "Velomobile",
            ]
          : []),
      ]);

      const runs = activities
        .filter((a) => allowedTypes.has(String(a.sport_type ?? a.type ?? "")))
        .map((a) => ({
          id: Number(a.id),
          name: String(a.name ?? "Run"),
          sportType: String(a.sport_type ?? a.type ?? "Run"),
          startDate: String(a.start_date ?? a.start_date_local ?? ""),
          distanceMeters: Number(a.distance ?? 0),
          movingTimeSec: Number(a.moving_time ?? 0),
          elapsedTimeSec: Number(a.elapsed_time ?? 0),
          elevationGainMeters: Number(a.total_elevation_gain ?? 0),
          sufferScore: a.suffer_score != null ? Number(a.suffer_score) : null,
          averageHeartrate:
            a.average_heartrate != null ? Number(a.average_heartrate) : null,
          averageWatts:
            a.weighted_average_watts != null
              ? Number(a.weighted_average_watts)
              : a.average_watts != null
              ? Number(a.average_watts)
              : null,
          workoutType: a.workout_type != null ? Number(a.workout_type) : null,
        }));

      return jsonResponse({ runs });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      500
    );
  }
});
