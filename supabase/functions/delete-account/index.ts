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
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Server configuration missing" }, 500);
    }

    const userClient = createClient(supabaseUrl, apiKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser(token);

    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const payload = await req.json().catch(() => ({}));
    if (payload?.confirm !== true) {
      return jsonResponse({ error: "Confirmation is required" }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Best-effort Strava deauthorization if connected
    try {
      const { data: conn } = await adminClient
        .from("strava_connections")
        .select("access_token")
        .eq("user_id", user.id)
        .maybeSingle();

      if (conn?.access_token) {
        await fetch("https://www.strava.com/oauth/deauthorize", {
          method: "POST",
          headers: { Authorization: `Bearer ${conn.access_token}` },
        });
      }
    } catch {
      // Never block account deletion on external API timeouts
    }

    const tablesToPurge = [
      "workout_sets",
      "workout_exercises",
      "workouts",
      "exercise_preferences",
      "custom_exercises",
      "strava_connections",
      "user_settings",
    ] as const;

    for (const table of tablesToPurge) {
      const { error } = await adminClient
        .from(table)
        .delete()
        .eq("user_id", user.id);
      if (error) {
        throw new Error(`Failed clearing ${table}: ${error.message}`);
      }
    }

    const { error: delAuthErr } = await adminClient.auth.admin.deleteUser(user.id);
    if (delAuthErr) {
      throw new Error(`Failed deleting auth user: ${delAuthErr.message}`);
    }

    return jsonResponse({ deleted: true });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Failed deleting account" },
      500
    );
  }
});
