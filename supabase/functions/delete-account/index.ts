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

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = error.message ?? "";
  return msg.includes("Could not find the table") || msg.includes("does not exist");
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

    // Best-effort Garmin Connect user deregistration if connected
    try {
      const { data: gConn } = await adminClient
        .from("garmin_connections")
        .select("access_token")
        .eq("user_id", user.id)
        .maybeSingle();

      if (gConn?.access_token) {
        const garminWellnessBase = (
          Deno.env.get("GARMIN_WELLNESS_API_BASE") ??
          "https://apis.garmin.com/wellness-api/rest"
        ).replace(/\/+$/, "");
        await fetch(`${garminWellnessBase}/user/registration`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${gConn.access_token}` },
        });
      }
    } catch {
      // Never block account deletion on external API timeouts or missing Garmin table
    }

    // Clear coach attribution on athletes' planned workouts before removing coach/group rows
    const { error: unlinkCoachErr } = await adminClient
      .from("planned_workouts")
      .update({ coach_id: null, group_id: null })
      .eq("coach_id", user.id);
    if (unlinkCoachErr && !isMissingRelationError(unlinkCoachErr)) {
      throw new Error(`Failed clearing coach planned_workouts links: ${unlinkCoachErr.message}`);
    }

    const purgeSteps: Array<{
      table: string;
      run: () => Promise<{ error: { code?: string; message?: string } | null }>;
    }> = [
      {
        table: "workout_sets",
        run: () => adminClient.from("workout_sets").delete().eq("user_id", user.id),
      },
      {
        table: "workout_exercises",
        run: () => adminClient.from("workout_exercises").delete().eq("user_id", user.id),
      },
      {
        table: "workouts",
        run: () => adminClient.from("workouts").delete().eq("user_id", user.id),
      },
      {
        table: "planned_workouts",
        run: () => adminClient.from("planned_workouts").delete().eq("user_id", user.id),
      },
      {
        table: "training_group_members",
        run: () =>
          adminClient
            .from("training_group_members")
            .delete()
            .or(`coach_id.eq.${user.id},athlete_id.eq.${user.id}`),
      },
      {
        table: "training_groups",
        run: () => adminClient.from("training_groups").delete().eq("coach_id", user.id),
      },
      {
        table: "coach_athlete_links",
        run: () =>
          adminClient
            .from("coach_athlete_links")
            .delete()
            .or(`coach_id.eq.${user.id},athlete_id.eq.${user.id}`),
      },
      {
        table: "plan_templates",
        run: () => adminClient.from("plan_templates").delete().eq("coach_id", user.id),
      },
      {
        table: "coach_profiles",
        run: () => adminClient.from("coach_profiles").delete().eq("user_id", user.id),
      },
      {
        table: "intervals_connections",
        run: () => adminClient.from("intervals_connections").delete().eq("user_id", user.id),
      },
      {
        table: "wearable_recovery_snapshots",
        run: () =>
          adminClient.from("wearable_recovery_snapshots").delete().eq("user_id", user.id),
      },
      {
        table: "wearable_oauth_states",
        run: () => adminClient.from("wearable_oauth_states").delete().eq("user_id", user.id),
      },
      {
        table: "wearable_connections",
        run: () => adminClient.from("wearable_connections").delete().eq("user_id", user.id),
      },
      {
        table: "user_api_keys",
        run: () => adminClient.from("user_api_keys").delete().eq("user_id", user.id),
      },
      {
        table: "user_cloud_snapshots",
        run: () => adminClient.from("user_cloud_snapshots").delete().eq("user_id", user.id),
      },
      {
        table: "user_email_preferences",
        run: () => adminClient.from("user_email_preferences").delete().eq("user_id", user.id),
      },
      {
        table: "garmin_activities",
        run: () => adminClient.from("garmin_activities").delete().eq("user_id", user.id),
      },
      {
        table: "garmin_oauth_states",
        run: () => adminClient.from("garmin_oauth_states").delete().eq("user_id", user.id),
      },
      {
        table: "garmin_connections",
        run: () => adminClient.from("garmin_connections").delete().eq("user_id", user.id),
      },
      {
        table: "exercise_preferences",
        run: () => adminClient.from("exercise_preferences").delete().eq("user_id", user.id),
      },
      {
        table: "custom_exercises",
        run: () => adminClient.from("custom_exercises").delete().eq("user_id", user.id),
      },
      {
        table: "strava_connections",
        run: () => adminClient.from("strava_connections").delete().eq("user_id", user.id),
      },
      {
        table: "user_entitlements",
        run: () => adminClient.from("user_entitlements").delete().eq("user_id", user.id),
      },
      {
        table: "user_settings",
        run: () => adminClient.from("user_settings").delete().eq("user_id", user.id),
      },
    ];

    for (const step of purgeSteps) {
      const { error } = await step.run();
      if (error && !isMissingRelationError(error)) {
        throw new Error(`Failed clearing ${step.table}: ${error.message}`);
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
