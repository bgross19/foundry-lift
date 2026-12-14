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

    const clientId = Deno.env.get("STRAVA_CLIENT_ID") ?? "";
    const clientSecret = Deno.env.get("STRAVA_CLIENT_SECRET") ?? "";
    const configured = Boolean(clientId && clientSecret);

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action ?? "");

    if (action === "get_status") {
      const { data: conn, error } = await supabase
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
      const redirectUri = String(payload?.redirectUri ?? "");
      if (!redirectUri) {
        return jsonResponse({ error: "redirectUri is required" }, 400);
      }

      const url = new URL("https://www.strava.com/oauth/authorize");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("approval_prompt", "auto");
      url.searchParams.set("scope", "read,activity:read_all,activity:write");
      url.searchParams.set("state", "foundry_strava");

      return jsonResponse({ url: url.toString() });
    }

    if (action === "exchange_code") {
      const code = String(payload?.code ?? "");
      if (!code) return jsonResponse({ error: "OAuth code is required" }, 400);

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
      const { error: upsertErr } = await supabase.from("strava_connections").upsert({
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
    const { data: conn, error: connErr } = await supabase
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
          supabase,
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

      const { error: delErr } = await supabase
        .from("strava_connections")
        .delete()
        .eq("user_id", user.id);
      if (delErr) throw delErr;

      return jsonResponse({ configured: true, connected: false });
    }

    const accessToken = await ensureFreshToken(
      supabase,
      user.id,
      conn as StravaConnectionRow,
      clientId,
      clientSecret
    );

    if (action === "post_workout") {
      const workoutId = String(payload?.workoutId ?? "");
      const name = String(payload?.name ?? "Strength Training");
      const startDateLocal = String(payload?.startDateLocal ?? new Date().toISOString());
      const elapsedTimeSec = Math.max(60, Math.round(Number(payload?.elapsedTimeSec ?? 1800)));
      const description = String(payload?.description ?? "");
      const fitBase64 = typeof payload?.fitBase64 === "string" ? payload.fitBase64 : "";

      if (workoutId) {
        const { data: existingW } = await supabase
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
        await supabase
          .from("workouts")
          .update({
            strava_activity_id: activityId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", workoutId)
          .eq("user_id", user.id);
      };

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
