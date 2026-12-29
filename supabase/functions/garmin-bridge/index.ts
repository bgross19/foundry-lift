import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-garmin-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const OAUTH_STATE_PREFIX = "foundry_garmin:";
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;
const MAX_SYNC_WINDOW_ITEMS = 12;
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

interface GarminConnectionRow {
  user_id: string;
  garmin_user_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  permissions: unknown;
  connected_at: string;
  timezone?: string | null;
}

interface SyncUploadResult {
  garminWorkoutId: string;
  garminScheduleId: string | null;
  garminSyncedHash: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = error.message ?? "";
  return msg.includes("Could not find the table") || msg.includes("does not exist");
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = error.message ?? "";
  return msg.includes("does not exist") || msg.includes("Could not find the");
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function generatePkcePair(): Promise<{ verifier: string; challenge: string }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = toBase64Url(randomBytes);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier)
  );
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

function generateState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `${OAUTH_STATE_PREFIX}${toBase64Url(bytes)}`;
}

function fnv1aHash32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function canonicalJsonStringify(value: unknown): string {
  if (value === null || value === undefined || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`)
    .join(",")}}`;
}

function computeGarminSyncHash(scheduledDate: string, payload: Record<string, unknown>): string {
  const canonical = canonicalJsonStringify({
    scheduledDate,
    workoutName: String(payload.workoutName ?? ""),
    description: typeof payload.description === "string" ? payload.description : "",
    sport: String(payload.sport ?? "RUNNING"),
    segments: Array.isArray(payload.segments) ? payload.segments : [],
  });
  return `g1_${fnv1aHash32(canonical)}`;
}

function getLocalTodayIso(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Indiana/Indianapolis",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }
}

function addDaysToIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function normalizeWorkoutStepToV2(
  rawStep: Record<string, unknown>,
  fallbackOrder: number
): Record<string, unknown> {
  const rawType = String(rawStep.type ?? "WorkoutStep");
  const stepOrder = Number.isFinite(Number(rawStep.stepOrder))
    ? Math.max(1, Math.round(Number(rawStep.stepOrder)))
    : fallbackOrder;

  if (rawType === "RepeatGroupDTO" || rawType === "WorkoutRepeatStep") {
    const childStepsRaw = Array.isArray(rawStep.steps) ? rawStep.steps : [];
    const repeatValue = Math.max(
      2,
      Math.round(Number(rawStep.repeatValue ?? rawStep.numberOfIterations ?? 2))
    );
    return {
      type: "WorkoutRepeatStep",
      stepOrder,
      repeatType: String(rawStep.repeatType ?? "REPEAT_UNTIL_STEPS_CMPLT"),
      repeatValue,
      steps: childStepsRaw.map((child, idx) =>
        normalizeWorkoutStepToV2((child ?? {}) as Record<string, unknown>, idx + 1)
      ),
    };
  }

  const rawDurationType = String(
    rawStep.durationType ?? rawStep.endCondition ?? "OPEN"
  ).toUpperCase();
  const durationType =
    rawDurationType === "DISTANCE"
      ? "DISTANCE"
      : rawDurationType === "TIME"
        ? "TIME"
        : rawDurationType === "REPS"
          ? "REPS"
          : rawDurationType === "REPETITIONS"
            ? "REPETITIONS"
            : "OPEN";

  const rawDurationValue = rawStep.durationValue ?? rawStep.endConditionValue;
  const durationValue =
    durationType !== "OPEN" &&
    rawDurationValue != null &&
    Number.isFinite(Number(rawDurationValue))
      ? Math.max(1, Math.round(Number(rawDurationValue)))
      : undefined;

  const rawTargetType = String(rawStep.targetType ?? "OPEN").toUpperCase();
  let targetType = "OPEN";
  let targetValue: number | undefined;
  let targetValueLow: number | undefined;
  let targetValueHigh: number | undefined;

  if (rawTargetType === "HEART_RATE_ZONE") {
    targetType = "HEART_RATE";
    const zone = rawStep.targetValue ?? rawStep.targetValueOne;
    if (zone != null && Number.isFinite(Number(zone))) {
      targetValue = Math.max(1, Math.min(5, Math.round(Number(zone))));
    }
  } else if (rawTargetType === "POWER_ZONE") {
    targetType = "POWER";
    const zone = rawStep.targetValue ?? rawStep.targetValueOne;
    if (zone != null && Number.isFinite(Number(zone))) {
      targetValue = Math.max(1, Math.min(7, Math.round(Number(zone))));
    }
  } else if (
    rawTargetType === "PACE" ||
    rawTargetType === "POWER" ||
    rawTargetType === "HEART_RATE"
  ) {
    targetType = rawTargetType;
    const low = rawStep.targetValueLow ?? rawStep.targetValueOne;
    const high = rawStep.targetValueHigh ?? rawStep.targetValueTwo;
    if (
      low != null &&
      high != null &&
      Number.isFinite(Number(low)) &&
      Number.isFinite(Number(high))
    ) {
      targetValueLow = Number(low);
      targetValueHigh = Number(high);
    } else if (rawStep.targetValue != null && Number.isFinite(Number(rawStep.targetValue))) {
      targetValue = Math.round(Number(rawStep.targetValue));
    } else if (
      rawStep.targetValueOne != null &&
      Number.isFinite(Number(rawStep.targetValueOne))
    ) {
      targetValue = Math.round(Number(rawStep.targetValueOne));
    } else {
      targetType = "OPEN";
    }
  }

  const normalized: Record<string, unknown> = {
    type: "WorkoutStep",
    stepOrder,
    intensity: String(rawStep.intensity ?? "ACTIVE").toUpperCase(),
    durationType,
    targetType,
  };
  if (typeof rawStep.description === "string" && rawStep.description.trim()) {
    normalized.description = rawStep.description.trim();
  }
  if (durationValue !== undefined) {
    normalized.durationValue = durationValue;
  }
  if (targetValue !== undefined) {
    normalized.targetValue = targetValue;
  }
  if (targetValueLow !== undefined && targetValueHigh !== undefined) {
    normalized.targetValueLow = targetValueLow;
    normalized.targetValueHigh = targetValueHigh;
  }
  if (typeof rawStep.exerciseCategory === "string" && rawStep.exerciseCategory.trim()) {
    normalized.exerciseCategory = rawStep.exerciseCategory.trim().toUpperCase();
  }
  if (typeof rawStep.exerciseName === "string" && rawStep.exerciseName.trim()) {
    normalized.exerciseName = rawStep.exerciseName.trim().toUpperCase();
  }
  if (rawStep.weightValue != null && Number.isFinite(Number(rawStep.weightValue)) && Number(rawStep.weightValue) > 0) {
    normalized.weightValue = Number(Number(rawStep.weightValue).toFixed(2));
  }
  const rawWeightUnit = String(rawStep.weightDisplayUnit ?? "").toUpperCase();
  if (rawWeightUnit === "POUND" || rawWeightUnit === "KILOGRAM" || rawWeightUnit === "OTHER") {
    normalized.weightDisplayUnit = rawWeightUnit;
  }
  return normalized;
}

function formatFoundryBrandedWorkoutName(
  rawTitle: string,
  fallback = "Workout",
  maxLen = 63
): string {
  const trimmed = String(rawTitle ?? "").trim();
  if (/^\s*foundry\b/i.test(trimmed)) {
    return trimmed.slice(0, maxLen);
  }
  const clean = trimmed.replace(/^\s*foundry\s*[:·\-—]\s*/i, "").trim() || fallback;
  return `Foundry: ${clean}`.slice(0, maxLen);
}

function normalizeGarminTrainingV2Payload(
  raw: unknown,
  defaultProvider = "Foundry"
): Record<string, unknown> {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const sport = String(obj.sport ?? "RUNNING").toUpperCase();
  const workoutProvider =
    String(obj.workoutProvider ?? defaultProvider).trim() || defaultProvider;
  const workoutSourceId =
    String(obj.workoutSourceId ?? workoutProvider).trim() || workoutProvider;
  const segmentsRaw = Array.isArray(obj.segments) ? obj.segments : [];

  const segments = segmentsRaw.map((seg, segIdx) => {
    const segObj = (seg && typeof seg === "object" ? seg : {}) as Record<string, unknown>;
    const segSport = String(segObj.sport ?? sport).toUpperCase();
    const stepsRaw = Array.isArray(segObj.steps) ? segObj.steps : [];
    return {
      segmentOrder: Number.isFinite(Number(segObj.segmentOrder))
        ? Math.max(1, Math.round(Number(segObj.segmentOrder)))
        : segIdx + 1,
      sport: segSport,
      steps: stepsRaw.map((step, stepIdx) =>
        normalizeWorkoutStepToV2((step ?? {}) as Record<string, unknown>, stepIdx + 1)
      ),
    };
  });

  const normalized: Record<string, unknown> = {
    workoutName: formatFoundryBrandedWorkoutName(
      String(obj.workoutName ?? `${defaultProvider} Run`),
      "Workout",
      63
    ),
    sport,
    workoutProvider,
    workoutSourceId,
    segments,
  };
  if (typeof obj.description === "string" && obj.description.trim()) {
    normalized.description = obj.description.trim();
  }
  return normalized;
}

function stepDistanceToMetersServer(value: number, unit: string): number {
  if (unit === "mi") return value * 1609.344;
  if (unit === "km") return value * 1000;
  return value;
}

function mapServerLeafToGarminStep(
  leaf: Record<string, unknown>,
  stepOrder: number,
  paceZones: Record<string, { fastSecPerKm?: number; slowSecPerKm?: number }> | null,
  cyclingFtpWatts: number | null
): Record<string, unknown> {
  const intensityRaw = String(leaf.intensity ?? "active").toLowerCase();
  const intensity =
    intensityRaw === "warmup"
      ? "WARMUP"
      : intensityRaw === "recovery"
        ? "RECOVERY"
        : intensityRaw === "rest"
          ? "REST"
          : intensityRaw === "cooldown"
            ? "COOLDOWN"
            : "ACTIVE";

  const durTypeRaw = String(leaf.durationType ?? "open").toLowerCase();
  const step: Record<string, unknown> = {
    type: "WorkoutStep",
    stepOrder,
    intensity,
    durationType: "OPEN",
    targetType: "OPEN",
  };
  if (durTypeRaw === "distance") {
    step.durationType = "DISTANCE";
    step.durationValue = Math.max(
      1,
      Math.round(
        stepDistanceToMetersServer(
          Number(leaf.durationValue ?? 1),
          String(leaf.durationUnit ?? "mi")
        )
      )
    );
  } else if (durTypeRaw === "time") {
    step.durationType = "TIME";
    step.durationValue = Math.max(1, Math.round(Number(leaf.durationValue ?? 60)));
  }

  const label = typeof leaf.label === "string" ? leaf.label.trim() : "";
  if (label) step.description = label;

  const target =
    leaf.target && typeof leaf.target === "object"
      ? (leaf.target as Record<string, unknown>)
      : {};
  const targetTypeRaw = String(target.type ?? "open");
  if (targetTypeRaw === "power_range" && target.powerLowWatts && target.powerHighWatts) {
    step.targetType = "POWER";
    step.targetValueLow = Math.min(Number(target.powerLowWatts), Number(target.powerHighWatts));
    step.targetValueHigh = Math.max(Number(target.powerLowWatts), Number(target.powerHighWatts));
  } else if (targetTypeRaw === "power_zone" && target.powerZone) {
    const z = Math.max(1, Math.min(7, Math.round(Number(target.powerZone))));
    if (cyclingFtpWatts && cyclingFtpWatts > 0) {
      const pctBounds: Array<[number, number]> = [
        [0.45, 0.55],
        [0.56, 0.75],
        [0.76, 0.90],
        [0.91, 1.05],
        [1.06, 1.20],
        [1.21, 1.50],
        [1.51, 2.00],
      ];
      const [lo, hi] = pctBounds[z - 1] ?? [0.56, 0.75];
      step.targetType = "POWER";
      step.targetValueLow = Math.round(cyclingFtpWatts * lo);
      step.targetValueHigh = Math.round(cyclingFtpWatts * hi);
    } else {
      step.targetType = "POWER";
      step.targetValue = z;
    }
  } else if (
    targetTypeRaw === "pace_range" &&
    Number(target.fastSecPerKm) > 0 &&
    Number(target.slowSecPerKm) > 0 &&
    intensityRaw !== "recovery" &&
    intensityRaw !== "rest"
  ) {
    const fast = Number(target.fastSecPerKm);
    const slow = Number(target.slowSecPerKm);
    step.targetType = "PACE";
    step.targetValueLow = Number((1000 / Math.max(fast, slow)).toFixed(3));
    step.targetValueHigh = Number((1000 / Math.min(fast, slow)).toFixed(3));
  } else if (
    targetTypeRaw === "pace_zone" &&
    typeof target.paceZone === "string" &&
    paceZones?.[target.paceZone] &&
    intensityRaw !== "recovery" &&
    intensityRaw !== "rest"
  ) {
    const z = paceZones[target.paceZone];
    if (Number(z.fastSecPerKm) > 0 && Number(z.slowSecPerKm) > 0) {
      step.targetType = "PACE";
      step.targetValueLow = Number(
        (1000 / Math.max(Number(z.fastSecPerKm), Number(z.slowSecPerKm))).toFixed(3)
      );
      step.targetValueHigh = Number(
        (1000 / Math.min(Number(z.fastSecPerKm), Number(z.slowSecPerKm))).toFixed(3)
      );
    }
  } else if (targetTypeRaw === "hr_zone" && target.hrZone) {
    step.targetType = "HEART_RATE";
    step.targetValue = Math.max(1, Math.min(5, Math.round(Number(target.hrZone))));
  } else if (targetTypeRaw === "hr_range" && target.hrLowBpm && target.hrHighBpm) {
    step.targetType = "HEART_RATE";
    step.targetValueLow = Math.min(Number(target.hrLowBpm), Number(target.hrHighBpm));
    step.targetValueHigh = Math.max(Number(target.hrLowBpm), Number(target.hrHighBpm));
  }

  return step;
}

function inferServerStrengthCategory(exerciseId: string): string {
  const id = exerciseId.toLowerCase();
  if (id.includes("bench") || id.includes("chest_press")) return "BENCH_PRESS";
  if (id.includes("squat") || id.includes("leg_press") || id.includes("leg_extension") || id.includes("step_up")) return "SQUAT";
  if (id.includes("deadlift") || id.includes("rdl")) return "DEADLIFT";
  if (id.includes("ohp") || id.includes("shoulder_press") || id.includes("arnold") || id.includes("landmine_press")) return "SHOULDER_PRESS";
  if (id.includes("pull_up") || id.includes("chin_up") || id.includes("pulldown")) return "PULL_UP";
  if (id.includes("row") || id.includes("face_pull")) return "ROW";
  if (id.includes("leg_curl") || id.includes("nordic")) return "LEG_CURL";
  if (id.includes("curl")) return "CURL";
  if (id.includes("tricep") || id.includes("skullcrusher") || id.includes("pushdown") || id.includes("dip")) return "TRICEPS_EXTENSION";
  if (id.includes("lunge") || id.includes("split_squat")) return "LUNGE";
  if (id.includes("calf")) return "CALF_RAISE";
  if (id.includes("fly") || id.includes("pec_deck")) return "FLYE";
  if (id.includes("lateral_raise") || id.includes("rear_delt")) return "LATERAL_RAISE";
  if (id.includes("pushup")) return "PUSH_UP";
  if (id.includes("hip_thrust") || id.includes("glute_bridge") || id.includes("swing")) return "HIP_RAISE";
  if (id.includes("plank") || id.includes("hollow_body")) return "PLANK";
  if (id.includes("leg_raise")) return "LEG_RAISE";
  if (id.includes("carry")) return "CARRY";
  if (id.includes("ab_wheel") || id.includes("pallof") || id.includes("crunch")) return "CORE";
  return "TOTAL_BODY";
}

function buildServerStrengthPayloadFromRow(
  row: Record<string, unknown>,
  units: string
): Record<string, unknown> | null {
  const snap =
    row.workout_snapshot && typeof row.workout_snapshot === "object"
      ? (row.workout_snapshot as Record<string, unknown>)
      : null;
  const exercisesRaw = Array.isArray(snap?.exercises) ? snap.exercises : [];
  if (exercisesRaw.length === 0) return null;

  const isLbs = units !== "kg";
  const weightUnit = isLbs ? "POUND" : "KILOGRAM";
  const SUPERSET_TRANSITION_REST_SEC = 15;
  const sortedEx = [...exercisesRaw].sort(
    (a, b) =>
      Number((a as Record<string, unknown>)?.orderIndex ?? 0) -
      Number((b as Record<string, unknown>)?.orderIndex ?? 0)
  );
  const steps: Record<string, unknown>[] = [];
  let order = 1;

  const prepareMember = (rawEx: unknown) => {
    const ex = (rawEx && typeof rawEx === "object" ? rawEx : {}) as Record<string, unknown>;
    const exId = String(ex.exerciseId ?? "exercise");
    const category = inferServerStrengthCategory(exId);
    const label = exId.replace(/^(bb|db|kb|bw|cab|mach)_/, "").replace(/_/g, " ");
    const isTimed = category === "PLANK";
    const restSec = Math.max(30, Math.round(Number(ex.restSec ?? 90)));
    const fallbackReps = Math.max(1, Math.round(Number(ex.targetRepMax ?? ex.targetRepMin ?? 8)));
    const setsRaw = Array.isArray(ex.sets) ? ex.sets : [];
    const sortedSets = [...setsRaw].sort(
      (a, b) =>
        Number((a as Record<string, unknown>)?.setIndex ?? 0) -
        Number((b as Record<string, unknown>)?.setIndex ?? 0)
    );
    const buildSet = (
      s: Record<string, unknown>,
      stepOrder: number,
      intensity: string,
      customLabel = label
    ) => {
      const count = Math.max(1, Math.round(Number(s.reps ?? fallbackReps)));
      const rawW = Number(s.weight ?? 0);
      const step: Record<string, unknown> = {
        type: "WorkoutStep",
        stepOrder,
        intensity,
        description: `${customLabel} · ${isTimed ? `${count}s` : `${count} reps`}`.slice(0, 120),
        durationType: isTimed ? "TIME" : "REPS",
        durationValue: isTimed ? Math.max(5, count) : count,
        targetType: "OPEN",
        exerciseCategory: category,
      };
      if (rawW > 0) {
        step.weightValue = Number((isLbs ? rawW * 0.45359237 : rawW).toFixed(2));
        step.weightDisplayUnit = weightUnit;
      }
      return step;
    };
    const buildRest = (stepOrder: number, sec: number, desc = `Rest · ${label}`) => ({
      type: "WorkoutStep",
      stepOrder,
      intensity: "REST",
      description: desc.slice(0, 120),
      durationType: "TIME",
      durationValue: sec,
      targetType: "OPEN",
    });

    return {
      supersetGroup: typeof ex.supersetGroup === "string" ? ex.supersetGroup.trim() : "",
      label,
      restSec,
      fallbackReps,
      warmups: sortedSets.filter((s) => Boolean((s as Record<string, unknown>)?.isWarmup)) as Array<Record<string, unknown>>,
      working: sortedSets.filter((s) => !Boolean((s as Record<string, unknown>)?.isWarmup)) as Array<Record<string, unknown>>,
      buildSet,
      buildRest,
    };
  };

  let idx = 0;
  while (idx < sortedEx.length) {
    const firstMember = prepareMember(sortedEx[idx]);
    const groupLabel = firstMember.supersetGroup;
    const members = [firstMember];
    if (groupLabel) {
      let nextIdx = idx + 1;
      while (nextIdx < sortedEx.length) {
        const candidate = prepareMember(sortedEx[nextIdx]);
        if (candidate.supersetGroup !== groupLabel) break;
        members.push(candidate);
        nextIdx += 1;
      }
    }
    idx += members.length;

    for (const m of members) {
      for (const ws of m.warmups) {
        steps.push(m.buildSet(ws, order++, "WARMUP", `${m.label} (Warmup)`));
        steps.push(m.buildRest(order++, 45));
      }
    }

    const activeMembers = members.filter((m) => m.working.length > 0);
    if (activeMembers.length === 0) continue;

    if (!groupLabel || activeMembers.length === 1) {
      for (const m of activeMembers) {
        if (m.working.length >= 2) {
          const first = m.working[0];
          const allSame = m.working.every(
            (s) =>
              Math.round(Number(s.reps ?? m.fallbackReps)) ===
                Math.round(Number(first.reps ?? m.fallbackReps)) &&
              Number(s.weight ?? 0) === Number(first.weight ?? 0)
          );
          if (allSame) {
            steps.push({
              type: "WorkoutRepeatStep",
              stepOrder: order++,
              repeatType: "REPEAT_UNTIL_STEPS_CMPLT",
              repeatValue: m.working.length,
              steps: [m.buildSet(first, 1, "ACTIVE"), m.buildRest(2, m.restSec)],
            });
            continue;
          }
        }
        for (const s of m.working) {
          steps.push(m.buildSet(s, order++, "ACTIVE"));
          steps.push(m.buildRest(order++, m.restSec));
        }
      }
      continue;
    }

    const roundRestSec = Math.max(...activeMembers.map((m) => m.restSec));
    const maxSets = Math.max(...activeMembers.map((m) => m.working.length));
    const allSameCount = activeMembers.every((m) => m.working.length === maxSets);
    const allUniform =
      allSameCount &&
      maxSets >= 2 &&
      activeMembers.every((m) => {
        const first = m.working[0];
        return m.working.every(
          (s) =>
            Math.round(Number(s.reps ?? m.fallbackReps)) ===
              Math.round(Number(first.reps ?? m.fallbackReps)) &&
            Number(s.weight ?? 0) === Number(first.weight ?? 0)
        );
      });

    if (allUniform) {
      let innerOrder = 1;
      const innerSteps: Record<string, unknown>[] = [];
      activeMembers.forEach((m, mIdx) => {
        innerSteps.push(
          m.buildSet(m.working[0], innerOrder++, "ACTIVE", `[SS ${groupLabel}${mIdx + 1}] ${m.label}`)
        );
        if (mIdx < activeMembers.length - 1) {
          const nextM = activeMembers[mIdx + 1];
          innerSteps.push(
            m.buildRest(
              innerOrder++,
              SUPERSET_TRANSITION_REST_SEC,
              `Switch -> ${nextM.label} (SS ${groupLabel}${mIdx + 2})`
            )
          );
        } else {
          innerSteps.push(m.buildRest(innerOrder++, roundRestSec, `Rest · Superset ${groupLabel}`));
        }
      });
      steps.push({
        type: "WorkoutRepeatStep",
        stepOrder: order++,
        repeatType: "REPEAT_UNTIL_STEPS_CMPLT",
        repeatValue: maxSets,
        steps: innerSteps,
      });
    } else {
      for (let r = 0; r < maxSets; r++) {
        const roundMembers = activeMembers.filter((m) => r < m.working.length);
        roundMembers.forEach((m, rIdx) => {
          const mNum = activeMembers.indexOf(m) + 1;
          steps.push(
            m.buildSet(m.working[r], order++, "ACTIVE", `[SS ${groupLabel}${mNum}] ${m.label}`)
          );
          if (rIdx < roundMembers.length - 1) {
            const nextM = roundMembers[rIdx + 1];
            const nextNum = activeMembers.indexOf(nextM) + 1;
            steps.push(
              m.buildRest(
                order++,
                SUPERSET_TRANSITION_REST_SEC,
                `Switch -> ${nextM.label} (SS ${groupLabel}${nextNum})`
              )
            );
          } else {
            steps.push(m.buildRest(order++, roundRestSec, `Rest · Superset ${groupLabel}`));
          }
        });
      }
    }
  }

  if (steps.length === 0) return null;
  const rawTitle = String(row.title ?? snap?.title ?? "Lift").trim();
  const payload: Record<string, unknown> = {
    workoutName: formatFoundryBrandedWorkoutName(rawTitle, "Lift", 63),
    sport: "STRENGTH_TRAINING",
    workoutProvider: "Foundry",
    workoutSourceId: "Foundry",
    segments: [{ segmentOrder: 1, sport: "STRENGTH_TRAINING", steps }],
  };
  const notes = typeof row.notes === "string" ? row.notes.trim() : "";
  if (notes) payload.description = notes;
  return payload;
}

function mutateStrengthPayloadSteps(
  payload: Record<string, unknown>,
  opts: { repsToken?: "REPS" | "REPETITIONS"; stripExerciseName?: boolean }
): Record<string, unknown> {
  const mapStep = (raw: unknown): Record<string, unknown> => {
    const s = { ...((raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>) };
    if (s.type === "WorkoutRepeatStep" && Array.isArray(s.steps)) {
      s.steps = s.steps.map(mapStep);
      return s;
    }
    if (opts.repsToken && (s.durationType === "REPS" || s.durationType === "REPETITIONS")) {
      s.durationType = opts.repsToken;
    }
    if (opts.stripExerciseName && "exerciseName" in s) {
      delete s.exerciseName;
    }
    return s;
  };
  const segments = Array.isArray(payload.segments)
    ? payload.segments.map((seg) => {
        const segObj = { ...((seg && typeof seg === "object" ? seg : {}) as Record<string, unknown>) };
        segObj.steps = Array.isArray(segObj.steps) ? segObj.steps.map(mapStep) : [];
        return segObj;
      })
    : [];
  return { ...payload, segments };
}

function buildServerGarminPayloadFromRow(
  row: Record<string, unknown>,
  prefsJson: Record<string, unknown>
): Record<string, unknown> {
  const isBike = String(row.sport ?? "run") === "bike";
  const garminSport = isBike ? "CYCLING" : "RUNNING";
  const paceProfile =
    prefsJson.runningPaceProfile && typeof prefsJson.runningPaceProfile === "object"
      ? (prefsJson.runningPaceProfile as Record<string, unknown>)
      : null;
  const paceZones =
    paceProfile?.zones && typeof paceProfile.zones === "object"
      ? (paceProfile.zones as Record<string, { fastSecPerKm?: number; slowSecPerKm?: number }>)
      : null;
  const cyclingFtpWatts =
    typeof prefsJson.cyclingFtpWatts === "number" && prefsJson.cyclingFtpWatts > 0
      ? Math.round(prefsJson.cyclingFtpWatts)
      : null;

  const nodes = Array.isArray(row.steps) ? row.steps : [];
  const steps: Record<string, unknown>[] = [];
  let order = 1;

  for (const rawNode of nodes) {
    const node = (rawNode && typeof rawNode === "object" ? rawNode : {}) as Record<string, unknown>;
    if (node.kind === "repeat" && Array.isArray(node.steps) && node.steps.length > 0) {
      let inner = 1;
      steps.push({
        type: "WorkoutRepeatStep",
        stepOrder: order++,
        repeatType: "REPEAT_UNTIL_STEPS_CMPLT",
        repeatValue: Math.max(2, Math.round(Number(node.repeatCount ?? 2))),
        steps: node.steps.map((ch) =>
          mapServerLeafToGarminStep(
            (ch && typeof ch === "object" ? ch : {}) as Record<string, unknown>,
            inner++,
            paceZones,
            cyclingFtpWatts
          )
        ),
      });
    } else if (node.kind === "step") {
      steps.push(mapServerLeafToGarminStep(node, order++, paceZones, cyclingFtpWatts));
    }
  }

  const rawTitle = String(row.title ?? (isBike ? "Ride" : "Run")).trim();
  if (steps.length === 0) {
    const fallback: Record<string, unknown> = {
      type: "WorkoutStep",
      stepOrder: 1,
      intensity: "ACTIVE",
      description: rawTitle.slice(0, 63),
      durationType: "OPEN",
      targetType: "OPEN",
    };
    const estDist = Number(row.estimated_distance_meters ?? 0);
    const estDur = Number(row.estimated_duration_sec ?? 0);
    if (estDist > 0) {
      fallback.durationType = "DISTANCE";
      fallback.durationValue = Math.max(1, Math.round(estDist));
    } else if (estDur > 0) {
      fallback.durationType = "TIME";
      fallback.durationValue = Math.max(1, Math.round(estDur));
    }
    steps.push(fallback);
  }

  const payload: Record<string, unknown> = {
    workoutName: formatFoundryBrandedWorkoutName(rawTitle, isBike ? "Ride" : "Run", 63),
    sport: garminSport,
    workoutProvider: "Foundry",
    workoutSourceId: "Foundry",
    segments: [{ segmentOrder: 1, sport: garminSport, steps }],
  };
  const notes = typeof row.notes === "string" ? row.notes.trim() : "";
  if (notes) payload.description = notes;
  return payload;
}

function parseGarminPermissions(permJson: unknown): string[] {
  if (Array.isArray(permJson)) {
    return permJson.map(String);
  }
  if (permJson && typeof permJson === "object") {
    const record = permJson as Record<string, unknown>;
    if (Array.isArray(record.permissions)) {
      return record.permissions.map(String);
    }
    if (Array.isArray(record.userPermissions)) {
      return record.userPermissions.map(String);
    }
  }
  return [];
}

async function ensureFreshGarminToken(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  conn: GarminConnectionRow,
  clientId: string,
  clientSecret: string,
  tokenUrl: string
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (conn.expires_at > nowSec + 120) {
    return conn.access_token;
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
    console.error("[garmin-bridge] token refresh failed", res.status, text);
    throw new Error(`Garmin token refresh failed (${res.status}): ${text}`);
  }

  const refreshed = await res.json();
  const nextExpiresAt =
    nowSec + Math.max(60, Number(refreshed?.expires_in ?? 3600));
  const nextAccessToken = String(refreshed?.access_token ?? "");
  const nextRefreshToken = String(refreshed?.refresh_token ?? conn.refresh_token);

  const { error } = await supabase
    .from("garmin_connections")
    .update({
      access_token: nextAccessToken,
      refresh_token: nextRefreshToken,
      expires_at: nextExpiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);

  if (error) {
    throw new Error(`Failed saving refreshed Garmin token: ${error.message}`);
  }

  return nextAccessToken;
}

function isRestPlaceholderEnduranceRow(row: Record<string, unknown>): boolean {
  const sport = String(row.sport ?? "run");
  if (sport !== "run" && sport !== "bike") return false;
  const title = String(row.title ?? "").trim();
  if (!/^(off|rest|rest\s+day|none)$/i.test(title)) return false;
  const steps = Array.isArray(row.steps) ? row.steps : [];
  if (steps.length > 0) return false;
  if (Number(row.estimated_distance_meters ?? 0) > 0) return false;
  if (Number(row.estimated_duration_sec ?? 0) > 0) return false;
  return true;
}

function isRateLimitError(err: unknown): boolean {
  if (err && typeof err === "object" && "status" in err && Number((err as { status?: number }).status) === 429) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return msg.includes("(429)") || msg.toLowerCase().includes("too many request");
}

function extractGarminScheduleId(scheduleRes: Response, rawText: string): string | null {
  const trimmed = rawText.trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "number" && Number.isFinite(parsed) && parsed > 0) {
        return String(parsed);
      }
      if (typeof parsed === "string" && parsed.trim()) {
        return parsed.trim();
      }
      if (parsed && typeof parsed === "object") {
        const obj = parsed as Record<string, unknown>;
        const candidate =
          obj.scheduleId ?? obj.workoutScheduleId ?? obj.calendarId ?? obj.id;
        if (candidate != null && String(candidate).trim()) {
          return String(candidate).trim();
        }
      }
    } catch {
      if (/^\d+$/.test(trimmed)) return trimmed;
    }
  }
  const loc = scheduleRes.headers.get("location");
  if (loc) {
    const match = loc.match(/\/([^/?#]+)\/?$/);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

async function unscheduleOnGarmin(
  freshToken: string,
  trainingApiBase: string,
  scheduleId?: string | null,
  workoutId?: string | null
): Promise<void> {
  if (scheduleId) {
    try {
      const encodedId = encodeURIComponent(String(scheduleId));
      let schedRes = await fetch(
        `${trainingApiBase}/schedule/${encodedId}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${freshToken}` },
        }
      );
      if (
        !schedRes.ok &&
        schedRes.status !== 204 &&
        (schedRes.status === 404 || schedRes.status === 405)
      ) {
        schedRes = await fetch(
          `${trainingApiBase}/workout/schedule/${encodedId}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${freshToken}` },
          }
        );
      }
      if (!schedRes.ok && schedRes.status !== 204 && schedRes.status !== 404) {
        console.warn("[garmin-bridge] schedule delete non-2xx", schedRes.status, scheduleId);
      }
    } catch (err) {
      console.warn("[garmin-bridge] schedule delete failed", scheduleId, err);
    }
  }
  if (workoutId) {
    try {
      const encodedWid = encodeURIComponent(String(workoutId));
      let wkRes = await fetch(
        `${trainingApiBase}/workout/v2/${encodedWid}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${freshToken}` },
        }
      );
      if (!wkRes.ok && wkRes.status !== 204) {
        wkRes = await fetch(
          `${trainingApiBase}/workout/${encodedWid}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${freshToken}` },
          }
        );
      }
      if (!wkRes.ok && wkRes.status !== 204 && wkRes.status !== 404) {
        console.warn("[garmin-bridge] workout delete non-2xx", wkRes.status, workoutId);
      }
    } catch (err) {
      console.warn("[garmin-bridge] workout delete failed", workoutId, err);
    }
  }
}

async function uploadAndScheduleOnGarmin(
  freshToken: string,
  trainingApiBase: string,
  scheduledDate: string,
  rawPayload: unknown,
  existingScheduleId?: string | null,
  existingWorkoutId?: string | null,
  providedSyncHash?: string | null
): Promise<SyncUploadResult> {
  if (existingScheduleId || existingWorkoutId) {
    await unscheduleOnGarmin(
      freshToken,
      trainingApiBase,
      existingScheduleId,
      existingWorkoutId
    );
  }

  const normalizedPayload = normalizeGarminTrainingV2Payload(rawPayload, "Foundry");
  const postWorkoutV2 = async (bodyObj: Record<string, unknown>) =>
    fetch(`${trainingApiBase}/workout/v2`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${freshToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(bodyObj),
    });

  let createRes = await postWorkoutV2(normalizedPayload);
  let lastErrorText = "";

  // Strength dialect resilience: retry REPETITIONS and/or category-only on 400 validation errors
  if (!createRes.ok && createRes.status === 400 && normalizedPayload.sport === "STRENGTH_TRAINING") {
    lastErrorText = await createRes.text();
    console.warn("[garmin-bridge] strength attempt 1 failed (400), retrying fallbacks", lastErrorText);
    const fallbacks: Array<{ repsToken?: "REPS" | "REPETITIONS"; stripExerciseName?: boolean }> = [
      { repsToken: "REPETITIONS" },
      { repsToken: "REPS", stripExerciseName: true },
      { repsToken: "REPETITIONS", stripExerciseName: true },
    ];
    for (const fb of fallbacks) {
      const candidate = mutateStrengthPayloadSteps(normalizedPayload, fb);
      const retryRes = await postWorkoutV2(candidate);
      if (retryRes.ok) {
        createRes = retryRes;
        lastErrorText = "";
        break;
      }
      lastErrorText = await retryRes.text();
      console.warn("[garmin-bridge] strength fallback failed", fb, retryRes.status, lastErrorText);
      if (retryRes.status !== 400) {
        createRes = retryRes;
        break;
      }
    }
  }

  if (!createRes.ok) {
    const text = lastErrorText || (await createRes.text());
    console.error("[garmin-bridge] workout upload failed", createRes.status, text);
    const is429 = createRes.status === 429;
    const hint = is429
      ? " Garmin rate limit reached (200 requests/hour). Auto-sync will pause briefly until Garmin's hourly window resets."
      : createRes.status === 403
        ? " Confirm Workouts/Training permission is enabled in Garmin Connect (try Disconnect -> Connect with Garmin in Settings)."
        : "";
    const err = new Error(
      `Garmin workout upload failed (${createRes.status}): ${text}${hint}`
    ) as Error & { status?: number };
    err.status = is429 ? 429 : createRes.status >= 400 && createRes.status < 500 ? 400 : 502;
    throw err;
  }

  const createdWorkout = await createRes.json();
  const garminWorkoutId = createdWorkout?.workoutId
    ? String(createdWorkout.workoutId)
    : null;

  if (!garminWorkoutId) {
    console.error("[garmin-bridge] workout upload missing workoutId", createdWorkout);
    const err = new Error(
      "Garmin workout upload succeeded but returned no workoutId"
    ) as Error & { status?: number };
    err.status = 502;
    throw err;
  }

  const scheduleWorkoutId = /^\d+$/.test(garminWorkoutId)
    ? Number(garminWorkoutId)
    : garminWorkoutId;
  const scheduleBody = JSON.stringify({
    workoutId: scheduleWorkoutId,
    date: scheduledDate,
  });

  let scheduleRes = await fetch(`${trainingApiBase}/schedule`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${freshToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: scheduleBody,
  });

  if (scheduleRes.status === 404) {
    scheduleRes = await fetch(`${trainingApiBase}/schedule/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${freshToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: scheduleBody,
    });
  }

  if (!scheduleRes.ok) {
    const text = await scheduleRes.text();
    console.error("[garmin-bridge] schedule failed", scheduleRes.status, text);
    const is429 = scheduleRes.status === 429;
    if (!is429) {
      await unscheduleOnGarmin(freshToken, trainingApiBase, null, garminWorkoutId);
    }
    const hint = is429
      ? " Garmin rate limit reached (200 requests/hour). Auto-sync will pause briefly until Garmin's hourly window resets."
      : scheduleRes.status === 403
        ? " Confirm Workouts/Training permission is enabled in Garmin Connect (try Disconnect -> Connect with Garmin in Settings)."
        : "";
    const err = new Error(
      `Garmin calendar schedule failed (${scheduleRes.status}): ${text}${hint}`
    ) as Error & { status?: number };
    err.status = is429 ? 429 : scheduleRes.status >= 400 && scheduleRes.status < 500 ? 400 : 502;
    throw err;
  }

  const scheduleText = await scheduleRes.text();
  const garminScheduleId = extractGarminScheduleId(scheduleRes, scheduleText);
  const garminSyncedHash =
    providedSyncHash?.trim() || computeGarminSyncHash(scheduledDate, normalizedPayload);

  return { garminWorkoutId, garminScheduleId, garminSyncedHash };
}

async function persistPlannedWorkoutGarminState(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  plannedWorkoutId: string,
  state: {
    garmin_workout_id: string | null;
    garmin_schedule_id: string | null;
    garmin_synced_hash: string | null;
  }
): Promise<void> {
  const updatedAt = new Date().toISOString();
  const { error } = await supabase
    .from("planned_workouts")
    .update({ ...state, updated_at: updatedAt })
    .eq("id", plannedWorkoutId)
    .eq("user_id", userId);

  if (error && isMissingColumnError(error)) {
    await supabase
      .from("planned_workouts")
      .update({
        garmin_workout_id: state.garmin_workout_id,
        garmin_schedule_id: state.garmin_schedule_id,
        updated_at: updatedAt,
      })
      .eq("id", plannedWorkoutId)
      .eq("user_id", userId);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const clientId = Deno.env.get("GARMIN_CLIENT_ID") ?? "";
    const clientSecret = Deno.env.get("GARMIN_CLIENT_SECRET") ?? "";
    const configured = Boolean(clientId && clientSecret);

    const authUrl =
      Deno.env.get("GARMIN_AUTH_URL") ?? "https://connect.garmin.com/oauth2Confirm";
    const tokenUrl =
      Deno.env.get("GARMIN_TOKEN_URL") ??
      "https://diauth.garmin.com/di-oauth2-service/oauth/token";
    const wellnessApiBase = (
      Deno.env.get("GARMIN_WELLNESS_API_BASE") ??
      "https://apis.garmin.com/wellness-api/rest"
    ).replace(/\/+$/, "");
    const trainingApiBase = (
      Deno.env.get("GARMIN_TRAINING_API_BASE") ??
      "https://apis.garmin.com/training-api"
    ).replace(/\/+$/, "");

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action ?? "");

    // Internal nightly pg_cron roll-forward handler
    const providedCronSecret = req.headers.get("x-garmin-cron-secret") ?? "";
    if (providedCronSecret || action === "cron_sync_all") {
      if (!providedCronSecret) {
        return jsonResponse({ error: "Missing cron secret" }, 401);
      }
      const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      if (!supabaseUrl || !serviceRoleKey) {
        return jsonResponse({ error: "Server configuration missing" }, 500);
      }
      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: secretRow, error: secErr } = await admin
        .from("garmin_internal_cron_secrets")
        .select("secret")
        .eq("id", "default")
        .maybeSingle();

      if (secErr || !secretRow?.secret || !constantTimeEqual(providedCronSecret, String(secretRow.secret))) {
        return jsonResponse({ error: "Forbidden" }, 403);
      }
      if (!configured) {
        return jsonResponse({ ok: false, error: "Garmin credentials not configured" }, 400);
      }

      const days = Math.max(1, Math.min(7, Number(payload?.days ?? 4)));
      const { data: conns, error: connsErr } = await admin
        .from("garmin_connections")
        .select("*");
      if (connsErr) throw connsErr;

      let usersChecked = 0;
      let pushedCount = 0;
      let unscheduledCount = 0;
      const errors: string[] = [];

      for (const rawConn of conns ?? []) {
        const conn = rawConn as GarminConnectionRow;
        usersChecked += 1;
        try {
          if (!(await hasActiveSyncPassOrEarlyAccess(admin, conn.user_id))) continue;
          const { data: settingsRow } = await admin
            .from("user_settings")
            .select("units, garmin_auto_sync, preferences_json")
            .eq("user_id", conn.user_id)
            .maybeSingle();

          const userUnits = String(settingsRow?.units ?? "lbs");

          const prefsJson =
            settingsRow?.preferences_json && typeof settingsRow.preferences_json === "object"
              ? (settingsRow.preferences_json as Record<string, unknown>)
              : {};
          const autoSyncEnabled =
            typeof settingsRow?.garmin_auto_sync === "boolean"
              ? settingsRow.garmin_auto_sync
              : prefsJson.garminAutoSync !== false;

          if (!autoSyncEnabled) continue;

          const tz = String(conn.timezone || "America/Indiana/Indianapolis");
          const todayStr = getLocalTodayIso(tz);
          const endDateStr = addDaysToIsoDate(todayStr, days - 1);

          const { data: pwRows, error: pwErr } = await admin
            .from("planned_workouts")
            .select("*")
            .eq("user_id", conn.user_id);
          if (pwErr) throw pwErr;

          const toPush: Array<{
            row: Record<string, unknown>;
            payload: Record<string, unknown>;
            hash: string;
          }> = [];
          const toUnschedule: Array<Record<string, unknown>> = [];
          const strengthWinnerByKey = new Map<string, Record<string, unknown>>();

          for (const rawRow of pwRows ?? []) {
            const row = rawRow as Record<string, unknown>;
            const schedDate = String(row.scheduled_date ?? "").slice(0, 10);
            const status = String(row.status ?? "planned");
            const sport = String(row.sport ?? "run");
            const isSynced = Boolean(row.garmin_workout_id || row.garmin_schedule_id);
            const isRestPlaceholder = isRestPlaceholderEnduranceRow(row);

            if (isSynced && (status === "skipped" || schedDate > endDateStr || isRestPlaceholder)) {
              toUnschedule.push(row);
              continue;
            }
            if (
              !isRestPlaceholder &&
              status === "planned" &&
              (sport === "run" || sport === "bike" || sport === "strength") &&
              schedDate >= todayStr &&
              schedDate <= endDateStr
            ) {
              if (sport === "strength") {
                const key = `${schedDate}::${sport}::${String(row.strength_day_key || row.title || "").trim().toLowerCase()}`;
                const existingWinner = strengthWinnerByKey.get(key);
                if (existingWinner) {
                  const rowTs = Date.parse(String(row.updated_at ?? "")) || 0;
                  const winTs = Date.parse(String(existingWinner.updated_at ?? "")) || 0;
                  if (rowTs > winTs) {
                    if (existingWinner.garmin_workout_id || existingWinner.garmin_schedule_id) {
                      toUnschedule.push(existingWinner);
                    }
                    strengthWinnerByKey.set(key, row);
                  } else if (isSynced) {
                    toUnschedule.push(row);
                  }
                } else {
                  strengthWinnerByKey.set(key, row);
                }
                continue;
              }
              if (isSynced) continue;
              const built = buildServerGarminPayloadFromRow(row, prefsJson);
              const hash = computeGarminSyncHash(schedDate, built);
              toPush.push({ row, payload: built, hash });
            }
          }

          for (const row of strengthWinnerByKey.values()) {
            const isSynced = Boolean(row.garmin_workout_id || row.garmin_schedule_id);
            if (isSynced) continue;
            const schedDate = String(row.scheduled_date ?? "").slice(0, 10);
            const built = buildServerStrengthPayloadFromRow(row, userUnits);
            if (!built) continue;
            const hash = computeGarminSyncHash(schedDate, built);
            toPush.push({ row, payload: built, hash });
          }

          if (toPush.length === 0 && toUnschedule.length === 0) continue;

          const freshToken = await ensureFreshGarminToken(
            admin,
            conn.user_id,
            conn,
            clientId,
            clientSecret,
            tokenUrl
          );

          for (const row of toUnschedule) {
            await unscheduleOnGarmin(
              freshToken,
              trainingApiBase,
              row.garmin_schedule_id ? String(row.garmin_schedule_id) : null,
              row.garmin_workout_id ? String(row.garmin_workout_id) : null
            );
            await persistPlannedWorkoutGarminState(admin, conn.user_id, String(row.id), {
              garmin_workout_id: null,
              garmin_schedule_id: null,
              garmin_synced_hash: null,
            });
            unscheduledCount += 1;
          }

          for (const item of toPush) {
            const schedDate = String(item.row.scheduled_date ?? "").slice(0, 10);
            try {
              const res = await uploadAndScheduleOnGarmin(
                freshToken,
                trainingApiBase,
                schedDate,
                item.payload,
                item.row.garmin_schedule_id ? String(item.row.garmin_schedule_id) : null,
                item.row.garmin_workout_id ? String(item.row.garmin_workout_id) : null,
                item.hash
              );
              await persistPlannedWorkoutGarminState(admin, conn.user_id, String(item.row.id), {
                garmin_workout_id: res.garminWorkoutId,
                garmin_schedule_id: res.garminScheduleId,
                garmin_synced_hash: res.garminSyncedHash,
              });
              pushedCount += 1;
            } catch (pushErr) {
              if (isRateLimitError(pushErr)) {
                errors.push(`${conn.user_id}: rate limited (429), stopped batch`);
                break;
              }
              throw pushErr;
            }
          }
        } catch (userErr) {
          const msg = userErr instanceof Error ? userErr.message : String(userErr);
          console.error("[garmin-bridge] cron user sync failed", conn.user_id, msg);
          errors.push(`${conn.user_id}: ${msg}`);
        }
      }

      return jsonResponse({
        ok: true,
        usersChecked,
        pushedCount,
        unscheduledCount,
        errors,
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const token = authHeader.replace("Bearer ", "").trim();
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

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Server configuration missing" }, 500);
    }
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (action === "get_status") {
      const { data: conn, error } = await admin
        .from("garmin_connections")
        .select("garmin_user_id, permissions, connected_at")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error && !isMissingRelationError(error)) {
        throw error;
      }

      const permissions = Array.isArray(conn?.permissions)
        ? conn.permissions.map(String)
        : [];

      return jsonResponse({
        configured,
        connected: Boolean(conn),
        garminUserId: conn?.garmin_user_id || null,
        permissions,
        connectedAt: conn?.connected_at ?? null,
      });
    }

    if (action === "get_recent_runs" || action === "get_recent_activities") {
      if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
        return jsonResponse(
          { error: "Cloud & Watch Sync Pass required for Garmin sync.", requiresSyncPass: true },
          402
        );
      }
      const days = Math.max(1, Math.min(90, Number(payload?.days ?? 30)));
      const cutoffSec = Math.floor(Date.now() / 1000) - days * 86400;
      const { data, error } = await admin
        .from("garmin_activities")
        .select(
          "garmin_activity_id, activity_type, name, start_time_sec, duration_sec, distance_meters, average_hr, max_hr, elevation_gain_meters, raw_summary"
        )
        .eq("user_id", user.id)
        .gte("start_time_sec", cutoffSec)
        .order("start_time_sec", { ascending: false });

      if (error) {
        if (isMissingRelationError(error)) {
          return jsonResponse({ runs: [] });
        }
        throw error;
      }

      return jsonResponse({ runs: data ?? [] });
    }

    if (!configured) {
      return jsonResponse(
        {
          error:
            "Garmin secrets not configured yet. Set GARMIN_CLIENT_ID and GARMIN_CLIENT_SECRET in Supabase Edge Function Secrets.",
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

      const { verifier, challenge } = await generatePkcePair();
      const state = generateState();

      const { error: stateErr } = await admin
        .from("garmin_oauth_states")
        .insert({
          state,
          user_id: user.id,
          code_verifier: verifier,
          redirect_uri: redirectUri,
        });

      if (stateErr) throw stateErr;

      const url = new URL(authUrl);
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      url.searchParams.set("state", state);

      return jsonResponse({ url: url.toString() });
    }

    if (action === "exchange_code") {
      const code = String(payload?.code ?? "").trim();
      const state = String(payload?.state ?? "").trim();
      if (!code || !state) {
        return jsonResponse({ error: "OAuth code and state are required" }, 400);
      }

      const { data: stateRow, error: stateErr } = await admin
        .from("garmin_oauth_states")
        .select("state, user_id, code_verifier, redirect_uri, created_at")
        .eq("state", state)
        .eq("user_id", user.id)
        .maybeSingle();

      if (stateErr) throw stateErr;
      if (!stateRow) {
        return jsonResponse(
          { error: "Garmin OAuth state expired or invalid. Please try again." },
          400
        );
      }

      await admin
        .from("garmin_oauth_states")
        .delete()
        .eq("state", state)
        .eq("user_id", user.id);

      const createdAtMs = new Date(stateRow.created_at).getTime();
      if (!Number.isFinite(createdAtMs) || Date.now() - createdAtMs > OAUTH_STATE_TTL_MS) {
        return jsonResponse(
          { error: "Garmin authorization window expired. Please try connecting again." },
          400
        );
      }

      const form = new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        code,
        code_verifier: stateRow.code_verifier,
        redirect_uri: stateRow.redirect_uri,
      });

      const tokenRes = await fetch(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });

      if (!tokenRes.ok) {
        const text = await tokenRes.text();
        console.error("[garmin-bridge] token exchange failed", tokenRes.status, text);
        return jsonResponse(
          { error: `Garmin token exchange failed (${tokenRes.status}): ${text}` },
          400
        );
      }

      const tokenData = await tokenRes.json();
      const accessToken = String(tokenData?.access_token ?? "");
      const refreshToken = String(tokenData?.refresh_token ?? "");
      const nowSec = Math.floor(Date.now() / 1000);
      const expiresAt = nowSec + Math.max(60, Number(tokenData?.expires_in ?? 3600));

      let garminUserId = "";
      try {
        const uidRes = await fetch(`${wellnessApiBase}/user/id`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (uidRes.ok) {
          const uidJson = await uidRes.json();
          garminUserId = String(uidJson?.userId ?? "");
        }
      } catch {
        // Non-fatal
      }

      let permissions: string[] = [];
      try {
        const permRes = await fetch(`${wellnessApiBase}/user/permissions`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (permRes.ok) {
          const permJson = await permRes.json();
          permissions = parseGarminPermissions(permJson);
        }
      } catch {
        // Non-fatal
      }

      const nowIso = new Date().toISOString();
      const { error: upsertErr } = await admin.from("garmin_connections").upsert({
        user_id: user.id,
        garmin_user_id: garminUserId,
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
        permissions,
        connected_at: nowIso,
        updated_at: nowIso,
      });

      if (upsertErr) throw upsertErr;

      return jsonResponse({
        configured: true,
        connected: true,
        garminUserId: garminUserId || null,
        permissions,
        connectedAt: nowIso,
      });
    }

    const { data: conn, error: connErr } = await admin
      .from("garmin_connections")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (connErr) throw connErr;
    if (!conn) {
      return jsonResponse({ error: "Garmin Connect is not linked yet" }, 400);
    }

    const typedConn = conn as GarminConnectionRow;

    if (action === "disconnect") {
      try {
        const freshToken = await ensureFreshGarminToken(
          admin,
          user.id,
          typedConn,
          clientId,
          clientSecret,
          tokenUrl
        );
        await fetch(`${wellnessApiBase}/user/registration`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${freshToken}` },
        });
      } catch {
        // Never block local disconnection on remote deregistration failures
      }

      await admin.from("garmin_connections").delete().eq("user_id", user.id);
      await admin.from("garmin_oauth_states").delete().eq("user_id", user.id);

      return jsonResponse({
        configured: true,
        connected: false,
        garminUserId: null,
        permissions: [],
        connectedAt: null,
      });
    }

    if (action === "unschedule_workout") {
      const plannedWorkoutId = payload?.plannedWorkoutId
        ? String(payload.plannedWorkoutId).trim()
        : "";
      const garminScheduleId = payload?.garminScheduleId
        ? String(payload.garminScheduleId).trim()
        : null;
      const garminWorkoutId = payload?.garminWorkoutId
        ? String(payload.garminWorkoutId).trim()
        : null;

      const freshToken = await ensureFreshGarminToken(
        admin,
        user.id,
        typedConn,
        clientId,
        clientSecret,
        tokenUrl
      );

      await unscheduleOnGarmin(
        freshToken,
        trainingApiBase,
        garminScheduleId,
        garminWorkoutId
      );

      if (plannedWorkoutId) {
        await persistPlannedWorkoutGarminState(admin, user.id, plannedWorkoutId, {
          garmin_workout_id: null,
          garmin_schedule_id: null,
          garmin_synced_hash: null,
        });
      }

      return jsonResponse({ unscheduled: true });
    }

    if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
      return jsonResponse(
        { error: "Cloud & Watch Sync Pass required for Garmin workout sync.", requiresSyncPass: true },
        402
      );
    }

    if (action === "sync_window") {
      const rawItems = Array.isArray(payload?.items) ? payload.items : [];
      const rawUnschedules = Array.isArray(payload?.unschedules) ? payload.unschedules : [];
      const timezone = typeof payload?.timezone === "string" ? payload.timezone.trim() : "";

      if (timezone) {
        const { error: tzErr } = await admin
          .from("garmin_connections")
          .update({ timezone, updated_at: new Date().toISOString() })
          .eq("user_id", user.id);
        if (tzErr && !isMissingColumnError(tzErr)) {
          console.error("[garmin-bridge] timezone update warning", tzErr.message);
        }
      }

      if (rawItems.length === 0 && rawUnschedules.length === 0) {
        return jsonResponse({ synced: true, results: [], unscheduledIds: [] });
      }

      const freshToken = await ensureFreshGarminToken(
        admin,
        user.id,
        typedConn,
        clientId,
        clientSecret,
        tokenUrl
      );

      const unscheduledIds: string[] = [];
      let rateLimited = false;
      for (const rawU of rawUnschedules.slice(0, MAX_SYNC_WINDOW_ITEMS)) {
        const u = (rawU && typeof rawU === "object" ? rawU : {}) as Record<string, unknown>;
        const pwId = u.plannedWorkoutId ? String(u.plannedWorkoutId).trim() : "";
        try {
          await unscheduleOnGarmin(
            freshToken,
            trainingApiBase,
            u.garminScheduleId ? String(u.garminScheduleId) : null,
            u.garminWorkoutId ? String(u.garminWorkoutId) : null
          );
          if (pwId) {
            await persistPlannedWorkoutGarminState(admin, user.id, pwId, {
              garmin_workout_id: null,
              garmin_schedule_id: null,
              garmin_synced_hash: null,
            });
            unscheduledIds.push(pwId);
          }
        } catch (uErr) {
          if (isRateLimitError(uErr)) {
            rateLimited = true;
            break;
          }
        }
      }

      const results: Array<{
        plannedWorkoutId: string;
        garminWorkoutId: string | null;
        garminScheduleId: string | null;
        garminSyncedHash: string | null;
        error?: string;
      }> = [];

      if (!rateLimited) {
        for (const rawItem of rawItems.slice(0, MAX_SYNC_WINDOW_ITEMS)) {
          const item = (rawItem && typeof rawItem === "object" ? rawItem : {}) as Record<string, unknown>;
          const pwId = String(item.plannedWorkoutId ?? "").trim();
          const scheduledDate = String(item.scheduledDate ?? "").trim();
          if (!pwId || !scheduledDate || !item.workoutPayload) continue;
          try {
            const uploaded = await uploadAndScheduleOnGarmin(
              freshToken,
              trainingApiBase,
              scheduledDate,
              item.workoutPayload,
              item.existingGarminScheduleId ? String(item.existingGarminScheduleId) : null,
              item.existingGarminWorkoutId ? String(item.existingGarminWorkoutId) : null,
              item.syncHash ? String(item.syncHash) : null
            );
            await persistPlannedWorkoutGarminState(admin, user.id, pwId, {
              garmin_workout_id: uploaded.garminWorkoutId,
              garmin_schedule_id: uploaded.garminScheduleId,
              garmin_synced_hash: uploaded.garminSyncedHash,
            });
            results.push({
              plannedWorkoutId: pwId,
              garminWorkoutId: uploaded.garminWorkoutId,
              garminScheduleId: uploaded.garminScheduleId,
              garminSyncedHash: uploaded.garminSyncedHash,
            });
          } catch (itemErr) {
            const msg = itemErr instanceof Error ? itemErr.message : String(itemErr);
            results.push({
              plannedWorkoutId: pwId,
              garminWorkoutId: null,
              garminScheduleId: null,
              garminSyncedHash: null,
              error: msg,
            });
            if (isRateLimitError(itemErr)) {
              rateLimited = true;
              break;
            }
          }
        }
      }

      return jsonResponse({
        synced: !rateLimited,
        rateLimited,
        ...(rateLimited ? { retryAfterSec: 1800 } : {}),
        results,
        unscheduledIds,
      });
    }

    if (action === "push_workout") {
      const plannedWorkoutId = String(payload?.plannedWorkoutId ?? "").trim();
      const scheduledDate = String(payload?.scheduledDate ?? "").trim();
      const workoutPayload = payload?.workoutPayload;
      const existingGarminScheduleId = payload?.existingGarminScheduleId
        ? String(payload.existingGarminScheduleId)
        : null;
      const existingGarminWorkoutId = payload?.existingGarminWorkoutId
        ? String(payload.existingGarminWorkoutId)
        : null;
      const syncHash = payload?.syncHash ? String(payload.syncHash) : null;

      if (!plannedWorkoutId || !scheduledDate || !workoutPayload) {
        return jsonResponse(
          { error: "plannedWorkoutId, scheduledDate, and workoutPayload are required" },
          400
        );
      }

      const freshToken = await ensureFreshGarminToken(
        admin,
        user.id,
        typedConn,
        clientId,
        clientSecret,
        tokenUrl
      );

      const uploaded = await uploadAndScheduleOnGarmin(
        freshToken,
        trainingApiBase,
        scheduledDate,
        workoutPayload,
        existingGarminScheduleId,
        existingGarminWorkoutId,
        syncHash
      );

      await persistPlannedWorkoutGarminState(admin, user.id, plannedWorkoutId, {
        garmin_workout_id: uploaded.garminWorkoutId,
        garmin_schedule_id: uploaded.garminScheduleId,
        garmin_synced_hash: uploaded.garminSyncedHash,
      });

      return jsonResponse({
        synced: true,
        garminWorkoutId: uploaded.garminWorkoutId,
        garminScheduleId: uploaded.garminScheduleId,
        garminSyncedHash: uploaded.garminSyncedHash,
      });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    const status =
      err && typeof err === "object" && "status" in err && Number((err as { status?: number }).status)
        ? Number((err as { status?: number }).status)
        : 500;
    console.error("[garmin-bridge] unhandled error", err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Garmin bridge error" },
      status
    );
  }
});
