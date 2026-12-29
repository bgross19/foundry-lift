import { Decoder, Profile, Stream } from '@garmin/fitsdk';
import { buildExerciseMap } from '../data/exercises';
import { MUSCLE_LABELS, SPLITS } from '../data/splits';
import type {
  ExerciseDef,
  GymProfileId,
  MuscleGroup,
  SplitId,
  Units,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';
import { stripFoundryTitlePrefix } from './garminTraining';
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
  activityNameHint?: string | null;
  gymProfile?: GymProfileId;
  prescribedSnapshot?: Workout | null;
  customExercises?: ExerciseDef[];
  fallbackStartTimeSec?: number;
  fallbackDurationSec?: number;
}

/**
 * Marks explicit warmup sets (from FIT workoutStepMesgs) or leading monotonic ramp sets
 * (<=85% of top weight followed by >=2 working sets at >=86%) as `isWarmup = true`.
 */
export function markLeadingWarmupSets(
  sets: WorkoutSet[],
  explicitWarmupFlags: boolean[] = []
): void {
  let hasExplicit = false;
  for (let i = 0; i < sets.length; i++) {
    if (explicitWarmupFlags[i]) {
      sets[i].isWarmup = true;
      hasExplicit = true;
    }
  }
  if (hasExplicit || sets.length < 3) return;

  const maxWeight = Math.max(...sets.map((s) => s.weight));
  if (!Number.isFinite(maxWeight) || maxWeight <= 0) return;

  const peakThreshold = maxWeight * 0.86;
  const warmupCap = maxWeight * 0.85;
  const firstPeakIdx = sets.findIndex((s) => s.weight >= peakThreshold);
  if (firstPeakIdx < 1) return;

  const workingAtPeak = sets
    .slice(firstPeakIdx)
    .filter((s) => s.weight >= peakThreshold).length;
  if (workingAtPeak < 2) return;

  let isMonotonicRamp = true;
  for (let i = 0; i < firstPeakIdx; i++) {
    if (sets[i].weight > warmupCap) {
      isMonotonicRamp = false;
      break;
    }
    if (i > 0 && sets[i].weight < sets[i - 1].weight) {
      isMonotonicRamp = false;
      break;
    }
  }
  if (!isMonotonicRamp) return;

  for (let i = 0; i < firstPeakIdx; i++) {
    sets[i].isWarmup = true;
  }
}

/**
 * Detects alternating exercise pairs/triplets recorded in chronological order
 * (e.g., X -> Y -> X -> Y) and assigns shared superset group letters ('A', 'B', 'C').
 */
export function detectInterleavedSupersetGroups(
  chronologicalExerciseIds: string[]
): Map<string, string> {
  const runs: string[] = [];
  for (const id of chronologicalExerciseIds) {
    if (runs[runs.length - 1] !== id) {
      runs.push(id);
    }
  }
  const letters = ['A', 'B', 'C', 'D'];
  let letterIdx = 0;
  const groupByExId = new Map<string, string>();

  for (let i = 0; i < runs.length - 2 && letterIdx < letters.length; i++) {
    const a = runs[i];
    const b = runs[i + 1];
    const c = runs[i + 2];
    if (a === c && b !== a) {
      const existingA = groupByExId.get(a);
      const existingB = groupByExId.get(b);
      if (!existingA && !existingB) {
        const label = letters[letterIdx++];
        groupByExId.set(a, label);
        groupByExId.set(b, label);
      }
    }
  }
  return groupByExId;
}

export interface StrengthClassificationResult {
  dayKey: string;
  title: string;
  affectedMuscles: Array<{ muscle: MuscleGroup; label: string; workingSets: number }>;
  muscleSummaryNote: string | null;
}

/**
 * Infers the best matching split day, clean title, and affected muscle summary from
 * decoded working sets so Garmin watch workouts never get mislabeled (e.g., Push vs Legs).
 */
export function inferStrengthWorkoutClassification(params: {
  exercises: WorkoutExercise[];
  splitId: SplitId;
  customExercises?: ExerciseDef[];
  preferredDayKey?: string | null;
  preferredTitle?: string | null;
  activityNameHint?: string | null;
}): StrengthClassificationResult {
  const exerciseMap = buildExerciseMap(params.customExercises ?? []);
  const stimulus = new Map<MuscleGroup, number>();
  const primarySetsByMuscle = new Map<MuscleGroup, number>();
  let totalStimulus = 0;

  for (const ex of params.exercises) {
    const def = exerciseMap[ex.exerciseId];
    if (!def) continue;
    const workingCount = ex.sets.filter((s) => !s.isWarmup && s.completed).length;
    if (workingCount <= 0) continue;

    for (const m of def.primaryMuscles) {
      stimulus.set(m, (stimulus.get(m) ?? 0) + workingCount);
      primarySetsByMuscle.set(m, (primarySetsByMuscle.get(m) ?? 0) + workingCount);
      totalStimulus += workingCount;
    }
    for (const m of def.secondaryMuscles) {
      stimulus.set(m, (stimulus.get(m) ?? 0) + workingCount * 0.35);
      totalStimulus += workingCount * 0.35;
    }
  }

  const affectedMuscles = Array.from(stimulus.entries())
    .filter(([m, val]) => (primarySetsByMuscle.get(m) ?? 0) > 0 || val >= 0.7)
    .sort((a, b) => b[1] - a[1])
    .map(([muscle, val]) => ({
      muscle,
      label: MUSCLE_LABELS[muscle] ?? muscle,
      workingSets: Math.max(1, Math.round(primarySetsByMuscle.get(muscle) || val)),
    }));

  const muscleSummaryNote =
    affectedMuscles.length > 0
      ? `Muscles: ${affectedMuscles
          .slice(0, 4)
          .map((m) => `${m.label} (${m.workingSets} ${m.workingSets === 1 ? 'set' : 'sets'})`)
          .join(', ')}`
      : null;

  const days = SPLITS[params.splitId]?.days ?? SPLITS.ppl.days;
  const scoreDay = (targetMuscles: MuscleGroup[], dayKey: string): number => {
    if (totalStimulus <= 0) return 0;
    let matched = 0;
    for (const m of targetMuscles) {
      matched += stimulus.get(m) ?? 0;
    }
    let ratio = matched / totalStimulus;
    // Tie-breaker bonus for unique signature muscles (e.g., Chest/Triceps -> Push, Back/Biceps -> Pull)
    if (dayKey === 'push') {
      ratio += ((primarySetsByMuscle.get('chest') ?? 0) + (primarySetsByMuscle.get('triceps') ?? 0)) / totalStimulus * 0.15;
    } else if (dayKey === 'pull') {
      ratio += ((primarySetsByMuscle.get('back') ?? 0) + (primarySetsByMuscle.get('biceps') ?? 0)) / totalStimulus * 0.15;
    } else if (dayKey === 'legs' || dayKey === 'lower' || dayKey === 'runner_lower' || dayKey === 'tl_legs') {
      ratio += ((primarySetsByMuscle.get('quads') ?? 0) + (primarySetsByMuscle.get('hamstrings') ?? 0) + (primarySetsByMuscle.get('glutes') ?? 0)) / totalStimulus * 0.15;
    }
    return ratio;
  };

  const rawRatio = (targetMuscles: MuscleGroup[]): number => {
    if (totalStimulus <= 0) return 0;
    let matched = 0;
    for (const m of targetMuscles) matched += stimulus.get(m) ?? 0;
    return matched / totalStimulus;
  };

  const cleanPrefTitle = stripFoundryTitlePrefix(params.preferredTitle ?? '');
  const cleanActHint = stripFoundryTitlePrefix(params.activityNameHint ?? '');
  const isGenericTitle = (t: string) =>
    !t || /^(strength|strength training|weight training|workout|garmin strength workout|foundry lift|lift)$/i.test(t);

  if (params.preferredDayKey) {
    const prefDay = days.find((d) => d.key === params.preferredDayKey);
    if (prefDay && (totalStimulus <= 0 || rawRatio(prefDay.targetMuscles) >= 0.35)) {
      return {
        dayKey: prefDay.key,
        title: !isGenericTitle(cleanPrefTitle) ? cleanPrefTitle : prefDay.label,
        affectedMuscles,
        muscleSummaryNote,
      };
    }
  }

  if (cleanActHint && !isGenericTitle(cleanActHint)) {
    const hintLower = cleanActHint.toLowerCase();
    const hintDay = days.find(
      (d) =>
        d.key.toLowerCase() === hintLower ||
        d.label.toLowerCase() === hintLower ||
        d.shortLabel.toLowerCase() === hintLower
    );
    if (hintDay && (totalStimulus <= 0 || rawRatio(hintDay.targetMuscles) >= 0.35)) {
      return {
        dayKey: hintDay.key,
        title: hintDay.label,
        affectedMuscles,
        muscleSummaryNote,
      };
    }
  }

  if (days.length > 0 && totalStimulus > 0) {
    const scored = days
      .map((d) => ({ day: d, score: scoreDay(d.targetMuscles, d.key), ratio: rawRatio(d.targetMuscles) }))
      .sort((a, b) => b.score - a.score);
    if (scored[0] && scored[0].ratio >= 0.55) {
      return {
        dayKey: scored[0].day.key,
        title: scored[0].day.label,
        affectedMuscles,
        muscleSummaryNote,
      };
    }
  }

  const fallbackTitle = !isGenericTitle(cleanActHint)
    ? cleanActHint
    : affectedMuscles.length > 0
      ? affectedMuscles.slice(0, 3).map((m) => m.label).join(', ')
      : 'Strength Workout';

  return {
    dayKey: 'custom',
    title: fallbackTitle,
    affectedMuscles,
    muscleSummaryNote,
  };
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
      workoutMesgs?: Array<Record<string, unknown>>;
      workoutStepMesgs?: Array<Record<string, unknown>>;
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
  const wktStepByIndex = new Map<number, Record<string, unknown>>();
  for (const wm of messages?.workoutStepMesgs ?? []) {
    if (wm.messageIndex != null && Number.isFinite(Number(wm.messageIndex))) {
      wktStepByIndex.set(Number(wm.messageIndex), wm);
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

  const groupedSets = new Map<string, Array<{ set: WorkoutSet; isExplicitWarmup: boolean }>>();
  const exerciseOrder: string[] = [];
  const chronologicalIds: string[] = [];

  for (let i = 0; i < activeSets.length; i++) {
    const s = activeSets[i];
    const stepIdx = s.wktStepIndex != null ? Number(s.wktStepIndex) : undefined;
    const titleMeta = stepIdx != null ? titleByIndex.get(stepIdx) : undefined;
    const wktStepMeta = stepIdx != null ? wktStepByIndex.get(stepIdx) : undefined;

    const category = s.category ?? titleMeta?.exerciseCategory;
    const categorySubtype = s.categorySubtype ?? metaOrUndefined(titleMeta?.exerciseName);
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

    const rawKg = Number(s.weight ?? 0);
    const weight = convertFitWeightKg(rawKg, options.units);
    const setCompletedAt = toIsoTimestamp(s.timestamp ?? s.startTime, Math.floor(startMs / 1000));
    const intensity = wktStepMeta?.intensity;
    const isExplicitWarmup = intensity === 'warmup' || intensity === 2;

    chronologicalIds.push(exerciseId);

    let list = groupedSets.get(exerciseId);
    if (!list) {
      list = [];
      groupedSets.set(exerciseId, list);
      exerciseOrder.push(exerciseId);
    }

    const setIndex = list.length;
    const setId = deterministicUuid(`${workoutSeed}:ex:${exerciseId}:set:${setIndex}`);
    list.push({
      isExplicitWarmup,
      set: {
        id: setId,
        setIndex,
        isWarmup: false,
        weight,
        reps,
        completed: true,
        isPr: false,
        completedAt: setCompletedAt,
        updatedAt: completedAt,
      },
    });
  }

  if (exerciseOrder.length === 0) return null;

  const detectedSupersets = detectInterleavedSupersetGroups(chronologicalIds);
  const exerciseMap = buildExerciseMap(options.customExercises ?? []);

  let totalVolume = 0;
  const exercises: WorkoutExercise[] = exerciseOrder.map((exerciseId, orderIndex) => {
    const entries = groupedSets.get(exerciseId) ?? [];
    const sets = entries.map((e) => e.set);
    const explicitWarmups = entries.map((e) => e.isExplicitWarmup);
    markLeadingWarmupSets(sets, explicitWarmups);

    for (const st of sets) {
      if (!st.isWarmup && st.weight > 0 && st.reps > 0) {
        totalVolume += st.weight * st.reps;
      }
    }
    const prescribed = prescribedByExId.get(exerciseId);
    const def = exerciseMap[exerciseId];
    const isCompound = def?.category === 'compound';
    return {
      id: deterministicUuid(`${workoutSeed}:ex:${exerciseId}:${orderIndex}`),
      exerciseId,
      orderIndex,
      supersetGroup: prescribed?.supersetGroup ?? detectedSupersets.get(exerciseId) ?? null,
      targetRepMin: prescribed?.targetRepMin ?? (isCompound ? 5 : 8),
      targetRepMax: prescribed?.targetRepMax ?? (isCompound ? 8 : 12),
      restSec: prescribed?.restSec ?? (isCompound ? 150 : 90),
      effortRating: null,
      sets,
      updatedAt: completedAt,
    };
  });

  const fitWktName =
    typeof messages?.workoutMesgs?.[0]?.wktName === 'string'
      ? messages.workoutMesgs[0].wktName
      : null;

  const resolvedSplitId: SplitId =
    options.splitId ?? options.prescribedSnapshot?.splitId ?? 'ppl';

  const hasPrescribedOverlap =
    prescribedIds.length > 0 &&
    exercises.some((e) => prescribedIds.includes(e.exerciseId));

  const explicitTitle = stripFoundryTitlePrefix(
    options.title ?? options.prescribedSnapshot?.title ?? ''
  );

  const classification = inferStrengthWorkoutClassification({
    exercises,
    splitId: resolvedSplitId,
    customExercises: options.customExercises,
    preferredDayKey:
      options.dayKey ?? (hasPrescribedOverlap ? options.prescribedSnapshot?.dayKey : null),
    preferredTitle: hasPrescribedOverlap ? explicitTitle || null : null,
    activityNameHint: options.activityNameHint ?? fitWktName ?? explicitTitle ?? null,
  });

  const finalTitle =
    hasPrescribedOverlap && explicitTitle
      ? explicitTitle
      : classification.title;

  const noteParts = ['Synced from Garmin Watch'];
  if (classification.muscleSummaryNote) {
    noteParts.push(classification.muscleSummaryNote);
  }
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
    splitId: resolvedSplitId,
    dayKey: classification.dayKey,
    title: finalTitle,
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

function metaOrUndefined(val: unknown): unknown {
  return val == null ? undefined : val;
}
