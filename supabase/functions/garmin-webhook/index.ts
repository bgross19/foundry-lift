import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Decoder, Profile, Stream } from "npm:@garmin/fitsdk@^21.223.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-garmin-webhook-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const KG_TO_LBS = 1 / 0.45359237;
const DEFAULT_TIMEZONE = "America/Indiana/Indianapolis";

interface GarminConnectionRow {
  user_id: string;
  garmin_user_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  timezone?: string | null;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = error.message ?? "";
  return msg.includes("does not exist") || msg.includes("Could not find the");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const MAX_WEBHOOK_BODY_BYTES = 2_000_000;
const MAX_BATCH_ITEMS = 50;
const MAX_FIT_BYTES = 5 * 1024 * 1024;

function isAllowedGarminCallbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "apis.garmin.com" || host.endsWith(".garmin.com");
  } catch {
    return false;
  }
}

function fnv1a32Salt(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function deterministicUuid(seed: string): string {
  const h1 = fnv1a32Salt(`a:${seed}`, 0x811c9dc5);
  const h2 = fnv1a32Salt(`b:${seed}`, 0x9e3779b9);
  const h3 = fnv1a32Salt(`c:${seed}`, 0x7f4a7c15);
  const h4 = fnv1a32Salt(`d:${seed}`, 0x517cc1b7);

  const b1 = h1.toString(16).padStart(8, "0");
  const b2 = ((h2 >>> 16) & 0xffff).toString(16).padStart(4, "0");
  const b3 = (((h2 & 0x0fff) | 0x4000) >>> 0).toString(16).padStart(4, "0");
  const b4 = ((((h3 >>> 16) & 0x3fff) | 0x8000) >>> 0).toString(16).padStart(4, "0");
  const b5 = (h3 & 0xffff).toString(16).padStart(4, "0") + h4.toString(16).padStart(8, "0");

  return `${b1}-${b2}-${b3}-${b4}-${b5}`;
}

function toGarminSyntheticActivityId(garminActivityId: string): number {
  const trimmed = String(garminActivityId ?? "").trim();
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER) {
      return -n;
    }
  }
  const hashed = fnv1a32Salt(trimmed || "garmin", 0x811c9dc5) & 0x7fffffff;
  return -(hashed || 1);
}

function classifyGarminActivitySport(
  activityType: string
): "run" | "bike" | "strength" | "other" {
  const upper = String(activityType ?? "").toUpperCase();
  if (
    upper.includes("RUN") ||
    upper.includes("TREADMILL") ||
    upper.includes("TRAIL_RUN") ||
    upper.includes("TRACK")
  ) {
    return "run";
  }
  if (
    upper.includes("CYCL") ||
    upper.includes("BIK") ||
    upper.includes("GRAVEL") ||
    upper.includes("MTB") ||
    upper.includes("INDOOR_CYCLING") ||
    upper.includes("VIRTUAL_RIDE")
  ) {
    return "bike";
  }
  if (
    upper.includes("STRENGTH") ||
    upper.includes("WEIGHT") ||
    upper.includes("RESISTANCE") ||
    upper.includes("CROSSFIT")
  ) {
    return "strength";
  }
  return "other";
}

function getLocalIsoDateFromEpochSec(epochSec: number, timeZone: string): string {
  const dt = new Date(
    Number.isFinite(epochSec) && epochSec > 0 ? epochSec * 1000 : Date.now()
  );
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dt);
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dt);
  }
}

async function ensureFreshGarminToken(
  admin: ReturnType<typeof createClient>,
  conn: GarminConnectionRow,
  clientId: string,
  clientSecret: string,
  tokenUrl: string
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (conn.expires_at > nowSec + 120) {
    return conn.access_token;
  }
  if (!clientId || !clientSecret || !conn.refresh_token) {
    throw new Error("Garmin credentials missing for token refresh");
  }

  const form = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: conn.refresh_token,
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Garmin token refresh failed (${res.status}): ${text}`);
  }

  const refreshed = await res.json();
  const nextExpiresAt = nowSec + Math.max(60, Number(refreshed?.expires_in ?? 3600));
  const nextAccessToken = String(refreshed?.access_token ?? "");
  const nextRefreshToken = String(refreshed?.refresh_token ?? conn.refresh_token);

  await admin
    .from("garmin_connections")
    .update({
      access_token: nextAccessToken,
      refresh_token: nextRefreshToken,
      expires_at: nextExpiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", conn.user_id);

  conn.access_token = nextAccessToken;
  conn.refresh_token = nextRefreshToken;
  conn.expires_at = nextExpiresAt;
  return nextAccessToken;
}

// Mirror of src/engine/stravaFitMapping.ts category IDs & canonical reverse lookups
const FIT_CAT: Record<string, number> = {
  benchPress: 0,
  calfRaise: 1,
  cardio: 2,
  carry: 3,
  chop: 4,
  core: 5,
  crunch: 6,
  curl: 7,
  deadlift: 8,
  flye: 9,
  hipRaise: 10,
  hipStability: 11,
  hipSwing: 12,
  hyperextension: 13,
  lateralRaise: 14,
  legCurl: 15,
  legRaise: 16,
  lunge: 17,
  olympicLift: 18,
  plank: 19,
  plyo: 20,
  pullUp: 21,
  pushUp: 22,
  row: 23,
  shoulderPress: 24,
  shoulderStability: 25,
  shrug: 26,
  sitUp: 27,
  squat: 28,
  totalBody: 29,
  tricepsExtension: 30,
  warmUp: 31,
};

const FIT_CAT_ID_TO_KEY: Record<number, string> = {};
for (const [k, v] of Object.entries(FIT_CAT)) FIT_CAT_ID_TO_KEY[v] = k;

const FOUNDRY_FIT_PAIRS: Record<string, [number, number, boolean?]> = {
  bb_back_squat: [28, 6],
  bb_front_squat: [28, 8],
  goblet_squat: [28, 37],
  db_bulgarian_split_squat: [17, 18],
  db_walking_lunge: [17, 77],
  db_reverse_lunge: [17, 21],
  db_step_up: [28, 32],
  bb_rdl: [8, 1],
  db_rdl: [8, 4],
  single_leg_db_rdl: [8, 14],
  bb_conventional_dl: [8, 0],
  trap_bar_deadlift: [8, 17],
  trap_bar_farmers_carry: [3, 1],
  bb_hip_thrust: [10, 1],
  kb_swing: [10, 23],
  nordic_curl: [15, 0],
  db_hamstring_curl: [15, 1],
  band_glute_bridge: [10, 11],
  standing_bb_calf_raise: [1, 17],
  single_leg_db_calf_raise: [1, 16],
  seated_db_calf_raise: [1, 7],
  leg_press: [28, 0],
  hack_squat: [28, 9],
  leg_extension: [28, 0],
  seated_leg_curl: [15, 1],
  lying_leg_curl: [15, 1],
  seated_calf_machine: [1, 7],
  hip_abduction_machine: [11, 29],
  sissy_bw_squat: [28, 61],
  bb_bench_press: [0, 1],
  bb_incline_bench: [0, 8],
  db_bench_press: [0, 6],
  db_incline_press: [0, 9],
  weighted_dip: [30, 1],
  weighted_pushup: [22, 40],
  bb_ohp: [24, 14],
  db_seated_ohp: [24, 17],
  db_arnold_press: [24, 1],
  landmine_press: [24, 4],
  db_lateral_raise: [14, 11],
  db_rear_delt_fly: [14, 3],
  db_incline_fly: [9, 3],
  machine_chest_press: [0, 22],
  machine_shoulder_press: [24, 20],
  cable_chest_fly: [9, 0],
  pec_deck: [9, 0],
  cable_lateral_raise: [14, 14],
  bb_close_grip_bench: [0, 4],
  ez_skullcrusher: [30, 13],
  db_overhead_tricep_ext: [30, 15],
  band_tricep_pushdown: [30, 19],
  cable_tricep_pushdown: [30, 19],
  cable_overhead_tricep: [30, 5],
  pull_up: [21, 26],
  chin_up: [21, 3],
  bb_bent_row: [23, 16],
  bb_pendlay_row: [23, 16],
  db_single_arm_row: [23, 13],
  db_chest_supported_row: [23, 19],
  landmine_tbar_row: [23, 28],
  inverted_row: [23, 10],
  band_face_pull: [23, 5],
  band_pull_apart: [9, 6],
  lat_pulldown: [21, 13],
  seated_cable_row: [23, 18],
  machine_row: [23, 18],
  cable_face_pull: [23, 5],
  bb_curl: [7, 3],
  db_incline_curl: [7, 22],
  db_hammer_curl: [7, 16],
  db_alternating_curl: [7, 36],
  cable_curl: [7, 8],
  preacher_curl_machine: [7, 19],
  hanging_leg_raise: [16, 1],
  ab_wheel_rollout: [5, 18],
  band_pallof_press: [5, 6],
  cable_pallof_press: [5, 6],
  suitcase_carry: [3, 1],
  weighted_plank: [19, 117, true],
  dead_bug: [11, 2],
  neck_flexion_plate: [31, 1],
  bw_tempo_squat: [28, 61],
  bw_reverse_lunge: [17, 32],
  bw_split_squat: [28, 64],
  single_leg_glute_bridge: [10, 30],
  bw_single_leg_rdl: [8, 14],
  bw_single_leg_calf_raise: [1, 18],
  pike_pushup: [22, 49],
  decline_pushup: [22, 13],
  archer_pushup: [22, 69],
  diamond_pushup: [22, 15],
  bw_tricep_floor_ext: [30, 38],
  prone_superman_pulldown: [21, 13],
  towel_door_row: [23, 29],
  reverse_snow_angels: [25, 8],
  prone_y_t_w_raises: [14, 3],
  isometric_towel_curl: [7, 36],
  hollow_body_hold: [19, 14, true],
  side_plank: [19, 66, true],
  mob_worlds_greatest: [31, 8, true],
};

const CANONICAL_ORDER = [
  "leg_press",
  "seated_cable_row",
  "bb_bent_row",
  "seated_leg_curl",
  "cable_tricep_pushdown",
  "lat_pulldown",
  "cable_chest_fly",
  "cable_pallof_press",
  "trap_bar_farmers_carry",
  "bb_bench_press",
  "bb_back_squat",
  "bb_conventional_dl",
  "bb_ohp",
  "pull_up",
  "bb_curl",
  "db_reverse_lunge",
  "standing_bb_calf_raise",
  "seated_db_calf_raise",
  "single_leg_db_rdl",
  "db_alternating_curl",
  "weighted_plank",
  "ab_wheel_rollout",
  "hip_abduction_machine",
  "cable_face_pull",
  "db_rear_delt_fly",
  "mob_worlds_greatest",
  "neck_flexion_plate",
];

const CANONICAL_PAIR_MAP = new Map<string, string>();
for (const exId of CANONICAL_ORDER) {
  const pair = FOUNDRY_FIT_PAIRS[exId];
  if (pair && !CANONICAL_PAIR_MAP.has(`${pair[0]}:${pair[1]}`)) {
    CANONICAL_PAIR_MAP.set(`${pair[0]}:${pair[1]}`, exId);
  }
}
for (const [exId, pair] of Object.entries(FOUNDRY_FIT_PAIRS)) {
  const key = `${pair[0]}:${pair[1]}`;
  if (!CANONICAL_PAIR_MAP.has(key)) CANONICAL_PAIR_MAP.set(key, exId);
}

const CAT_FALLBACK: Record<number, string> = {
  0: "bb_bench_press",
  1: "standing_bb_calf_raise",
  3: "trap_bar_farmers_carry",
  5: "ab_wheel_rollout",
  6: "ab_wheel_rollout",
  7: "bb_curl",
  8: "bb_conventional_dl",
  9: "db_incline_fly",
  10: "bb_hip_thrust",
  11: "hip_abduction_machine",
  12: "kb_swing",
  13: "bb_rdl",
  14: "db_lateral_raise",
  15: "seated_leg_curl",
  16: "hanging_leg_raise",
  17: "db_reverse_lunge",
  18: "bb_conventional_dl",
  19: "weighted_plank",
  21: "pull_up",
  22: "weighted_pushup",
  23: "bb_bent_row",
  24: "bb_ohp",
  26: "trap_bar_farmers_carry",
  27: "ab_wheel_rollout",
  28: "bb_back_squat",
  29: "bb_back_squat",
  30: "cable_tricep_pushdown",
  31: "mob_worlds_greatest",
};

function normalizeCatId(raw: unknown): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val == null) return null;
  if (typeof val === "number" && Number.isFinite(val)) {
    const id = Math.round(val);
    return id >= 0 && id !== 65534 ? id : null;
  }
  if (typeof val === "string") {
    const t = val.trim();
    if (!t) return null;
    if (/^\d+$/.test(t)) {
      const id = Number(t);
      return id >= 0 && id !== 65534 ? id : null;
    }
    if (t in FIT_CAT) return FIT_CAT[t];
    const camel = t.toLowerCase().replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
    if (camel in FIT_CAT) return FIT_CAT[camel];
    const lower = t.toLowerCase();
    for (const [k, v] of Object.entries(FIT_CAT)) {
      if (k.toLowerCase() === lower) return v;
    }
  }
  return null;
}

function normalizeSubtypeId(catId: number, raw: unknown): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val == null) return null;
  if (typeof val === "number" && Number.isFinite(val)) {
    const id = Math.round(val);
    return id >= 0 && id < 65534 ? id : null;
  }
  if (typeof val === "string") {
    const t = val.trim();
    if (!t) return null;
    if (/^\d+$/.test(t)) {
      const id = Number(t);
      return id >= 0 && id < 65534 ? id : null;
    }
    const catKey = FIT_CAT_ID_TO_KEY[catId];
    if (!catKey) return null;
    const table = (Profile.types as Record<string, Record<string, string> | undefined>)[
      `${catKey}ExerciseName`
    ];
    if (!table) return null;
    const target = t.toLowerCase().replace(/[_\s-]/g, "");
    for (const [k, v] of Object.entries(table)) {
      if (/^\d+$/.test(k) && String(v).toLowerCase().replace(/[_\s-]/g, "") === target) {
        return Number(k);
      }
    }
  }
  return null;
}

function resolveExerciseId(
  cat: unknown,
  subtype: unknown,
  prescribedIds: string[]
): string {
  const catId = normalizeCatId(cat);
  const subId = catId != null ? normalizeSubtypeId(catId, subtype) : null;

  if (catId != null && prescribedIds.length > 0) {
    if (subId != null) {
      for (const id of prescribedIds) {
        const pair = FOUNDRY_FIT_PAIRS[id];
        if (pair && pair[0] === catId && pair[1] === subId) return id;
      }
    }
    for (const id of prescribedIds) {
      const pair = FOUNDRY_FIT_PAIRS[id];
      if (pair && pair[0] === catId) return id;
    }
  }
  if (catId != null && subId != null) {
    const exact = CANONICAL_PAIR_MAP.get(`${catId}:${subId}`);
    if (exact) return exact;
  }
  if (catId != null && CAT_FALLBACK[catId]) {
    return CAT_FALLBACK[catId];
  }
  return "bb_back_squat";
}

function toIso(raw: unknown, fallbackSec: number): string {
  if (raw instanceof Date && Number.isFinite(raw.getTime())) return raw.toISOString();
  if (typeof raw === "string") {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return new Date(raw * 1000).toISOString();
  }
  return new Date(fallbackSec * 1000).toISOString();
}

function stripFoundryTitlePrefix(rawTitle: string): string {
  return String(rawTitle ?? "")
    .replace(/^\s*foundry\s*[:·\-—]\s*/i, "")
    .trim();
}

function formatFoundryBrandedWorkoutName(
  rawTitle: string,
  fallback = "Strength Workout",
  maxLen = 120
): string {
  const trimmed = String(rawTitle ?? "").trim();
  if (/^\s*foundry\b/i.test(trimmed)) return trimmed.slice(0, maxLen);
  const clean = stripFoundryTitlePrefix(trimmed) || fallback;
  return `Foundry: ${clean}`.slice(0, maxLen);
}

function addDaysToIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

const MUSCLE_LABELS: Record<string, string> = {
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  biceps: "Biceps",
  triceps: "Triceps",
  core: "Core",
  neck: "Neck",
};

const SPLIT_DAYS: Record<string, Array<{ key: string; label: string; shortLabel: string; muscles: string[] }>> = {
  ppl: [
    { key: "legs", label: "Legs", shortLabel: "Legs", muscles: ["quads", "hamstrings", "glutes", "calves", "core"] },
    { key: "push", label: "Push", shortLabel: "Push", muscles: ["chest", "shoulders", "triceps"] },
    { key: "pull", label: "Pull", shortLabel: "Pull", muscles: ["back", "biceps", "shoulders", "core"] },
  ],
  runner: [
    { key: "runner_lower", label: "Lower Stability & Power", shortLabel: "Lower", muscles: ["glutes", "hamstrings", "quads", "calves", "core"] },
    { key: "runner_upper", label: "Upper Posture & Trunk", shortLabel: "Upper & Core", muscles: ["back", "chest", "shoulders", "core", "biceps", "triceps"] },
  ],
  torso_limbs: [
    { key: "tl_legs", label: "Legs", shortLabel: "Legs", muscles: ["quads", "hamstrings", "glutes", "calves"] },
    { key: "tl_torso", label: "Torso (Chest / Back / Shoulders)", shortLabel: "Torso", muscles: ["chest", "back", "shoulders"] },
    { key: "tl_arms_core", label: "Arms, Calves & Core/Neck", shortLabel: "Arms & Core", muscles: ["biceps", "triceps", "calves", "core", "neck"] },
  ],
  upper_lower: [
    { key: "upper", label: "Upper Body", shortLabel: "Upper", muscles: ["chest", "back", "shoulders", "biceps", "triceps"] },
    { key: "lower", label: "Lower Body", shortLabel: "Lower", muscles: ["quads", "hamstrings", "glutes", "calves", "core"] },
  ],
  full_body: [
    { key: "full_a", label: "Full Body A (Squat & Push Focus)", shortLabel: "Full A", muscles: ["quads", "chest", "back", "hamstrings", "shoulders", "core"] },
    { key: "full_b", label: "Full Body B (Hinge & Overhead Focus)", shortLabel: "Full B", muscles: ["hamstrings", "shoulders", "back", "quads", "glutes", "calves", "core"] },
  ],
};

const EXERCISE_MUSCLES: Record<string, { p: string[]; s: string[]; c: number }> = {
  bb_back_squat: { p: ["quads", "glutes"], s: ["hamstrings", "core"], c: 1 },
  bb_front_squat: { p: ["quads"], s: ["glutes", "core"], c: 1 },
  goblet_squat: { p: ["quads", "glutes"], s: ["core"], c: 1 },
  db_bulgarian_split_squat: { p: ["quads", "glutes"], s: ["hamstrings", "core"], c: 1 },
  db_walking_lunge: { p: ["quads", "glutes"], s: ["hamstrings", "calves"], c: 1 },
  db_reverse_lunge: { p: ["quads", "glutes"], s: ["hamstrings"], c: 1 },
  db_step_up: { p: ["glutes", "quads"], s: ["calves", "core"], c: 1 },
  bb_rdl: { p: ["hamstrings", "glutes"], s: ["back", "core"], c: 1 },
  db_rdl: { p: ["hamstrings", "glutes"], s: ["back", "core"], c: 1 },
  single_leg_db_rdl: { p: ["hamstrings", "glutes"], s: ["core", "calves"], c: 1 },
  bb_conventional_dl: { p: ["hamstrings", "glutes", "back"], s: ["quads", "core"], c: 1 },
  trap_bar_deadlift: { p: ["quads", "glutes", "hamstrings"], s: ["back", "core"], c: 1 },
  trap_bar_farmers_carry: { p: ["core", "glutes"], s: ["back", "quads"], c: 0 },
  bb_hip_thrust: { p: ["glutes"], s: ["hamstrings", "core"], c: 1 },
  kb_swing: { p: ["glutes", "hamstrings"], s: ["core", "back"], c: 1 },
  nordic_curl: { p: ["hamstrings"], s: ["glutes", "core"], c: 0 },
  db_hamstring_curl: { p: ["hamstrings"], s: ["calves"], c: 0 },
  band_glute_bridge: { p: ["glutes"], s: ["hamstrings", "core"], c: 0 },
  standing_bb_calf_raise: { p: ["calves"], s: [], c: 0 },
  single_leg_db_calf_raise: { p: ["calves"], s: [], c: 0 },
  seated_db_calf_raise: { p: ["calves"], s: [], c: 0 },
  leg_press: { p: ["quads", "glutes"], s: ["hamstrings"], c: 1 },
  hack_squat: { p: ["quads"], s: ["glutes"], c: 1 },
  leg_extension: { p: ["quads"], s: [], c: 0 },
  seated_leg_curl: { p: ["hamstrings"], s: ["calves"], c: 0 },
  lying_leg_curl: { p: ["hamstrings"], s: ["calves"], c: 0 },
  seated_calf_machine: { p: ["calves"], s: [], c: 0 },
  hip_abduction_machine: { p: ["glutes"], s: [], c: 0 },
  sissy_bw_squat: { p: ["quads"], s: ["glutes"], c: 0 },
  bb_bench_press: { p: ["chest"], s: ["shoulders", "triceps"], c: 1 },
  bb_incline_bench: { p: ["chest", "shoulders"], s: ["triceps"], c: 1 },
  db_bench_press: { p: ["chest"], s: ["shoulders", "triceps"], c: 1 },
  db_incline_press: { p: ["chest", "shoulders"], s: ["triceps"], c: 1 },
  weighted_dip: { p: ["chest", "triceps"], s: ["shoulders"], c: 1 },
  weighted_pushup: { p: ["chest"], s: ["triceps", "shoulders", "core"], c: 1 },
  bb_ohp: { p: ["shoulders"], s: ["triceps", "core"], c: 1 },
  db_seated_ohp: { p: ["shoulders"], s: ["triceps"], c: 1 },
  db_arnold_press: { p: ["shoulders"], s: ["triceps"], c: 1 },
  landmine_press: { p: ["shoulders", "chest"], s: ["triceps", "core"], c: 1 },
  db_lateral_raise: { p: ["shoulders"], s: [], c: 0 },
  db_rear_delt_fly: { p: ["shoulders", "back"], s: [], c: 0 },
  db_incline_fly: { p: ["chest"], s: ["shoulders"], c: 0 },
  machine_chest_press: { p: ["chest"], s: ["triceps", "shoulders"], c: 1 },
  machine_shoulder_press: { p: ["shoulders"], s: ["triceps"], c: 1 },
  cable_chest_fly: { p: ["chest"], s: ["shoulders"], c: 0 },
  pec_deck: { p: ["chest"], s: [], c: 0 },
  cable_lateral_raise: { p: ["shoulders"], s: [], c: 0 },
  bb_close_grip_bench: { p: ["triceps", "chest"], s: ["shoulders"], c: 1 },
  ez_skullcrusher: { p: ["triceps"], s: [], c: 0 },
  db_overhead_tricep_ext: { p: ["triceps"], s: [], c: 0 },
  band_tricep_pushdown: { p: ["triceps"], s: [], c: 0 },
  cable_tricep_pushdown: { p: ["triceps"], s: [], c: 0 },
  cable_overhead_tricep: { p: ["triceps"], s: [], c: 0 },
  pull_up: { p: ["back"], s: ["biceps", "core"], c: 1 },
  chin_up: { p: ["back", "biceps"], s: ["core"], c: 1 },
  bb_bent_row: { p: ["back"], s: ["biceps", "shoulders", "core"], c: 1 },
  bb_pendlay_row: { p: ["back"], s: ["biceps", "shoulders"], c: 1 },
  db_single_arm_row: { p: ["back"], s: ["biceps", "core"], c: 1 },
  db_chest_supported_row: { p: ["back"], s: ["biceps", "shoulders"], c: 1 },
  landmine_tbar_row: { p: ["back"], s: ["biceps", "core"], c: 1 },
  inverted_row: { p: ["back"], s: ["biceps", "core"], c: 1 },
  band_face_pull: { p: ["shoulders", "back"], s: [], c: 0 },
  band_pull_apart: { p: ["shoulders", "back"], s: [], c: 0 },
  lat_pulldown: { p: ["back"], s: ["biceps"], c: 1 },
  seated_cable_row: { p: ["back"], s: ["biceps"], c: 1 },
  machine_row: { p: ["back"], s: ["biceps", "shoulders"], c: 1 },
  cable_face_pull: { p: ["shoulders", "back"], s: [], c: 0 },
  bb_curl: { p: ["biceps"], s: [], c: 0 },
  db_incline_curl: { p: ["biceps"], s: [], c: 0 },
  db_hammer_curl: { p: ["biceps"], s: [], c: 0 },
  db_alternating_curl: { p: ["biceps"], s: [], c: 0 },
  cable_curl: { p: ["biceps"], s: [], c: 0 },
  preacher_curl_machine: { p: ["biceps"], s: [], c: 0 },
  hanging_leg_raise: { p: ["core"], s: [], c: 0 },
  ab_wheel_rollout: { p: ["core"], s: ["shoulders"], c: 0 },
  band_pallof_press: { p: ["core"], s: ["glutes"], c: 0 },
  cable_pallof_press: { p: ["core"], s: ["glutes"], c: 0 },
  suitcase_carry: { p: ["core"], s: ["glutes", "shoulders"], c: 0 },
  weighted_plank: { p: ["core"], s: ["glutes", "shoulders"], c: 0 },
  dead_bug: { p: ["core"], s: [], c: 0 },
  neck_flexion_plate: { p: ["neck"], s: [], c: 0 },
  bw_tempo_squat: { p: ["quads", "glutes"], s: ["core"], c: 1 },
  bw_reverse_lunge: { p: ["quads", "glutes"], s: ["hamstrings"], c: 1 },
  bw_split_squat: { p: ["quads", "glutes"], s: ["hamstrings", "calves"], c: 1 },
  single_leg_glute_bridge: { p: ["glutes", "hamstrings"], s: ["core"], c: 1 },
  bw_single_leg_rdl: { p: ["hamstrings", "glutes"], s: ["core", "calves"], c: 0 },
  bw_single_leg_calf_raise: { p: ["calves"], s: [], c: 0 },
  pike_pushup: { p: ["shoulders", "triceps"], s: ["chest", "core"], c: 1 },
  decline_pushup: { p: ["chest", "shoulders"], s: ["triceps", "core"], c: 1 },
  archer_pushup: { p: ["chest", "triceps"], s: ["shoulders", "core"], c: 1 },
  diamond_pushup: { p: ["triceps", "chest"], s: ["shoulders"], c: 0 },
  bw_tricep_floor_ext: { p: ["triceps"], s: ["core"], c: 0 },
  prone_superman_pulldown: { p: ["back"], s: ["shoulders", "glutes"], c: 1 },
  towel_door_row: { p: ["back", "biceps"], s: ["shoulders"], c: 1 },
  reverse_snow_angels: { p: ["back", "shoulders"], s: [], c: 0 },
  prone_y_t_w_raises: { p: ["shoulders", "back"], s: [], c: 0 },
  isometric_towel_curl: { p: ["biceps"], s: [], c: 0 },
  hollow_body_hold: { p: ["core"], s: ["quads"], c: 0 },
  side_plank: { p: ["core", "glutes"], s: ["shoulders"], c: 0 },
  mob_worlds_greatest: { p: ["hamstrings", "glutes"], s: ["back", "shoulders"], c: 0 },
};

function markLeadingWarmupSets(
  sets: Array<{ weight: number; isWarmup: boolean }>,
  explicitWarmupFlags: boolean[]
): void {
  let hasExplicit = false;
  for (let i = 0; i < sets.length; i++) {
    if (explicitWarmupFlags[i]) {
      sets[i].isWarmup = true;
      hasExplicit = true;
    }
  }
  if (hasExplicit || sets.length < 3) return;
  const maxW = Math.max(...sets.map((s) => s.weight));
  if (!Number.isFinite(maxW) || maxW <= 0) return;
  const peakThresh = maxW * 0.86;
  const warmupCap = maxW * 0.85;
  const firstPeakIdx = sets.findIndex((s) => s.weight >= peakThresh);
  if (firstPeakIdx < 1) return;
  if (sets.slice(firstPeakIdx).filter((s) => s.weight >= peakThresh).length < 2) return;
  for (let i = 0; i < firstPeakIdx; i++) {
    if (sets[i].weight > warmupCap) return;
    if (i > 0 && sets[i].weight < sets[i - 1].weight) return;
  }
  for (let i = 0; i < firstPeakIdx; i++) {
    sets[i].isWarmup = true;
  }
}

function detectInterleavedSupersetGroups(chronologicalIds: string[]): Map<string, string> {
  const runs: string[] = [];
  for (const id of chronologicalIds) {
    if (runs[runs.length - 1] !== id) runs.push(id);
  }
  const letters = ["A", "B", "C", "D"];
  let letterIdx = 0;
  const map = new Map<string, string>();
  for (let i = 0; i < runs.length - 2 && letterIdx < letters.length; i++) {
    const a = runs[i];
    const b = runs[i + 1];
    const c = runs[i + 2];
    if (a === c && b !== a && !map.has(a) && !map.has(b)) {
      const label = letters[letterIdx++];
      map.set(a, label);
      map.set(b, label);
    }
  }
  return map;
}

function inferStrengthClassificationServer(params: {
  exercises: Array<{ exerciseId: string; workingCount: number }>;
  splitId: string;
  preferredDayKey?: string | null;
  preferredTitle?: string | null;
  activityNameHint?: string | null;
}): { dayKey: string; title: string; muscleSummaryNote: string | null } {
  const stimulus = new Map<string, number>();
  const primarySets = new Map<string, number>();
  let totalStimulus = 0;

  for (const ex of params.exercises) {
    const meta = EXERCISE_MUSCLES[ex.exerciseId];
    if (!meta || ex.workingCount <= 0) continue;
    for (const m of meta.p) {
      stimulus.set(m, (stimulus.get(m) ?? 0) + ex.workingCount);
      primarySets.set(m, (primarySets.get(m) ?? 0) + ex.workingCount);
      totalStimulus += ex.workingCount;
    }
    for (const m of meta.s) {
      stimulus.set(m, (stimulus.get(m) ?? 0) + ex.workingCount * 0.35);
      totalStimulus += ex.workingCount * 0.35;
    }
  }

  const affected = Array.from(stimulus.entries())
    .filter(([m, val]) => (primarySets.get(m) ?? 0) > 0 || val >= 0.7)
    .sort((a, b) => b[1] - a[1])
    .map(([m, val]) => ({
      muscle: m,
      label: MUSCLE_LABELS[m] ?? m,
      sets: Math.max(1, Math.round(primarySets.get(m) || val)),
    }));

  const muscleSummaryNote =
    affected.length > 0
      ? `Muscles: ${affected.slice(0, 4).map((a) => `${a.label} (${a.sets} ${a.sets === 1 ? "set" : "sets"})`).join(", ")}`
      : null;

  const days = SPLIT_DAYS[params.splitId] ?? SPLIT_DAYS.ppl;
  const rawRatio = (muscles: string[]) => {
    if (totalStimulus <= 0) return 0;
    let sum = 0;
    for (const m of muscles) sum += stimulus.get(m) ?? 0;
    return sum / totalStimulus;
  };
  const scoreDay = (d: { key: string; muscles: string[] }) => {
    if (totalStimulus <= 0) return 0;
    let s = rawRatio(d.muscles);
    if (d.key === "push") {
      s += (((primarySets.get("chest") ?? 0) + (primarySets.get("triceps") ?? 0)) / totalStimulus) * 0.15;
    } else if (d.key === "pull") {
      s += (((primarySets.get("back") ?? 0) + (primarySets.get("biceps") ?? 0)) / totalStimulus) * 0.15;
    } else if (d.key === "legs" || d.key === "lower" || d.key === "runner_lower" || d.key === "tl_legs") {
      s += (((primarySets.get("quads") ?? 0) + (primarySets.get("hamstrings") ?? 0) + (primarySets.get("glutes") ?? 0)) / totalStimulus) * 0.15;
    }
    return s;
  };

  const isGeneric = (t: string) =>
    !t || /^(strength|strength training|weight training|workout|garmin strength workout|foundry lift|lift)$/i.test(t);

  const cleanPref = stripFoundryTitlePrefix(params.preferredTitle ?? "");
  const cleanHint = stripFoundryTitlePrefix(params.activityNameHint ?? "");

  if (params.preferredDayKey) {
    const prefDay = days.find((d) => d.key === params.preferredDayKey);
    if (prefDay && (totalStimulus <= 0 || rawRatio(prefDay.muscles) >= 0.35)) {
      return {
        dayKey: prefDay.key,
        title: !isGeneric(cleanPref) ? cleanPref : prefDay.label,
        muscleSummaryNote,
      };
    }
  }

  if (cleanHint && !isGeneric(cleanHint)) {
    const lower = cleanHint.toLowerCase();
    const hintDay = days.find(
      (d) =>
        d.key.toLowerCase() === lower ||
        d.label.toLowerCase() === lower ||
        d.shortLabel.toLowerCase() === lower
    );
    if (hintDay && (totalStimulus <= 0 || rawRatio(hintDay.muscles) >= 0.35)) {
      return { dayKey: hintDay.key, title: hintDay.label, muscleSummaryNote };
    }
  }

  if (days.length > 0 && totalStimulus > 0) {
    const best = [...days]
      .map((d) => ({ d, score: scoreDay(d), ratio: rawRatio(d.muscles) }))
      .sort((a, b) => b.score - a.score)[0];
    if (best && best.ratio >= 0.55) {
      return { dayKey: best.d.key, title: best.d.label, muscleSummaryNote };
    }
  }

  return {
    dayKey: "custom",
    title: !isGeneric(cleanHint)
      ? cleanHint
      : affected.length > 0
        ? affected.slice(0, 3).map((a) => a.label).join(", ")
        : "Strength Workout",
    muscleSummaryNote,
  };
}

interface FitPeekSummary {
  localDate: string;
  prelimExerciseIds: string[];
  prelimCategories: number[];
  wktName: string | null;
}

function peekFitMetadata(fitBytes: Uint8Array, timeZone: string): FitPeekSummary | null {
  if (!fitBytes || fitBytes.length < 14) return null;
  const stream = Stream.fromByteArray(fitBytes);
  if (!Decoder.isFIT(stream)) return null;
  const { messages } = new Decoder(stream).read() as {
    messages?: {
      sessionMesgs?: Array<Record<string, unknown>>;
      setMesgs?: Array<Record<string, unknown>>;
      exerciseTitleMesgs?: Array<Record<string, unknown>>;
      workoutMesgs?: Array<Record<string, unknown>>;
    };
  };
  const session = messages?.sessionMesgs?.[0] ?? {};
  const setMesgs = Array.isArray(messages?.setMesgs) ? messages.setMesgs : [];
  const activeSets = setMesgs.filter((m) => m.setType === "active" || m.setType === 1);
  if (activeSets.length === 0) return null;

  const titleByIdx = new Map<number, Record<string, unknown>>();
  for (const tm of messages?.exerciseTitleMesgs ?? []) {
    if (tm.messageIndex != null && Number.isFinite(Number(tm.messageIndex))) {
      titleByIdx.set(Number(tm.messageIndex), tm);
    }
  }

  const startIso = toIso(session.startTime, Math.floor(Date.now() / 1000));
  const startSec = Math.floor(Date.parse(startIso) / 1000);
  const localDate = getLocalIsoDateFromEpochSec(startSec, timeZone);
  const exSet = new Set<string>();
  const catSet = new Set<number>();

  for (const s of activeSets) {
    const meta = s.wktStepIndex != null ? titleByIdx.get(Number(s.wktStepIndex)) : undefined;
    const cat = s.category ?? meta?.exerciseCategory;
    const sub = s.categorySubtype ?? meta?.exerciseName;
    const catId = normalizeCatId(cat);
    if (catId != null) catSet.add(catId);
    exSet.add(resolveExerciseId(cat, sub, []));
  }

  const wktName =
    typeof messages?.workoutMesgs?.[0]?.wktName === "string"
      ? messages.workoutMesgs[0].wktName.trim() || null
      : null;

  return {
    localDate,
    prelimExerciseIds: Array.from(exSet),
    prelimCategories: Array.from(catSet),
    wktName,
  };
}

function getMuscleSetForExercises(exIds: string[]): Set<string> {
  const out = new Set<string>();
  for (const id of exIds) {
    const m = EXERCISE_MUSCLES[id];
    if (!m) continue;
    for (const p of m.p) out.add(p);
  }
  return out;
}

function scorePlannedStrengthCandidate(
  pw: Record<string, unknown>,
  opts: {
    localDate: string;
    fitWorkoutId: string | null;
    cleanHint: string;
    prelimExerciseIds: string[];
    prelimCategories: number[];
    prelimMuscles: Set<string>;
  }
): number {
  let score = 0;
  if (
    opts.fitWorkoutId &&
    pw.garmin_workout_id &&
    String(pw.garmin_workout_id) === opts.fitWorkoutId
  ) {
    score += 200;
  }
  if (String(pw.scheduled_date ?? "").slice(0, 10) === opts.localDate) {
    score += 30;
  }
  const cleanTitle = stripFoundryTitlePrefix(String(pw.title ?? "")).toLowerCase();
  const dayKey = String(pw.strength_day_key ?? "").trim().toLowerCase();
  if (
    opts.cleanHint &&
    !/^(strength|strength training|weight training|workout)$/i.test(opts.cleanHint)
  ) {
    const hintLower = opts.cleanHint.toLowerCase();
    if (cleanTitle === hintLower || (dayKey && dayKey === hintLower)) {
      score += 80;
    }
  }
  const snap =
    pw.workout_snapshot && typeof pw.workout_snapshot === "object"
      ? (pw.workout_snapshot as Record<string, unknown>)
      : null;
  const snapEx = Array.isArray(snap?.exercises)
    ? (snap.exercises as Array<Record<string, unknown>>)
    : [];
  if (snapEx.length > 0) {
    const snapIds = snapEx.map((e) => String(e.exerciseId ?? "")).filter(Boolean);
    const snapCats = new Set(
      snapIds.map((id) => FOUNDRY_FIT_PAIRS[id]?.[0]).filter((c): c is number => c != null)
    );
    let overlapCount = 0;
    for (const id of opts.prelimExerciseIds) {
      if (snapIds.includes(id)) overlapCount += 1;
    }
    if (overlapCount === 0) {
      for (const c of opts.prelimCategories) {
        if (snapCats.has(c)) overlapCount += 1;
      }
    }
    if (overlapCount > 0) {
      score += overlapCount * 20;
    } else {
      const snapMuscles = getMuscleSetForExercises(snapIds);
      const hasMuscleOverlap = Array.from(opts.prelimMuscles).some((m) =>
        snapMuscles.has(m)
      );
      if (!hasMuscleOverlap) {
        score -= 80;
      }
    }
  }
  return score;
}

interface ParsedFitStrength {
  workoutRow: Record<string, unknown>;
  exerciseRows: Array<Record<string, unknown>>;
  setRows: Array<Record<string, unknown>>;
  workoutId: string;
  workingSetCount: number;
  totalVolume: number;
  startTimeSec: number;
  durationSec: number;
  avgHr: number | null;
  maxHr: number | null;
  localDate: string;
}

function decodeFitBytesToStrengthRows(
  fitBytes: Uint8Array,
  opts: {
    userId: string;
    garminActivityId: string;
    units: string;
    timeZone: string;
    splitId: string;
    gymProfile: string;
    plannedRow: Record<string, unknown> | null;
    activityNameHint?: string | null;
  }
): ParsedFitStrength | null {
  if (!fitBytes || fitBytes.length < 14) return null;
  const stream = Stream.fromByteArray(fitBytes);
  if (!Decoder.isFIT(stream)) return null;

  const { messages } = new Decoder(stream).read() as {
    messages?: {
      sessionMesgs?: Array<Record<string, unknown>>;
      setMesgs?: Array<Record<string, unknown>>;
      exerciseTitleMesgs?: Array<Record<string, unknown>>;
      workoutMesgs?: Array<Record<string, unknown>>;
      workoutStepMesgs?: Array<Record<string, unknown>>;
    };
  };

  const session = messages?.sessionMesgs?.[0] ?? {};
  const setMesgs = Array.isArray(messages?.setMesgs) ? messages.setMesgs : [];
  if (setMesgs.length === 0) return null;

  const rawSport = String(session.sport ?? "").toLowerCase();
  const isCardio =
    rawSport === "running" ||
    rawSport === "cycling" ||
    rawSport === "swimming" ||
    rawSport === "walking" ||
    rawSport === "hiking";

  const activeSets = setMesgs.filter(
    (m) => m.setType === "active" || m.setType === 1
  );
  if (activeSets.length === 0) return null;
  if (isCardio && activeSets.every((s) => normalizeCatId(s.category) == null)) {
    return null;
  }

  const titleByIdx = new Map<number, Record<string, unknown>>();
  for (const tm of messages?.exerciseTitleMesgs ?? []) {
    if (tm.messageIndex != null && Number.isFinite(Number(tm.messageIndex))) {
      titleByIdx.set(Number(tm.messageIndex), tm);
    }
  }
  const wktStepByIdx = new Map<number, Record<string, unknown>>();
  for (const wm of messages?.workoutStepMesgs ?? []) {
    if (wm.messageIndex != null && Number.isFinite(Number(wm.messageIndex))) {
      wktStepByIdx.set(Number(wm.messageIndex), wm);
    }
  }

  const snap =
    opts.plannedRow?.workout_snapshot &&
    typeof opts.plannedRow.workout_snapshot === "object"
      ? (opts.plannedRow.workout_snapshot as Record<string, unknown>)
      : null;
  const snapExercises = Array.isArray(snap?.exercises)
    ? (snap.exercises as Array<Record<string, unknown>>)
    : [];
  const prescribedIds = snapExercises
    .map((e) => String(e.exerciseId ?? ""))
    .filter(Boolean);
  const prescribedByExId = new Map<string, Record<string, unknown>>();
  for (const pe of snapExercises) {
    const id = String(pe.exerciseId ?? "");
    if (id && !prescribedByExId.has(id)) prescribedByExId.set(id, pe);
  }

  const isLbs = opts.units !== "kg";
  const nowSec = Math.floor(Date.now() / 1000);
  const startedAt = toIso(session.startTime, nowSec);
  const startTimeSec = Math.floor(Date.parse(startedAt) / 1000);
  const rawElapsed = Number(session.totalElapsedTime ?? session.totalTimerTime ?? 0);
  const durationSec = Math.max(60, Math.round(rawElapsed > 0 ? rawElapsed : 1800));
  const completedAt = toIso(session.timestamp, startTimeSec + durationSec);
  const localDate = getLocalIsoDateFromEpochSec(startTimeSec, opts.timeZone);

  const workoutSeed = `foundry:garmin-workout:${opts.userId}:${opts.garminActivityId}`;
  const workoutId = deterministicUuid(workoutSeed);

  const grouped = new Map<
    string,
    Array<{ weight: number; reps: number; completedAt: string; isWarmup: boolean; isExplicitWarmup: boolean }>
  >();
  const order: string[] = [];
  const chronologicalIds: string[] = [];

  for (const s of activeSets) {
    const stepIdx = s.wktStepIndex != null ? Number(s.wktStepIndex) : undefined;
    const meta = stepIdx != null ? titleByIdx.get(stepIdx) : undefined;
    const wktStepMeta = stepIdx != null ? wktStepByIdx.get(stepIdx) : undefined;
    const exerciseId = resolveExerciseId(
      s.category ?? meta?.exerciseCategory,
      s.categorySubtype ?? meta?.exerciseName,
      prescribedIds
    );
    const isTimed = Boolean(FOUNDRY_FIT_PAIRS[exerciseId]?.[2]);
    const reps = isTimed
      ? Math.max(1, Math.round(Number(s.duration ?? s.repetitions ?? 30)))
      : Math.round(Number(s.repetitions ?? 0));
    if (!isTimed && reps <= 0) continue;

    const rawKg = Number(s.weight ?? 0);
    const weight =
      rawKg > 0 && Number.isFinite(rawKg)
        ? isLbs
          ? Math.round(rawKg * KG_TO_LBS * 2) / 2
          : Math.round(rawKg * 4) / 4
        : 0;

    const intensity = wktStepMeta?.intensity;
    const isExplicitWarmup = intensity === "warmup" || intensity === 2;
    chronologicalIds.push(exerciseId);

    let list = grouped.get(exerciseId);
    if (!list) {
      list = [];
      grouped.set(exerciseId, list);
      order.push(exerciseId);
    }
    list.push({
      weight,
      reps,
      completedAt: toIso(s.timestamp ?? s.startTime, startTimeSec),
      isWarmup: false,
      isExplicitWarmup,
    });
  }

  if (order.length === 0) return null;

  const detectedSupersets = detectInterleavedSupersetGroups(chronologicalIds);

  let totalVolume = 0;
  let workingSetCount = 0;
  const exerciseRows: Array<Record<string, unknown>> = [];
  const setRows: Array<Record<string, unknown>> = [];
  const classificationInput: Array<{ exerciseId: string; workingCount: number }> = [];

  order.forEach((exerciseId, orderIndex) => {
    const sets = grouped.get(exerciseId) ?? [];
    markLeadingWarmupSets(
      sets,
      sets.map((st) => st.isExplicitWarmup)
    );
    const exWorkingCount = sets.filter((st) => !st.isWarmup).length;
    classificationInput.push({ exerciseId, workingCount: exWorkingCount });

    const exId = deterministicUuid(`${workoutSeed}:ex:${exerciseId}:${orderIndex}`);
    const prescribed = prescribedByExId.get(exerciseId);
    const isCompound = Boolean(EXERCISE_MUSCLES[exerciseId]?.c);
    exerciseRows.push({
      id: exId,
      workout_id: workoutId,
      user_id: opts.userId,
      exercise_id: exerciseId,
      order_index: orderIndex,
      superset_group: prescribed?.supersetGroup ?? detectedSupersets.get(exerciseId) ?? null,
      target_rep_min: Math.round(Number(prescribed?.targetRepMin ?? (isCompound ? 5 : 8))),
      target_rep_max: Math.round(Number(prescribed?.targetRepMax ?? (isCompound ? 8 : 12))),
      rest_sec: Math.round(Number(prescribed?.restSec ?? (isCompound ? 150 : 90))),
      effort_rating: null,
      updated_at: completedAt,
    });

    sets.forEach((st, setIndex) => {
      const w = Number(st.weight ?? 0);
      const r = Number(st.reps ?? 0);
      if (!st.isWarmup) {
        if (w > 0 && r > 0) totalVolume += w * r;
        workingSetCount += 1;
      }
      setRows.push({
        id: deterministicUuid(`${workoutSeed}:ex:${exerciseId}:set:${setIndex}`),
        workout_exercise_id: exId,
        workout_id: workoutId,
        user_id: opts.userId,
        set_index: setIndex,
        is_warmup: st.isWarmup,
        weight: w,
        reps: r,
        completed: true,
        is_pr: false,
        completed_at: st.completedAt,
        updated_at: completedAt,
      });
    });
  });

  const resolvedSplitId = String(snap?.splitId ?? opts.splitId ?? "ppl");
  const fitWktName =
    typeof messages?.workoutMesgs?.[0]?.wktName === "string"
      ? messages.workoutMesgs[0].wktName
      : null;

  const classification = inferStrengthClassificationServer({
    exercises: classificationInput,
    splitId: resolvedSplitId,
    preferredDayKey: opts.plannedRow?.strength_day_key
      ? String(opts.plannedRow.strength_day_key)
      : snap?.dayKey
        ? String(snap.dayKey)
        : null,
    preferredTitle: opts.plannedRow?.title
      ? String(opts.plannedRow.title)
      : snap?.title
        ? String(snap.title)
        : null,
    activityNameHint: opts.activityNameHint ?? fitWktName ?? null,
  });

  const avgHr =
    session.avgHeartRate != null && Number(session.avgHeartRate) > 0
      ? Math.round(Number(session.avgHeartRate))
      : null;
  const maxHr =
    session.maxHeartRate != null && Number(session.maxHeartRate) > 0
      ? Math.round(Number(session.maxHeartRate))
      : null;
  const cals =
    session.totalCalories != null && Number(session.totalCalories) > 0
      ? Math.round(Number(session.totalCalories))
      : null;

  const noteParts = ["Synced from Garmin Watch"];
  if (classification.muscleSummaryNote) {
    noteParts.push(classification.muscleSummaryNote);
  }
  if (avgHr) noteParts.push(`Avg HR ${avgHr} bpm`);
  if (cals) noteParts.push(`${cals} kcal`);

  const roundedVolume = Math.round(totalVolume * 10) / 10;
  const workoutRow: Record<string, unknown> = {
    id: workoutId,
    user_id: opts.userId,
    split_id: resolvedSplitId,
    day_key: classification.dayKey,
    title: classification.title,
    gym_profile: String(snap?.gymProfile ?? opts.gymProfile ?? "commercial"),
    started_at: startedAt,
    completed_at: completedAt,
    duration_sec: durationSec,
    total_volume: roundedVolume,
    notes: noteParts.join(" · "),
    cooldown_completed: false,
    updated_at: completedAt,
  };

  return {
    workoutRow,
    exerciseRows,
    setRows,
    workoutId,
    workingSetCount,
    totalVolume: roundedVolume,
    startTimeSec,
    durationSec,
    avgHr,
    maxHr,
    localDate,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method === "GET") {
    return jsonResponse({ ok: true, service: "garmin-webhook" });
  }

  try {
    const webhookSecret = Deno.env.get("GARMIN_WEBHOOK_SECRET") ?? "";
    if (webhookSecret) {
      const url = new URL(req.url);
      const provided =
        req.headers.get("x-garmin-webhook-secret") ??
        url.searchParams.get("secret") ??
        "";
      if (!constantTimeEqual(provided, webhookSecret)) {
        return jsonResponse({ error: "Forbidden" }, 403);
      }
    }

    const contentLengthHeader = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_WEBHOOK_BODY_BYTES) {
      return jsonResponse({ error: "Payload too large" }, 413);
    }

    const rawText = await req.text();
    if (rawText.length > MAX_WEBHOOK_BODY_BYTES) {
      return jsonResponse({ error: "Payload too large" }, 413);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Server configuration missing" }, 500);
    }

    const clientId = Deno.env.get("GARMIN_CLIENT_ID") ?? "";
    const clientSecret = Deno.env.get("GARMIN_CLIENT_SECRET") ?? "";
    const tokenUrl =
      Deno.env.get("GARMIN_TOKEN_URL") ??
      "https://diauth.garmin.com/di-oauth2-service/oauth/token";
    const wellnessApiBase = (
      Deno.env.get("GARMIN_WELLNESS_API_BASE") ??
      "https://apis.garmin.com/wellness-api/rest"
    ).replace(/\/+$/, "");

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = (() => {
      try {
        return JSON.parse(rawText);
      } catch {
        return {};
      }
    })();
    let deregistered = 0;
    let permissionsUpdated = 0;
    let activitiesUpserted = 0;
    let plannedMatched = 0;
    let strengthWorkoutsDecoded = 0;

    const loadConnectionsMap = async (
      gUserIds: string[]
    ): Promise<Map<string, GarminConnectionRow>> => {
      const map = new Map<string, GarminConnectionRow>();
      if (gUserIds.length === 0) return map;

      let { data, error } = await admin
        .from("garmin_connections")
        .select("user_id, garmin_user_id, access_token, refresh_token, expires_at, timezone")
        .in("garmin_user_id", gUserIds);

      if (error && isMissingColumnError(error)) {
        const retry = await admin
          .from("garmin_connections")
          .select("user_id, garmin_user_id, access_token, refresh_token, expires_at")
          .in("garmin_user_id", gUserIds);
        data = retry.data as typeof data;
        error = retry.error;
      }

      if (!error) {
        for (const c of (data ?? []) as GarminConnectionRow[]) {
          if (c.garmin_user_id && c.user_id) {
            map.set(String(c.garmin_user_id), c);
          }
        }
      }
      return map;
    };

    const verifyGarminUserPermissions = async (
      conn: GarminConnectionRow
    ): Promise<{ status: number; permissions: string[] | null }> => {
      const freshToken = await ensureFreshGarminToken(
        admin,
        conn,
        clientId,
        clientSecret,
        tokenUrl
      );
      const permRes = await fetch(`${wellnessApiBase}/user/permissions`, {
        headers: { Authorization: `Bearer ${freshToken}` },
      });
      if (!permRes.ok) {
        return { status: permRes.status, permissions: null };
      }
      const permJson = await permRes.json().catch(() => null);
      const perms = Array.isArray(permJson)
        ? permJson.map(String)
        : Array.isArray((permJson as { permissions?: unknown } | null)?.permissions)
        ? ((permJson as { permissions: unknown[] }).permissions).map(String)
        : [];
      return { status: permRes.status, permissions: perms };
    };

    if (Array.isArray(body?.deregistrations)) {
      const deregItems = body.deregistrations.slice(0, MAX_BATCH_ITEMS);
      const deregIds = Array.from(
        new Set(deregItems.map((i: Record<string, unknown>) => String(i?.userId ?? "").trim()).filter(Boolean))
      );
      const deregMap = webhookSecret ? new Map<string, GarminConnectionRow>() : await loadConnectionsMap(deregIds);

      for (const item of deregItems) {
        const gUserId = String(item?.userId ?? "").trim();
        if (!gUserId) continue;

        if (!webhookSecret) {
          const conn = deregMap.get(gUserId);
          if (!conn) continue;
          try {
            const check = await verifyGarminUserPermissions(conn);
            if (check.status !== 401 && check.status !== 403 && (check.permissions?.length ?? 0) > 0) {
              continue; // Spoofed or stale deregistration; Garmin token still reports active permissions
            }
          } catch {
            continue;
          }
        }

        const { error } = await admin
          .from("garmin_connections")
          .delete()
          .eq("garmin_user_id", gUserId);
        if (!error) deregistered += 1;
      }
    }

    if (Array.isArray(body?.userPermissionsChange)) {
      const permItems = body.userPermissionsChange.slice(0, MAX_BATCH_ITEMS);
      const permIds = Array.from(
        new Set(permItems.map((i: Record<string, unknown>) => String(i?.userId ?? "").trim()).filter(Boolean))
      );
      const permMap = webhookSecret ? new Map<string, GarminConnectionRow>() : await loadConnectionsMap(permIds);

      for (const item of permItems) {
        const gUserId = String(item?.userId ?? "").trim();
        if (!gUserId) continue;
        let perms = Array.isArray(item?.permissions)
          ? item.permissions.map(String)
          : [];

        if (!webhookSecret) {
          const conn = permMap.get(gUserId);
          if (!conn) continue;
          try {
            const check = await verifyGarminUserPermissions(conn);
            if (check.permissions === null) continue;
            perms = check.permissions;
          } catch {
            continue;
          }
        }

        const { error } = await admin
          .from("garmin_connections")
          .update({
            permissions: perms,
            updated_at: new Date().toISOString(),
          })
          .eq("garmin_user_id", gUserId);
        if (!error) permissionsUpdated += 1;
      }
    }

    const rawActivities: Array<Record<string, unknown>> = [
      ...(Array.isArray(body?.activities) ? body.activities : []),
      ...(Array.isArray(body?.activityDetails)
        ? body.activityDetails.map(
            (d: Record<string, unknown>) =>
              (d?.summary as Record<string, unknown>) ?? d
          )
        : []),
    ].slice(0, MAX_BATCH_ITEMS);

    if (rawActivities.length > 0) {
      const garminUserIds = Array.from(
        new Set(
          rawActivities
            .map((a) => String(a?.userId ?? "").trim())
            .filter(Boolean)
        )
      );
      const connMap = await loadConnectionsMap(garminUserIds);

      const rows = rawActivities
        .map((act) => {
          const gUserId = String(act?.userId ?? "").trim();
          const conn = connMap.get(gUserId);
          const gActId = String(act?.activityId ?? act?.summaryId ?? "").trim();
          if (!conn || !gActId) return null;

          return {
            user_id: conn.user_id,
            garmin_activity_id: gActId,
            activity_type: String(act?.activityType ?? "RUNNING"),
            name: String(act?.activityName ?? ""),
            start_time_sec: Math.round(Number(act?.startTimeInSeconds ?? 0)),
            duration_sec: Math.round(Number(act?.durationInSeconds ?? 0)),
            distance_meters: Number(act?.distanceInMeters ?? 0),
            average_hr:
              act?.averageHeartRateInBeatsPerMinute != null
                ? Math.round(Number(act.averageHeartRateInBeatsPerMinute))
                : null,
            max_hr:
              act?.maxHeartRateInBeatsPerMinute != null
                ? Math.round(Number(act.maxHeartRateInBeatsPerMinute))
                : null,
            elevation_gain_meters:
              act?.totalElevationGainInMeters != null
                ? Number(act.totalElevationGainInMeters)
                : null,
            raw_summary: act,
            _tz: conn.timezone || DEFAULT_TIMEZONE,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (rows.length > 0) {
        const dbRows = rows.map(({ _tz: _ignored, ...rest }) => rest);
        const { error } = await admin
          .from("garmin_activities")
          .upsert(dbRows, { onConflict: "user_id,garmin_activity_id" });
        if (!error) activitiesUpserted = dbRows.length;

        const nowIso = new Date().toISOString();
        for (const r of rows) {
          const sport = classifyGarminActivitySport(r.activity_type);
          if (sport === "other" || !r.start_time_sec) continue;
          const localDate = getLocalIsoDateFromEpochSec(r.start_time_sec, r._tz);

          const { data: candidates } = await admin
            .from("planned_workouts")
            .select("id, title, strength_day_key, garmin_workout_id, completed_strava_activity_id, estimated_distance_meters")
            .eq("user_id", r.user_id)
            .eq("scheduled_date", localDate)
            .eq("sport", sport)
            .eq("status", "planned")
            .limit(10);

          if (!candidates || candidates.length === 0) continue;

          let best: Record<string, unknown> | null = null;
          if (sport === "strength") {
            const rawSum = r.raw_summary as Record<string, unknown> | null;
            const actWorkoutId = rawSum?.workoutId ? String(rawSum.workoutId) : "";
            const cleanName = stripFoundryTitlePrefix(String(r.name ?? "")).toLowerCase();
            if (actWorkoutId) {
              best =
                (candidates as Array<Record<string, unknown>>).find(
                  (c) => c.garmin_workout_id && String(c.garmin_workout_id) === actWorkoutId
                ) ?? null;
            }
            if (!best && cleanName && !/^(strength|strength training|weight training|workout)$/.test(cleanName)) {
              best =
                (candidates as Array<Record<string, unknown>>).find((c) => {
                  const ct = stripFoundryTitlePrefix(String(c.title ?? "")).toLowerCase();
                  const dk = String(c.strength_day_key ?? "").trim().toLowerCase();
                  return ct === cleanName || (dk && dk === cleanName);
                }) ?? null;
            }
            if (!best) continue; // Never blindly mark a wrong strength day completed
          } else {
            best = candidates[0] as Record<string, unknown>;
            if (candidates.length > 1 && r.distance_meters > 0) {
              best = [...(candidates as Array<Record<string, unknown>>)].sort((a, b) => {
                const da = Math.abs(
                  Number(a.estimated_distance_meters ?? r.distance_meters) - r.distance_meters
                );
                const db = Math.abs(
                  Number(b.estimated_distance_meters ?? r.distance_meters) - r.distance_meters
                );
                return da - db;
              })[0];
            }
          }

          const patch: Record<string, unknown> = {
            status: "completed",
            updated_at: nowIso,
          };
          if (
            (sport === "run" || sport === "bike") &&
            best.completed_strava_activity_id == null
          ) {
            patch.completed_strava_activity_id = toGarminSyntheticActivityId(
              r.garmin_activity_id
            );
          }

          const { error: matchErr } = await admin
            .from("planned_workouts")
            .update(patch)
            .eq("id", String(best.id))
            .eq("user_id", r.user_id);
          if (!matchErr) plannedMatched += 1;
        }
      }
    }

    // Handle Garmin ACTIVITY - Activity Files (.FIT) notifications
    const activityFiles: Array<Record<string, unknown>> = Array.isArray(
      body?.activityFiles
    )
      ? body.activityFiles.slice(0, MAX_BATCH_ITEMS)
      : [];

    if (activityFiles.length > 0) {
      const fileUserIds = Array.from(
        new Set(
          activityFiles
            .map((f) => String(f?.userId ?? "").trim())
            .filter(Boolean)
        )
      );
      const connMap = await loadConnectionsMap(fileUserIds);

      for (const fileItem of activityFiles) {
        try {
          const fileType = String(fileItem?.fileType ?? "").toUpperCase();
          if (fileType !== "FIT") continue;

          const callbackUrl = String(fileItem?.callbackURL ?? "").trim();
          if (!callbackUrl || !isAllowedGarminCallbackUrl(callbackUrl)) continue;

          const gUserId = String(fileItem?.userId ?? "").trim();
          const gActId = String(
            fileItem?.activityId ?? fileItem?.summaryId ?? ""
          ).trim();
          const conn = connMap.get(gUserId);
          if (!conn || !gActId) continue;

          const freshToken = await ensureFreshGarminToken(
            admin,
            conn,
            clientId,
            clientSecret,
            tokenUrl
          );
          const fitRes = await fetch(callbackUrl, {
            headers: { Authorization: `Bearer ${freshToken}` },
          });
          if (!fitRes.ok) {
            console.warn(
              "[garmin-webhook] FIT download failed",
              gActId,
              fitRes.status
            );
            continue;
          }

          const fitContentLen = Number(fitRes.headers.get("content-length") ?? 0);
          if (Number.isFinite(fitContentLen) && fitContentLen > MAX_FIT_BYTES) {
            console.warn("[garmin-webhook] FIT file exceeds cap", gActId, fitContentLen);
            continue;
          }

          const fitBytes = new Uint8Array(await fitRes.arrayBuffer());
          if (fitBytes.byteLength > MAX_FIT_BYTES) {
            console.warn("[garmin-webhook] FIT payload exceeds cap", gActId, fitBytes.byteLength);
            continue;
          }
          const tz = conn.timezone || DEFAULT_TIMEZONE;

          const { data: settingsRow } = await admin
            .from("user_settings")
            .select("units, active_split, active_gym_profile")
            .eq("user_id", conn.user_id)
            .maybeSingle();

          const userUnits = String(settingsRow?.units ?? "lbs");
          const splitId = String(settingsRow?.active_split ?? "ppl");
          const gymProfile = String(settingsRow?.active_gym_profile ?? "commercial");

          // Peek FIT metadata first so planned-workout matching uses actual exercises & title
          const peek = peekFitMetadata(fitBytes, tz);
          const startEpochHint = Math.round(
            Number(fileItem?.startTimeInSeconds ?? Math.floor(Date.now() / 1000))
          );
          const hintDate = peek?.localDate ?? getLocalIsoDateFromEpochSec(startEpochHint, tz);

          const { data: existingActRow } = await admin
            .from("garmin_activities")
            .select("name, raw_summary")
            .eq("user_id", conn.user_id)
            .eq("garmin_activity_id", gActId)
            .maybeSingle();

          const existingRawSum =
            existingActRow?.raw_summary && typeof existingActRow.raw_summary === "object"
              ? (existingActRow.raw_summary as Record<string, unknown>)
              : null;
          const fitWorkoutId =
            fileItem?.workoutId != null
              ? String(fileItem.workoutId)
              : existingRawSum?.workoutId != null
                ? String(existingRawSum.workoutId)
                : null;
          const activityNameHint = String(
            fileItem?.activityName ?? peek?.wktName ?? existingActRow?.name ?? ""
          ).trim() || null;

          const windowStart = addDaysToIsoDate(hintDate, -1);
          const windowEnd = addDaysToIsoDate(hintDate, 1);

          const { data: plannedStrengthCandidates } = await admin
            .from("planned_workouts")
            .select("*")
            .eq("user_id", conn.user_id)
            .eq("sport", "strength")
            .gte("scheduled_date", windowStart)
            .lte("scheduled_date", windowEnd)
            .in("status", ["planned", "completed"]);

          let candidates = (plannedStrengthCandidates ?? []) as Array<Record<string, unknown>>;
          if (fitWorkoutId && !candidates.some((c) => String(c.garmin_workout_id ?? "") === fitWorkoutId)) {
            const { data: byWktId } = await admin
              .from("planned_workouts")
              .select("*")
              .eq("user_id", conn.user_id)
              .eq("garmin_workout_id", fitWorkoutId)
              .limit(2);
            if (byWktId && byWktId.length > 0) {
              candidates = [...(byWktId as Array<Record<string, unknown>>), ...candidates];
            }
          }

          let plannedRow: Record<string, unknown> | null = null;
          if (candidates.length > 0 && peek) {
            const cleanHint = stripFoundryTitlePrefix(activityNameHint ?? "");
            const prelimMuscles = getMuscleSetForExercises(peek.prelimExerciseIds);
            const scored = candidates
              .map((pw) => ({
                pw,
                score: scorePlannedStrengthCandidate(pw, {
                  localDate: hintDate,
                  fitWorkoutId,
                  cleanHint,
                  prelimExerciseIds: peek.prelimExerciseIds,
                  prelimCategories: peek.prelimCategories,
                  prelimMuscles,
                }),
              }))
              .sort((a, b) => b.score - a.score);
            if (scored[0] && scored[0].score >= 50) {
              plannedRow = scored[0].pw;
            }
          }

          const parsed = decodeFitBytesToStrengthRows(fitBytes, {
            userId: conn.user_id,
            garminActivityId: gActId,
            units: userUnits,
            timeZone: tz,
            splitId,
            gymProfile,
            plannedRow,
            activityNameHint,
          });
          if (!parsed) continue;

          const { error: wErr } = await admin
            .from("workouts")
            .upsert(parsed.workoutRow, { onConflict: "id" });
          if (wErr) {
            console.error("[garmin-webhook] workout upsert error", wErr.message);
            continue;
          }

          await admin
            .from("workout_sets")
            .delete()
            .eq("workout_id", parsed.workoutId)
            .eq("user_id", conn.user_id);
          await admin
            .from("workout_exercises")
            .delete()
            .eq("workout_id", parsed.workoutId)
            .eq("user_id", conn.user_id);

          const { error: exErr } = await admin
            .from("workout_exercises")
            .insert(parsed.exerciseRows);
          if (exErr) {
            console.error("[garmin-webhook] exercise insert error", exErr.message);
            continue;
          }

          const { error: sErr } = await admin
            .from("workout_sets")
            .insert(parsed.setRows);
          if (sErr) {
            console.error("[garmin-webhook] set insert error", sErr.message);
            continue;
          }

          strengthWorkoutsDecoded += 1;

          // Only mark matched planned workout completed if it genuinely scored as a match
          if (plannedRow?.id) {
            const { error: pErr } = await admin
              .from("planned_workouts")
              .update({
                status: "completed",
                completed_workout_id: parsed.workoutId,
                updated_at: new Date().toISOString(),
              })
              .eq("id", String(plannedRow.id))
              .eq("user_id", conn.user_id);
            if (!pErr) plannedMatched += 1;
          }

          // Best-effort Strava title & link reconciliation for Garmin Watch -> Strava auto-synced lifts
          try {
            const stravaClientId = Deno.env.get("STRAVA_CLIENT_ID") ?? "";
            const stravaClientSecret = Deno.env.get("STRAVA_CLIENT_SECRET") ?? "";
            const { data: sConn } = await admin
              .from("strava_connections")
              .select("*")
              .eq("user_id", conn.user_id)
              .maybeSingle();
            if (sConn && sConn.access_token) {
              let stravaToken = String(sConn.access_token);
              const nowSec = Math.floor(Date.now() / 1000);
              if (
                Number(sConn.expires_at ?? 0) <= nowSec + 60 &&
                stravaClientId &&
                stravaClientSecret &&
                sConn.refresh_token
              ) {
                const refRes = await fetch("https://www.strava.com/oauth/token", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    client_id: stravaClientId,
                    client_secret: stravaClientSecret,
                    refresh_token: String(sConn.refresh_token),
                    grant_type: "refresh_token",
                  }),
                });
                if (refRes.ok) {
                  const refJson = await refRes.json();
                  stravaToken = String(refJson.access_token ?? stravaToken);
                  await admin
                    .from("strava_connections")
                    .update({
                      access_token: stravaToken,
                      refresh_token: String(refJson.refresh_token ?? sConn.refresh_token),
                      expires_at: Number(refJson.expires_at ?? nowSec + 21600),
                      updated_at: new Date().toISOString(),
                    })
                    .eq("user_id", conn.user_id);
                }
              }
              const listRes = await fetch(
                `https://www.strava.com/api/v3/athlete/activities?after=${parsed.startTimeSec - 300}&before=${parsed.startTimeSec + parsed.durationSec + 300}&per_page=10`,
                { headers: { Authorization: `Bearer ${stravaToken}` } }
              );
              if (listRes.ok) {
                const list = (await listRes.json()) as Array<Record<string, unknown>>;
                const matchedStrava = list.find((act) => {
                  const st = String(act.sport_type ?? act.type ?? "");
                  if (st !== "WeightTraining" && st !== "Workout") return false;
                  const actMs = Date.parse(String(act.start_date ?? ""));
                  return Number.isFinite(actMs) && Math.abs(actMs / 1000 - parsed.startTimeSec) <= 240;
                });
                if (matchedStrava?.id) {
                  const brandedName = formatFoundryBrandedWorkoutName(
                    String(parsed.workoutRow.title ?? "Strength"),
                    "Strength"
                  );
                  const existingDesc = String(matchedStrava.description ?? "").trim();
                  const putBody: Record<string, string> = { name: brandedName };
                  if (!existingDesc) {
                    putBody.description = `${parsed.workoutRow.notes}\n\nLogged with Foundry`;
                  }
                  const updRes = await fetch(
                    `https://www.strava.com/api/v3/activities/${matchedStrava.id}`,
                    {
                      method: "PUT",
                      headers: {
                        Authorization: `Bearer ${stravaToken}`,
                        "Content-Type": "application/json",
                      },
                      body: JSON.stringify(putBody),
                    }
                  );
                  if (updRes.ok) {
                    await admin
                      .from("workouts")
                      .update({
                        strava_activity_id: Number(matchedStrava.id),
                        updated_at: new Date().toISOString(),
                      })
                      .eq("id", parsed.workoutId)
                      .eq("user_id", conn.user_id);
                  }
                }
              }
            }
          } catch {
            // Non-fatal Strava reconciliation
          }

          await admin.from("garmin_activities").upsert(
            {
              user_id: conn.user_id,
              garmin_activity_id: gActId,
              activity_type: "STRENGTH_TRAINING",
              name: String(parsed.workoutRow.title ?? "Strength Workout"),
              start_time_sec: parsed.startTimeSec,
              duration_sec: parsed.durationSec,
              distance_meters: 0,
              average_hr: parsed.avgHr,
              max_hr: parsed.maxHr,
              elevation_gain_meters: null,
              raw_summary: {
                ...fileItem,
                fitDecodedWorkoutId: parsed.workoutId,
                workingSetCount: parsed.workingSetCount,
                totalVolume: parsed.totalVolume,
              },
            },
            { onConflict: "user_id,garmin_activity_id" }
          );
        } catch (fileErr) {
          console.error(
            "[garmin-webhook] activityFile processing error",
            fileErr instanceof Error ? fileErr.message : String(fileErr)
          );
        }
      }
    }

    return jsonResponse({
      received: true,
      deregistered,
      permissionsUpdated,
      activitiesUpserted,
      plannedMatched,
      strengthWorkoutsDecoded,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Garmin webhook error" },
      500
    );
  }
});
