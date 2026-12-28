import { Decoder, Profile, Stream } from '@garmin/fitsdk';
import type {
  GymProfileId,
  SplitId,
  Units,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';
import {
  FIT_EXERCISE_CATEGORY,
  FOUNDRY_TO_FIT_EXERCISE,
} from './stravaFitMapping';

const KG_TO_LBS = 1 / 0.45359237;

const FIT_CATEGORY_ID_TO_KEY: Record<number, string> = {};
for (const [key, id] of Object.entries(FIT_EXERCISE_CATEGORY)) {
  if (id !== FIT_EXERCISE_CATEGORY.unknown) {
    FIT_CATEGORY_ID_TO_KEY[id] = key;
  }
}

const FIT_CATEGORY_SNAKE_TO_ID: Record<string, number> = {
  BENCH_PRESS: FIT_EXERCISE_CATEGORY.benchPress,
  CALF_RAISE: FIT_EXERCISE_CATEGORY.calfRaise,
  CARDIO: FIT_EXERCISE_CATEGORY.cardio,
  CARRY: FIT_EXERCISE_CATEGORY.carry,
  CHOP: FIT_EXERCISE_CATEGORY.chop,
  CORE: FIT_EXERCISE_CATEGORY.core,
  CRUNCH: FIT_EXERCISE_CATEGORY.crunch,
  CURL: FIT_EXERCISE_CATEGORY.curl,
  DEADLIFT: FIT_EXERCISE_CATEGORY.deadlift,
  FLYE: FIT_EXERCISE_CATEGORY.flye,
  HIP_RAISE: FIT_EXERCISE_CATEGORY.hipRaise,
  HIP_STABILITY: FIT_EXERCISE_CATEGORY.hipStability,
  HIP_SWING: FIT_EXERCISE_CATEGORY.hipSwing,
  HYPEREXTENSION: FIT_EXERCISE_CATEGORY.hyperextension,
  LATERAL_RAISE: FIT_EXERCISE_CATEGORY.lateralRaise,
  LEG_CURL: FIT_EXERCISE_CATEGORY.legCurl,
  LEG_RAISE: FIT_EXERCISE_CATEGORY.legRaise,
  LUNGE: FIT_EXERCISE_CATEGORY.lunge,
  OLYMPIC_LIFT: FIT_EXERCISE_CATEGORY.olympicLift,
  PLANK: FIT_EXERCISE_CATEGORY.plank,
  PLYO: FIT_EXERCISE_CATEGORY.plyo,
  PULL_UP: FIT_EXERCISE_CATEGORY.pullUp,
  PUSH_UP: FIT_EXERCISE_CATEGORY.pushUp,
  ROW: FIT_EXERCISE_CATEGORY.row,
  SHOULDER_PRESS: FIT_EXERCISE_CATEGORY.shoulderPress,
  SHOULDER_STABILITY: FIT_EXERCISE_CATEGORY.shoulderStability,
  SHRUG: FIT_EXERCISE_CATEGORY.shrug,
  SIT_UP: FIT_EXERCISE_CATEGORY.sitUp,
  SQUAT: FIT_EXERCISE_CATEGORY.squat,
  TOTAL_BODY: FIT_EXERCISE_CATEGORY.totalBody,
  TRICEPS_EXTENSION: FIT_EXERCISE_CATEGORY.tricepsExtension,
  WARM_UP: FIT_EXERCISE_CATEGORY.warmUp,
};

/**
 * Preferred canonical Foundry exercise IDs when multiple exercises share a FIT
 * (category, categorySubtype) pair (preferring primary strength lifts over PT/mobility aliases).
 */
const CANONICAL_FIT_PAIR_PREFERRED: string[] = [
  'leg_press',
  'seated_cable_row',
  'bb_bent_row',
  'seated_leg_curl',
  'lying_leg_curl',
  'cable_tricep_pushdown',
  'band_tricep_pushdown',
  'lat_pulldown',
  'cable_chest_fly',
  'cable_pallof_press',
  'trap_bar_farmers_carry',
  'bb_bench_press',
  'bb_back_squat',
  'bb_conventional_dl',
  'bb_ohp',
  'pull_up',
  'bb_curl',
  'db_reverse_lunge',
  'standing_bb_calf_raise',
  'seated_db_calf_raise',
  'single_leg_db_rdl',
  'db_alternating_curl',
  'weighted_plank',
  'ab_wheel_rollout',
  'hip_abduction_machine',
  'cable_face_pull',
  'db_rear_delt_fly',
  'mob_worlds_greatest',
  'neck_flexion_plate',
];

const CATEGORY_FALLBACK_EXERCISE_ID: Record<number, string> = {
  [FIT_EXERCISE_CATEGORY.benchPress]: 'bb_bench_press',
  [FIT_EXERCISE_CATEGORY.squat]: 'bb_back_squat',
  [FIT_EXERCISE_CATEGORY.deadlift]: 'bb_conventional_dl',
  [FIT_EXERCISE_CATEGORY.shoulderPress]: 'bb_ohp',
  [FIT_EXERCISE_CATEGORY.pullUp]: 'pull_up',
  [FIT_EXERCISE_CATEGORY.row]: 'bb_bent_row',
  [FIT_EXERCISE_CATEGORY.curl]: 'bb_curl',
  [FIT_EXERCISE_CATEGORY.tricepsExtension]: 'cable_tricep_pushdown',
  [FIT_EXERCISE_CATEGORY.lunge]: 'db_reverse_lunge',
  [FIT_EXERCISE_CATEGORY.calfRaise]: 'standing_bb_calf_raise',
  [FIT_EXERCISE_CATEGORY.legCurl]: 'seated_leg_curl',
  [FIT_EXERCISE_CATEGORY.hipRaise]: 'bb_hip_thrust',
  [FIT_EXERCISE_CATEGORY.hipStability]: 'hip_abduction_machine',
  [FIT_EXERCISE_CATEGORY.hipSwing]: 'kb_swing',
  [FIT_EXERCISE_CATEGORY.lateralRaise]: 'db_lateral_raise',
  [FIT_EXERCISE_CATEGORY.flye]: 'db_incline_fly',
  [FIT_EXERCISE_CATEGORY.pushUp]: 'weighted_pushup',
  [FIT_EXERCISE_CATEGORY.plank]: 'weighted_plank',
  [FIT_EXERCISE_CATEGORY.legRaise]: 'hanging_leg_raise',
  [FIT_EXERCISE_CATEGORY.core]: 'ab_wheel_rollout',
  [FIT_EXERCISE_CATEGORY.crunch]: 'ab_wheel_rollout',
  [FIT_EXERCISE_CATEGORY.sitUp]: 'ab_wheel_rollout',
  [FIT_EXERCISE_CATEGORY.carry]: 'trap_bar_farmers_carry',
  [FIT_EXERCISE_CATEGORY.olympicLift]: 'bb_conventional_dl',
  [FIT_EXERCISE_CATEGORY.shrug]: 'trap_bar_farmers_carry',
  [FIT_EXERCISE_CATEGORY.hyperextension]: 'bb_rdl',
  [FIT_EXERCISE_CATEGORY.warmUp]: 'mob_worlds_greatest',
  [FIT_EXERCISE_CATEGORY.totalBody]: 'bb_back_squat',
};

const CANONICAL_PAIR_MAP = new Map<string, string>();
(() => {
  const preferredSet = new Set(CANONICAL_FIT_PAIR_PREFERRED);
  // First pass: explicitly preferred primary IDs
  for (const exId of CANONICAL_FIT_PAIR_PREFERRED) {
    const mapping = FOUNDRY_TO_FIT_EXERCISE[exId];
    if (!mapping) continue;
    const key = `${mapping.category}:${mapping.categorySubtype}`;
    if (!CANONICAL_PAIR_MAP.has(key)) {
      CANONICAL_PAIR_MAP.set(key, exId);
    }
  }
  // Second pass: remaining non-PT/mobility IDs
  for (const [exId, mapping] of Object.entries(FOUNDRY_TO_FIT_EXERCISE)) {
    if (preferredSet.has(exId) || exId.startsWith('pt_') || exId.startsWith('mob_')) continue;
    const key = `${mapping.category}:${mapping.categorySubtype}`;
    if (!CANONICAL_PAIR_MAP.has(key)) {
      CANONICAL_PAIR_MAP.set(key, exId);
    }
  }
  // Third pass: PT/mobility aliases
  for (const [exId, mapping] of Object.entries(FOUNDRY_TO_FIT_EXERCISE)) {
    const key = `${mapping.category}:${mapping.categorySubtype}`;
    if (!CANONICAL_PAIR_MAP.has(key)) {
      CANONICAL_PAIR_MAP.set(key, exId);
    }
  }
})();

function fnv1a32Salt(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Murmur3-style avalanche finalizer
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Generates a deterministic RFC-4122 v4-formatted UUID from any seed string.
 * Safe for Postgres `uuid` primary keys on `workouts`, `workout_exercises`, and `workout_sets`.
 */
export function deterministicUuid(seed: string): string {
  const h1 = fnv1a32Salt(`a:${seed}`, 0x811c9dc5);
  const h2 = fnv1a32Salt(`b:${seed}`, 0x9e3779b9);
  const h3 = fnv1a32Salt(`c:${seed}`, 0x7f4a7c15);
  const h4 = fnv1a32Salt(`d:${seed}`, 0x517cc1b7);

  const b1 = h1.toString(16).padStart(8, '0');
  const b2 = ((h2 >>> 16) & 0xffff).toString(16).padStart(4, '0');
  const b3 = (((h2 & 0x0fff) | 0x4000) >>> 0).toString(16).padStart(4, '0');
  const b4 = ((((h3 >>> 16) & 0x3fff) | 0x8000) >>> 0).toString(16).padStart(4, '0');
  const b5 = ((h3 & 0xffff).toString(16).padStart(4, '0') +
    h4.toString(16).padStart(8, '0'));

  return `${b1}-${b2}-${b3}-${b4}-${b5}`;
}

function camelToSnakeUpper(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

function normalizeFitCategoryId(rawCategory: unknown): number | null {
  const val = Array.isArray(rawCategory) ? rawCategory[0] : rawCategory;
  if (val == null) return null;

  if (typeof val === 'number' && Number.isFinite(val)) {
    const id = Math.round(val);
    return id >= 0 && id !== FIT_EXERCISE_CATEGORY.unknown ? id : null;
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      const id = Number(trimmed);
      return id >= 0 && id !== FIT_EXERCISE_CATEGORY.unknown ? id : null;
    }
    const direct = (FIT_EXERCISE_CATEGORY as Record<string, number>)[trimmed];
    if (typeof direct === 'number' && direct !== FIT_EXERCISE_CATEGORY.unknown) {
      return direct;
    }
    const upperSnake = camelToSnakeUpper(trimmed).replace(/\s+/g, '_');
    if (upperSnake in FIT_CATEGORY_SNAKE_TO_ID) {
      return FIT_CATEGORY_SNAKE_TO_ID[upperSnake];
    }
    const lower = trimmed.toLowerCase();
    for (const [k, id] of Object.entries(FIT_EXERCISE_CATEGORY)) {
      if (k.toLowerCase() === lower && id !== FIT_EXERCISE_CATEGORY.unknown) {
        return id;
      }
    }
    // Try Profile.types.exerciseCategory lookup
    const profileCats = (
      Profile.types as Record<string, Record<string | number, string> | undefined>
    ).exerciseCategory;
    if (profileCats) {
      for (const [k, v] of Object.entries(profileCats)) {
        if (/^\d+$/.test(k) && String(v).toLowerCase() === lower) {
          const id = Number(k);
          return id !== FIT_EXERCISE_CATEGORY.unknown ? id : null;
        }
      }
    }
  }
  return null;
}

function normalizeFitSubtypeId(
  categoryId: number,
  rawSubtype: unknown
): number | null {
  const val = Array.isArray(rawSubtype) ? rawSubtype[0] : rawSubtype;
  if (val == null) return null;

  if (typeof val === 'number' && Number.isFinite(val)) {
    const id = Math.round(val);
    return id >= 0 && id < 65534 ? id : null;
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      const id = Number(trimmed);
      return id >= 0 && id < 65534 ? id : null;
    }
    const catKey = FIT_CATEGORY_ID_TO_KEY[categoryId];
    if (!catKey) return null;
    const typeName = `${catKey}ExerciseName`;
    const table = (
      Profile.types as Record<string, Record<string | number, string> | undefined>
    )[typeName];
    if (!table) return null;
    const lower = trimmed.toLowerCase().replace(/[_\s-]/g, '');
    for (const [k, v] of Object.entries(table)) {
      if (
        /^\d+$/.test(k) &&
        String(v).toLowerCase().replace(/[_\s-]/g, '') === lower
      ) {
        return Number(k);
      }
    }
  }
  return null;
}

export function resolveFoundryExerciseIdFromFit(params: {
  category: unknown;
  categorySubtype?: unknown;
  stepName?: string;
  prescribedExerciseIds?: string[];
}): string {
  const categoryId = normalizeFitCategoryId(params.category);
  const subtypeId =
    categoryId != null
      ? normalizeFitSubtypeId(categoryId, params.categorySubtype)
      : null;

  const prescribed = params.prescribedExerciseIds ?? [];

  // Priority 1: Match against prescribed exercises from today's planned strength snapshot
  if (categoryId != null && prescribed.length > 0) {
    if (subtypeId != null) {
      for (const exId of prescribed) {
        const m = FOUNDRY_TO_FIT_EXERCISE[exId];
        if (m && m.category === categoryId && m.categorySubtype === subtypeId) {
          return exId;
        }
      }
    }
    for (const exId of prescribed) {
      const m = FOUNDRY_TO_FIT_EXERCISE[exId];
      if (m && m.category === categoryId) {
        return exId;
      }
    }
  }

  // Priority 2: Canonical exact (category, categorySubtype) match across library
  if (categoryId != null && subtypeId != null) {
    const exact = CANONICAL_PAIR_MAP.get(`${categoryId}:${subtypeId}`);
    if (exact) return exact;
  }

  // Priority 3: Category fallback
  if (categoryId != null) {
    const fallback = CATEGORY_FALLBACK_EXERCISE_ID[categoryId];
    if (fallback) return fallback;
  }

  return 'bb_back_squat';
}

function convertFitWeightKg(weightKg: number, units: Units): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  if (units === 'lbs') {
    return Math.round(weightKg * KG_TO_LBS * 2) / 2;
  }
  return Math.round(weightKg * 4) / 4;
}

function toIsoTimestamp(raw: unknown, fallbackSec: number): string {
  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return raw.toISOString();
  }
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return new Date(raw * 1000).toISOString();
  }
  return new Date(fallbackSec * 1000).toISOString();
}

export interface DecodeGarminStrengthFitOptions {
  userId: string;
  garminActivityId: string;
  units: Units;
  splitId?: SplitId;
  dayKey?: string;
  title?: string;
  gymProfile?: GymProfileId;
  prescribedSnapshot?: Workout | null;
  fallbackStartTimeSec?: number;
  fallbackDurationSec?: number;
}

/**
 * Decodes a Garmin/ANT+ binary `.FIT` activity file into a Foundry `Workout`
 * containing completed `WorkoutExercise[]` and `WorkoutSet[]`.
 *
 * Returns `null` when the `.FIT` file contains zero active strength sets
 * (e.g., running/cycling `.FIT` files or empty sessions).
 */
export function decodeGarminStrengthFitToWorkout(
  fitBytes: Uint8Array,
  options: DecodeGarminStrengthFitOptions
): Workout | null {
  if (!fitBytes || fitBytes.length < 14) return null;

  const stream = Stream.fromByteArray(fitBytes);
  if (!Decoder.isFIT(stream)) return null;

  const decoder = new Decoder(stream);
  const { messages } = decoder.read() as {
    messages?: {
      sessionMesgs?: Array<Record<string, unknown>>;
      setMesgs?: Array<Record<string, unknown>>;
      exerciseTitleMesgs?: Array<Record<string, unknown>>;
    };
  };

  const session = messages?.sessionMesgs?.[0] ?? {};
  const setMesgs = Array.isArray(messages?.setMesgs) ? messages.setMesgs : [];
  if (setMesgs.length === 0) return null;

  const rawSport = String(session.sport ?? '').toLowerCase();
  const isExplicitCardio =
    rawSport === 'running' ||
    rawSport === 'cycling' ||
    rawSport === 'swimming' ||
    rawSport === 'walking' ||
    rawSport === 'hiking';

  const activeSets = setMesgs.filter((m) => {
    const st = m.setType;
    return st === 'active' || st === 1;
  });
  if (activeSets.length === 0) return null;

  if (
    isExplicitCardio &&
    activeSets.every((s) => normalizeFitCategoryId(s.category) == null)
  ) {
    return null;
  }

  const titleByIndex = new Map<number, Record<string, unknown>>();
  for (const tm of messages?.exerciseTitleMesgs ?? []) {
    if (tm.messageIndex != null && Number.isFinite(Number(tm.messageIndex))) {
      titleByIndex.set(Number(tm.messageIndex), tm);
    }
  }

  const prescribedExercises = options.prescribedSnapshot?.exercises ?? [];
  const prescribedIds = prescribedExercises.map((e) => e.exerciseId);
  const prescribedByExId = new Map<string, WorkoutExercise>();
  for (const pe of prescribedExercises) {
    if (!prescribedByExId.has(pe.exerciseId)) {
      prescribedByExId.set(pe.exerciseId, pe);
    }
  }

  const workoutSeed = `foundry:garmin-workout:${options.userId}:${options.garminActivityId}`;
  const workoutId = deterministicUuid(workoutSeed);

  const fallbackStartSec =
    options.fallbackStartTimeSec && options.fallbackStartTimeSec > 0
      ? options.fallbackStartTimeSec
      : Math.floor(Date.now() / 1000);

  const startedAt = toIsoTimestamp(session.startTime, fallbackStartSec);
  const startMs = Date.parse(startedAt);
  const rawElapsed = Number(
    session.totalElapsedTime ?? session.totalTimerTime ?? options.fallbackDurationSec ?? 0
  );
  const durationSec = Math.max(60, Math.round(rawElapsed > 0 ? rawElapsed : 1800));
  const completedAt = toIsoTimestamp(
    session.timestamp,
    Math.floor(startMs / 1000) + durationSec
  );

  const groupedSets = new Map<string, WorkoutSet[]>();
  const exerciseOrder: string[] = [];

  for (let i = 0; i < activeSets.length; i++) {
    const s = activeSets[i];
    const titleMeta =
      s.wktStepIndex != null ? titleByIndex.get(Number(s.wktStepIndex)) : undefined;

    const category = s.category ?? titleMeta?.exerciseCategory;
    const categorySubtype = s.categorySubtype ?? titleMeta?.exerciseName;
    const stepName =
      typeof titleMeta?.wktStepName === 'string' ? titleMeta.wktStepName : undefined;

    const exerciseId = resolveFoundryExerciseIdFromFit({
      category,
      categorySubtype,
      stepName,
      prescribedExerciseIds: prescribedIds,
    });

    const isTimed = Boolean(FOUNDRY_TO_FIT_EXERCISE[exerciseId]?.isTimed);
    const reps = isTimed
      ? Math.max(1, Math.round(Number(s.duration ?? s.repetitions ?? 30)))
      : Math.round(Number(s.repetitions ?? 0));

    if (!isTimed && reps <= 0) continue;

    const rawWeightKg = Number(s.weight ?? 0);
    const weight = convertFitWeightKg(rawWeightKg, options.units);
    const setCompletedAt = toIsoTimestamp(s.timestamp ?? s.startTime, Math.floor(startMs / 1000));

    let list = groupedSets.get(exerciseId);
    if (!list) {
      list = [];
      groupedSets.set(exerciseId, list);
      exerciseOrder.push(exerciseId);
    }

    const setIndex = list.length;
    const setId = deterministicUuid(`${workoutSeed}:ex:${exerciseId}:set:${setIndex}`);
    list.push({
      id: setId,
      setIndex,
      isWarmup: false,
      weight,
      reps,
      completed: true,
      isPr: false,
      completedAt: setCompletedAt,
      updatedAt: completedAt,
    });
  }

  if (exerciseOrder.length === 0) return null;

  let totalVolume = 0;
  const exercises: WorkoutExercise[] = exerciseOrder.map((exerciseId, orderIndex) => {
    const sets = groupedSets.get(exerciseId) ?? [];
    for (const st of sets) {
      if (!st.isWarmup && st.weight > 0 && st.reps > 0) {
        totalVolume += st.weight * st.reps;
      }
    }
    const prescribed = prescribedByExId.get(exerciseId);
    return {
      id: deterministicUuid(`${workoutSeed}:ex:${exerciseId}:${orderIndex}`),
      exerciseId,
      orderIndex,
      supersetGroup: prescribed?.supersetGroup ?? null,
      targetRepMin: prescribed?.targetRepMin ?? 6,
      targetRepMax: prescribed?.targetRepMax ?? 10,
      restSec: prescribed?.restSec ?? 90,
      effortRating: null,
      sets,
      updatedAt: completedAt,
    };
  });

  const noteParts = ['Synced from Garmin Watch'];
  const avgHr = Number(session.avgHeartRate ?? 0);
  if (Number.isFinite(avgHr) && avgHr > 0) {
    noteParts.push(`Avg HR ${Math.round(avgHr)} bpm`);
  }
  const cals = Number(session.totalCalories ?? 0);
  if (Number.isFinite(cals) && cals > 0) {
    noteParts.push(`${Math.round(cals)} kcal`);
  }

  return {
    id: workoutId,
    splitId: options.splitId ?? options.prescribedSnapshot?.splitId ?? 'ppl',
    dayKey: options.dayKey ?? options.prescribedSnapshot?.dayKey ?? 'custom',
    title:
      options.title ??
      options.prescribedSnapshot?.title ??
      'Garmin Strength Workout',
    gymProfile:
      options.gymProfile ?? options.prescribedSnapshot?.gymProfile ?? 'commercial',
    startedAt,
    completedAt,
    durationSec,
    totalVolume: Math.round(totalVolume * 10) / 10,
    notes: noteParts.join(' · '),
    cooldownCompleted: false,
    exercises,
    updatedAt: completedAt,
  };
}
