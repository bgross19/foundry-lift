import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-api-key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const SYNC_PASS_GRACE_MS = 7 * 86400 * 1000;
const TRIAL_WINDOW_MS = 7 * 86400 * 1000;
const MAX_ACTIVE_KEYS = 10;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function generateApiKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `fnd_live_${hex}`;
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

const VOLUME_EQUIVALENCY_TIERS = [
  { singular: "bowling ball", plural: "bowling balls", weightLbs: 16, signOff: "solid start!" },
  { singular: "golden retriever", plural: "golden retrievers", weightLbs: 65, signOff: "not bad at all!" },
  { singular: "grizzly bear", plural: "grizzly bears", weightLbs: 600, signOff: "seriously strong!" },
  { singular: "Volkswagen", plural: "Volkswagens", weightLbs: 3000, signOff: "crushing it!" },
  { singular: "African elephant", plural: "African elephants", weightLbs: 12000, signOff: "impressive work!" },
  { singular: "school bus", plural: "school buses", weightLbs: 25000, signOff: "absolute powerhouse!" },
  { singular: "blue whale", plural: "blue whales", weightLbs: 300000, signOff: "unreal strength!" },
  { singular: "Statue of Liberty", plural: "Statues of Liberty", weightLbs: 450000, signOff: "legendary!" },
];

function computeVolumeEquivalencyHeadline(totalVolume: number, units: string): string | null {
  const safeVol = Math.max(0, Number(totalVolume) || 0);
  const totalLbs = units === "kg" ? safeVol * 2.2046226 : safeVol;
  if (totalLbs <= 0) return null;

  let tierIdx = 7;
  if (totalLbs < 500) tierIdx = 0;
  else if (totalLbs < 3000) tierIdx = 1;
  else if (totalLbs < 15000) tierIdx = 2;
  else if (totalLbs < 150000) tierIdx = 3;
  else if (totalLbs < 600000) tierIdx = 4;
  else if (totalLbs < 2500000) tierIdx = 5;
  else if (totalLbs < 10000000) tierIdx = 6;

  const tier = VOLUME_EQUIVALENCY_TIERS[tierIdx];
  const exactCount = totalLbs / tier.weightLbs;
  const roundedDisplay = exactCount >= 10 ? Math.round(exactCount) : Math.round(exactCount * 10) / 10;
  const countLabel =
    roundedDisplay >= 10
      ? roundedDisplay.toLocaleString()
      : String(roundedDisplay).replace(/\.0$/, "");
  const noun = roundedDisplay === 1 ? tier.singular : tier.plural;
  return `So far, you've lifted about ${countLabel} ${noun} — ${tier.signOff}`;
}

async function getTrainingProfile(
  admin: ReturnType<typeof createClient>,
  userId: string
) {
  const [settingsRes, workoutsRes] = await Promise.all([
    admin
      .from("user_settings")
      .select("units, active_split, active_gym_profile, preferences_json")
      .eq("user_id", userId)
      .maybeSingle(),
    admin
      .from("workouts")
      .select("total_volume")
      .eq("user_id", userId)
      .not("completed_at", "is", null),
  ]);

  const settings = settingsRes.data;
  const prefJson =
    (settings?.preferences_json as Record<string, unknown> | null) ?? {};
  const units = String(settings?.units ?? "lbs");
  const completedRows = workoutsRes.data ?? [];
  const lifetimeVolume = Math.round(
    completedRows.reduce((sum, r) => sum + (Number(r.total_volume ?? 0) || 0), 0)
  );

  return {
    units,
    activeSplit: String(settings?.active_split ?? "ppl"),
    activeGymProfile: String(settings?.active_gym_profile ?? "school"),
    weeklySessionGoal:
      typeof prefJson.weeklySessionGoal === "number" ? prefJson.weeklySessionGoal : 3,
    totalWorkouts: completedRows.length,
    lifetimeVolume,
    volumeEquivalencyHeadline: computeVolumeEquivalencyHeadline(lifetimeVolume, units),
  };
}

async function listWorkouts(
  admin: ReturnType<typeof createClient>,
  userId: string,
  params: { limit?: number; sport?: string }
) {
  const limit = Math.max(1, Math.min(50, Math.round(Number(params.limit ?? 20))));
  let query = admin
    .from("workouts")
    .select(
      "id, split_id, day_key, title, gym_profile, started_at, completed_at, duration_sec, total_volume, notes, session_rpe, pain_score"
    )
    .eq("user_id", userId)
    .not("completed_at", "is", null)
    .order("completed_at", { ascending: false })
    .limit(limit);

  if (params.sport === "mobility") {
    query = query.eq("day_key", "mobility");
  } else if (params.sport === "physical_therapy") {
    query = query.eq("day_key", "physical_therapy");
  } else if (params.sport === "strength") {
    query = query.not("day_key", "in", "(mobility,physical_therapy)");
  }

  const { data: workouts, error: wErr } = await query;
  if (wErr) throw new Error(wErr.message);

  const workoutIds = (workouts ?? []).map((w) => String(w.id));
  if (workoutIds.length === 0) return [];

  const [exRes, setRes] = await Promise.all([
    admin
      .from("workout_exercises")
      .select("id, workout_id, exercise_id, order_index, effort_rating")
      .eq("user_id", userId)
      .in("workout_id", workoutIds)
      .order("order_index", { ascending: true }),
    admin
      .from("workout_sets")
      .select(
        "id, workout_exercise_id, workout_id, set_index, is_warmup, weight, reps, completed, is_pr, completed_at"
      )
      .eq("user_id", userId)
      .in("workout_id", workoutIds)
      .order("set_index", { ascending: true }),
  ]);

  const setsByEx = new Map<string, Array<Record<string, unknown>>>();
  for (const s of setRes.data ?? []) {
    const key = String(s.workout_exercise_id);
    const list = setsByEx.get(key) ?? [];
    list.push({
      setIndex: Number(s.set_index ?? 0),
      isWarmup: Boolean(s.is_warmup),
      weight: Number(s.weight ?? 0),
      reps: Number(s.reps ?? 0),
      completed: Boolean(s.completed),
      isPr: Boolean(s.is_pr),
      completedAt: s.completed_at ?? null,
    });
    setsByEx.set(key, list);
  }

  const exByWorkout = new Map<string, Array<Record<string, unknown>>>();
  for (const ex of exRes.data ?? []) {
    const wid = String(ex.workout_id);
    const list = exByWorkout.get(wid) ?? [];
    list.push({
      exerciseId: String(ex.exercise_id),
      orderIndex: Number(ex.order_index ?? 0),
      effortRating: ex.effort_rating ?? null,
      sets: setsByEx.get(String(ex.id)) ?? [],
    });
    exByWorkout.set(wid, list);
  }

  return (workouts ?? []).map((w) => ({
    id: String(w.id),
    splitId: String(w.split_id),
    dayKey: String(w.day_key),
    title: String(w.title),
    gymProfile: String(w.gym_profile),
    startedAt: w.started_at,
    completedAt: w.completed_at,
    durationSec: Number(w.duration_sec ?? 0),
    totalVolume: Number(w.total_volume ?? 0),
    sessionRpe: w.session_rpe ?? null,
    painScore: w.pain_score ?? null,
    notes: String(w.notes ?? ""),
    exercises: exByWorkout.get(String(w.id)) ?? [],
  }));
}

async function getPersonalRecords(
  admin: ReturnType<typeof createClient>,
  userId: string
) {
  const [exRes, setRes, workoutsRes] = await Promise.all([
    admin.from("workout_exercises").select("id, workout_id, exercise_id").eq("user_id", userId),
    admin
      .from("workout_sets")
      .select("workout_exercise_id, weight, reps, completed_at")
      .eq("user_id", userId)
      .eq("completed", true)
      .eq("is_warmup", false),
    admin.from("workouts").select("id, completed_at").eq("user_id", userId),
  ]);

  const workoutDate = new Map<string, string>();
  for (const w of workoutsRes.data ?? []) {
    if (w.completed_at) workoutDate.set(String(w.id), String(w.completed_at));
  }

  const exLookup = new Map<string, { exerciseId: string; workoutId: string }>();
  for (const ex of exRes.data ?? []) {
    exLookup.set(String(ex.id), {
      exerciseId: String(ex.exercise_id),
      workoutId: String(ex.workout_id),
    });
  }

  const prMap = new Map<
    string,
    {
      exerciseId: string;
      bestWeight: number;
      reps: number;
      estimated1Rm: number;
      achievedAt: string | null;
    }
  >();

  for (const s of setRes.data ?? []) {
    const info = exLookup.get(String(s.workout_exercise_id));
    if (!info) continue;
    const weight = Number(s.weight ?? 0);
    const reps = Number(s.reps ?? 0);
    if (reps <= 0) continue;
    const estimated1Rm = Math.round(weight * (1 + reps / 30) * 10) / 10;
    const achievedAt = s.completed_at
      ? String(s.completed_at)
      : workoutDate.get(info.workoutId) ?? null;

    const existing = prMap.get(info.exerciseId);
    if (
      !existing ||
      estimated1Rm > existing.estimated1Rm ||
      (estimated1Rm === existing.estimated1Rm && weight > existing.bestWeight)
    ) {
      prMap.set(info.exerciseId, {
        exerciseId: info.exerciseId,
        bestWeight: weight,
        reps,
        estimated1Rm,
        achievedAt,
      });
    }
  }

  return Array.from(prMap.values()).sort((a, b) => b.estimated1Rm - a.estimated1Rm);
}

async function listScheduledWorkouts(
  admin: ReturnType<typeof createClient>,
  userId: string,
  params: { from?: string; to?: string }
) {
  const now = new Date();
  const defaultFrom = now.toISOString().slice(0, 10);
  const defaultTo = new Date(now.getTime() + 30 * 86400 * 1000).toISOString().slice(0, 10);
  const from =
    params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from) ? params.from : defaultFrom;
  const to = params.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to) ? params.to : defaultTo;

  const { data, error } = await admin
    .from("planned_workouts")
    .select(
      "id, scheduled_date, sport, title, notes, status, estimated_distance_meters, estimated_duration_sec, reminder_enabled, reminder_time, updated_at"
    )
    .eq("user_id", userId)
    .gte("scheduled_date", from)
    .lte("scheduled_date", to)
    .order("scheduled_date", { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: String(row.id),
    scheduledDate: String(row.scheduled_date),
    sport: String(row.sport),
    title: String(row.title),
    notes: String(row.notes ?? ""),
    status: String(row.status),
    estimatedDistanceMeters: row.estimated_distance_meters ?? null,
    estimatedDurationSec: row.estimated_duration_sec ?? null,
    reminderEnabled: Boolean(row.reminder_enabled),
    reminderTime: row.reminder_time ?? null,
    updatedAt: row.updated_at,
  }));
}

async function scheduleWorkout(
  admin: ReturnType<typeof createClient>,
  userId: string,
  scope: string,
  input: Record<string, unknown>
) {
  if (scope !== "read_write") {
    const err = new Error("This API key is read-only. Create a Read & Write key to schedule workouts.");
    (err as Error & { status?: number }).status = 403;
    throw err;
  }

  const scheduledDate = String(input.scheduledDate ?? "").trim();
  const title = String(input.title ?? "").trim();
  const sport = String(input.sport ?? "strength").trim();
  const notes = String(input.notes ?? "").trim();
  const reminderEnabled = Boolean(input.reminderEnabled ?? false);
  const reminderTime =
    typeof input.reminderTime === "string" &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(input.reminderTime.trim())
      ? input.reminderTime.trim()
      : null;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) {
    const err = new Error("scheduledDate must be YYYY-MM-DD.");
    (err as Error & { status?: number }).status = 400;
    throw err;
  }
  if (!title || title.length > 120) {
    const err = new Error("title is required (max 120 characters).");
    (err as Error & { status?: number }).status = 400;
    throw err;
  }
  if (!["strength", "run", "bike", "mobility", "physical_therapy"].includes(sport)) {
    const err = new Error("sport must be one of strength, run, bike, mobility, physical_therapy.");
    (err as Error & { status?: number }).status = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  const id = crypto.randomUUID();
  const { data, error } = await admin
    .from("planned_workouts")
    .insert({
      id,
      user_id: userId,
      scheduled_date: scheduledDate,
      sport,
      title,
      notes,
      status: "planned",
      reminder_enabled: reminderEnabled,
      reminder_time: reminderEnabled ? reminderTime ?? "07:00" : null,
      reminder_timezone: reminderEnabled ? "America/Indiana/Indianapolis" : null,
      updated_at: nowIso,
    })
    .select(
      "id, scheduled_date, sport, title, notes, status, reminder_enabled, reminder_time, updated_at"
    )
    .single();

  if (error) throw new Error(error.message);
  return {
    id: String(data.id),
    scheduledDate: String(data.scheduled_date),
    sport: String(data.sport),
    title: String(data.title),
    notes: String(data.notes ?? ""),
    status: String(data.status),
    reminderEnabled: Boolean(data.reminder_enabled),
    reminderTime: data.reminder_time ?? null,
    updatedAt: data.updated_at,
  };
}

function getMcpTools(scope: string) {
  const tools = [
    {
      name: "get_training_profile",
      description:
        "Fetch the athlete's Foundry training profile, units, active split, weekly goal, total logged workouts, and cumulative volume equivalency milestone.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "list_workouts",
      description:
        "List recent completed Foundry workouts including exercises, weights, reps, PR flags, RPE, and notes.",
      inputSchema: {
        type: "object",
        properties: {
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 50,
            description: "Number of recent workouts to return (default 20, max 50).",
          },
          sport: {
            type: "string",
            enum: ["strength", "mobility", "physical_therapy"],
            description: "Optional filter by training type.",
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: "get_personal_records",
      description:
        "Return each exercise's best logged weight, reps, and Epley estimated 1RM sorted from highest estimated 1RM.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "list_scheduled_workouts",
      description:
        "List upcoming planned workouts, runs, mobility, or PT sessions within a YYYY-MM-DD date window (defaults to today through +30 days).",
      inputSchema: {
        type: "object",
        properties: {
          from: { type: "string", description: "Start date YYYY-MM-DD" },
          to: { type: "string", description: "End date YYYY-MM-DD" },
        },
        additionalProperties: false,
      },
    },
  ];

  if (scope === "read_write") {
    tools.push({
      name: "schedule_workout",
      description:
        "Schedule a new workout, run, mobility flow, or physical therapy session on a specific date in Foundry.",
      inputSchema: {
        type: "object",
        properties: {
          scheduledDate: { type: "string", description: "Date in YYYY-MM-DD format" },
          title: { type: "string", description: "Workout title" },
          sport: {
            type: "string",
            enum: ["strength", "run", "bike", "mobility", "physical_therapy"],
          },
          notes: { type: "string", description: "Optional notes" },
          reminderEnabled: { type: "boolean", description: "Enable reminder notification" },
          reminderTime: { type: "string", description: "Optional HH:MM 24h local time" },
        },
        required: ["scheduledDate", "title", "sport"],
        additionalProperties: false,
      } as Record<string, unknown>,
    });
  }

  return tools;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey =
    req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";

  try {
    const url = new URL(req.url);
    const authHeader = req.headers.get("Authorization") ?? "";
    const bearerToken = authHeader.startsWith("Bearer ")
      ? authHeader.replace("Bearer ", "").trim()
      : "";
    const headerApiKey = (req.headers.get("x-api-key") ?? "").trim();

    const apiKeyCandidate = bearerToken.startsWith("fnd_")
      ? bearerToken
      : headerApiKey.startsWith("fnd_")
      ? headerApiKey
      : "";

    // Route A: User JWT Key Management (list_keys, create_key, revoke_key)
    if (
      !apiKeyCandidate &&
      req.method === "POST" &&
      !url.searchParams.has("mcp") &&
      !url.searchParams.has("route")
    ) {
      if (!bearerToken) {
        return jsonResponse({ error: "Missing Authorization header" }, 401);
      }

      const supabase = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const {
        data: { user },
        error: authErr,
      } = await supabase.auth.getUser(bearerToken);
      if (authErr || !user) {
        return jsonResponse({ error: "Unauthorized" }, 401);
      }

      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const body = await req.json().catch(() => ({}));
      const action = String(body?.action ?? "");

      if (action === "list_keys") {
        const { data: keys, error: listErr } = await admin
          .from("user_api_keys")
          .select("id, name, key_prefix, scope, last_used_at, revoked_at, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });
        if (listErr) return jsonResponse({ error: listErr.message }, 400);
        return jsonResponse({ keys: keys ?? [] });
      }

      if (action === "create_key") {
        if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
          return jsonResponse(
            {
              error: "Cloud & Watch Sync Pass required to create API / MCP keys.",
              requiresSyncPass: true,
            },
            402
          );
        }

        const name = String(body?.name ?? "").trim();
        const scope = body?.scope === "read_write" ? "read_write" : "read";
        if (name.length < 1 || name.length > 60) {
          return jsonResponse({ error: "Key name must be between 1 and 60 characters." }, 400);
        }

        const { count } = await admin
          .from("user_api_keys")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .is("revoked_at", null);

        if ((count ?? 0) >= MAX_ACTIVE_KEYS) {
          return jsonResponse(
            { error: `Maximum of ${MAX_ACTIVE_KEYS} active API keys reached. Revoke an old key first.` },
            400
          );
        }

        const plaintextKey = generateApiKey();
        const keyHash = await sha256Hex(plaintextKey);
        const keyPrefix = plaintextKey.slice(0, 13);

        const { data: record, error: insErr } = await admin
          .from("user_api_keys")
          .insert({
            user_id: user.id,
            name,
            key_prefix: keyPrefix,
            key_hash: keyHash,
            scope,
          })
          .select("id, name, key_prefix, scope, last_used_at, revoked_at, created_at")
          .single();

        if (insErr) return jsonResponse({ error: insErr.message }, 400);
        return jsonResponse({ key: plaintextKey, record });
      }

      if (action === "revoke_key") {
        const keyId = String(body?.keyId ?? "").trim();
        if (!keyId) return jsonResponse({ error: "keyId is required" }, 400);

        const { error: revErr } = await admin
          .from("user_api_keys")
          .update({ revoked_at: new Date().toISOString() })
          .eq("id", keyId)
          .eq("user_id", user.id);
        if (revErr) return jsonResponse({ error: revErr.message }, 400);
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
    }

    // Route B: External API Key Auth (REST API + Remote MCP Server)
    if (!apiKeyCandidate) {
      return jsonResponse(
        { error: "Missing Foundry API key (Authorization: Bearer fnd_... or x-api-key)." },
        401
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const hashedKey = await sha256Hex(apiKeyCandidate);
    const { data: keyRow, error: keyErr } = await admin
      .from("user_api_keys")
      .select("id, user_id, scope, revoked_at")
      .eq("key_hash", hashedKey)
      .is("revoked_at", null)
      .maybeSingle();

    if (keyErr || !keyRow) {
      return jsonResponse({ error: "Invalid or revoked Foundry API key." }, 401);
    }

    const userId = String(keyRow.user_id);
    const keyScope = String(keyRow.scope ?? "read");

    if (!(await hasActiveSyncPassOrEarlyAccess(admin, userId))) {
      return jsonResponse(
        {
          error: "Cloud & Watch Sync Pass required for Personal REST API & MCP access.",
          requiresSyncPass: true,
        },
        402
      );
    }

    await admin
      .from("user_api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", keyRow.id);

    // Determine route or MCP invocation
    const isMcp =
      url.searchParams.get("mcp") === "1" ||
      url.pathname.endsWith("/mcp") ||
      url.pathname.endsWith("/mcp/");

    if (isMcp) {
      if (req.method !== "POST") {
        return jsonResponse({ error: "MCP endpoint accepts POST JSON-RPC 2.0" }, 405);
      }

      const rpc = await req.json().catch(() => null);
      if (!rpc || typeof rpc !== "object") {
        return jsonResponse(
          { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
          400
        );
      }

      const id = (rpc as Record<string, unknown>).id ?? null;
      const method = String((rpc as Record<string, unknown>).method ?? "");
      const params = ((rpc as Record<string, unknown>).params as Record<string, unknown> | undefined) ?? {};

      if (method === "notifications/initialized") {
        return new Response(null, { status: 202, headers: corsHeaders });
      }

      if (method === "ping") {
        return jsonResponse({ jsonrpc: "2.0", id, result: {} });
      }

      if (method === "initialize") {
        return jsonResponse({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2025-03-26",
            capabilities: { tools: {} },
            serverInfo: { name: "foundry-lift-mcp", version: "1.0.0" },
          },
        });
      }

      if (method === "tools/list") {
        return jsonResponse({
          jsonrpc: "2.0",
          id,
          result: { tools: getMcpTools(keyScope) },
        });
      }

      if (method === "tools/call") {
        const toolName = String(params.name ?? "");
        const args = (params.arguments as Record<string, unknown> | undefined) ?? {};
        try {
          let data: unknown;
          if (toolName === "get_training_profile") {
            data = await getTrainingProfile(admin, userId);
          } else if (toolName === "list_workouts") {
            data = await listWorkouts(admin, userId, {
              limit: args.limit !== undefined ? Number(args.limit) : undefined,
              sport: typeof args.sport === "string" ? args.sport : undefined,
            });
          } else if (toolName === "get_personal_records") {
            data = await getPersonalRecords(admin, userId);
          } else if (toolName === "list_scheduled_workouts") {
            data = await listScheduledWorkouts(admin, userId, {
              from: typeof args.from === "string" ? args.from : undefined,
              to: typeof args.to === "string" ? args.to : undefined,
            });
          } else if (toolName === "schedule_workout") {
            data = await scheduleWorkout(admin, userId, keyScope, args);
          } else {
            return jsonResponse({
              jsonrpc: "2.0",
              id,
              error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
            });
          }

          return jsonResponse({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            },
          });
        } catch (toolErr) {
          return jsonResponse({
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              content: [
                {
                  type: "text",
                  text: toolErr instanceof Error ? toolErr.message : "Tool execution failed",
                },
              ],
            },
          });
        }
      }

      return jsonResponse({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unsupported MCP method: ${method}` },
      });
    }

    // REST API dispatch
    const routeParam = url.searchParams.get("route");
    let route = routeParam ? routeParam.replace(/^\/+/, "") : "";
    if (!route) {
      const idx = url.pathname.indexOf("/foundry-api/");
      if (idx >= 0) {
        route = url.pathname.slice(idx + "/foundry-api/".length).replace(/^\/+/, "");
      } else {
        const apiIdx = url.pathname.indexOf("/api/v1/");
        if (apiIdx >= 0) {
          route = url.pathname.slice(apiIdx + "/api/v1/".length).replace(/^\/+/, "");
        }
      }
    }
    route = route.replace(/^api\/v1\//, "").replace(/\/+$/, "");

    if (req.method === "GET" && route === "profile") {
      return jsonResponse(await getTrainingProfile(admin, userId));
    }

    if (req.method === "GET" && route === "workouts") {
      const limit = url.searchParams.get("limit");
      const sport = url.searchParams.get("sport") ?? undefined;
      return jsonResponse({
        workouts: await listWorkouts(admin, userId, {
          limit: limit ? Number(limit) : undefined,
          sport,
        }),
      });
    }

    if (req.method === "GET" && route === "prs") {
      return jsonResponse({ prs: await getPersonalRecords(admin, userId) });
    }

    if (req.method === "GET" && route === "schedule") {
      return jsonResponse({
        scheduledWorkouts: await listScheduledWorkouts(admin, userId, {
          from: url.searchParams.get("from") ?? undefined,
          to: url.searchParams.get("to") ?? undefined,
        }),
      });
    }

    if (req.method === "POST" && route === "schedule") {
      const input = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const created = await scheduleWorkout(admin, userId, keyScope, input);
      return jsonResponse({ scheduledWorkout: created }, 201);
    }

    return jsonResponse({ error: `Not found: ${req.method} /${route}` }, 404);
  } catch (err) {
    const status =
      typeof (err as { status?: number })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Foundry API error" },
      status
    );
  }
});
