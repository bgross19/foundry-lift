import type {
  ExerciseDef,
  StartingWeightBaselines,
  Units,
  UserSettings,
} from '../types/workout';

export type EstimatorGender = 'male' | 'female' | 'unspecified';
export type ExperienceLevel = 'beginner' | 'novice' | 'intermediate' | 'advanced';

/**
 * Ephemeral input for one-time starting-weight estimation.
 * Never persisted to localStorage or synced to Supabase.
 */
export interface StartingWeightEstimateInput {
  gender: EstimatorGender;
  heightInches: number;
  bodyWeight: number;
  units: Units;
  experience: ExperienceLevel;
}

export const EXPERIENCE_LEVEL_OPTIONS: Array<{
  id: ExperienceLevel;
  label: string;
  desc: string;
}> = [
  {
    id: 'beginner',
    label: 'Beginner',
    desc: 'New to lifting or returning after a long break (<3 months)',
  },
  {
    id: 'novice',
    label: 'Novice',
    desc: 'Comfortable with basic bar & dumbbell form (3–12 months)',
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    desc: 'Consistent strength training for 1–3+ years',
  },
  {
    id: 'advanced',
    label: 'Advanced',
    desc: 'Multi-year experienced lifter with solid working numbers',
  },
];

const LBS_PER_KG = 2.2046226218;
const KG_PER_LB = 1 / LBS_PER_KG;

const EXPERIENCE_RATIOS: Record<
  ExperienceLevel,
  {
    barLower: number;
    barPush: number;
    barPull: number;
    dbComp: number;
    dbIso: number;
    mach: number;
  }
> = {
  beginner: { barLower: 0.55, barPush: 0.42, barPull: 0.4, dbComp: 0.14, dbIso: 0.08, mach: 0.38 },
  novice: { barLower: 0.82, barPush: 0.62, barPull: 0.58, dbComp: 0.21, dbIso: 0.11, mach: 0.52 },
  intermediate: { barLower: 1.1, barPush: 0.82, barPull: 0.76, dbComp: 0.29, dbIso: 0.15, mach: 0.7 },
  advanced: { barLower: 1.38, barPush: 1.02, barPull: 0.94, dbComp: 0.36, dbIso: 0.19, mach: 0.88 },
};

const GENDER_FACTORS: Record<EstimatorGender, { lower: number; upper: number }> = {
  male: { lower: 1.0, upper: 1.0 },
  female: { lower: 0.72, upper: 0.58 },
  unspecified: { lower: 0.86, upper: 0.79 },
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundToIncrement(val: number, step: number): number {
  if (val <= 0) return 0;
  return Math.round(val / step) * step;
}

/**
 * Estimates non-identifying starting working-weight baselines (targeting ~6–10 reps at 1–2 RIR)
 * from temporary demographic inputs. Pure function with zero side effects or storage.
 */
export function estimateStartingWeights(
  input: StartingWeightEstimateInput
): StartingWeightBaselines {
  const isKg = input.units === 'kg';
  const rawBwLbs = isKg ? input.bodyWeight * LBS_PER_KG : input.bodyWeight;
  const heightIn = clamp(input.heightInches || 69, 54, 84);

  // Conservative lean-mass taper above BMI 28 so higher bodyweights don't inflate starting loads
  const idealAtBmi28 = (28 * heightIn * heightIn) / 703;
  const taperedBw =
    rawBwLbs > idealAtBmi28
      ? idealAtBmi28 + (rawBwLbs - idealAtBmi28) * 0.35
      : rawBwLbs;
  const effectiveBwLbs = clamp(taperedBw, 85, 260);

  // Subtle leverage adjustment around 5'9" (69")
  const heightAdj = clamp(1 + (69 - heightIn) * 0.005, 0.92, 1.08);
  const strengthBaseLbs = effectiveBwLbs * heightAdj;

  const genderMult = GENDER_FACTORS[input.gender];
  const ratios = EXPERIENCE_RATIOS[input.experience];

  const barStep = isKg ? 2.5 : 5;
  const dbStep = isKg ? 2 : 5;
  const barFloor = isKg ? 20 : 45;
  const dbMin = isKg ? 2 : 5;
  const dbDefaultCap = isKg ? 36 : 80;

  const toTargetUnit = (lbs: number) => (isKg ? lbs * KG_PER_LB : lbs);

  const barbellLower = Math.max(
    barFloor,
    roundToIncrement(toTargetUnit(strengthBaseLbs * genderMult.lower * ratios.barLower), barStep)
  );
  const barbellUpperPush = Math.max(
    barFloor,
    roundToIncrement(toTargetUnit(strengthBaseLbs * genderMult.upper * ratios.barPush), barStep)
  );
  const barbellUpperPull = Math.max(
    barFloor,
    roundToIncrement(toTargetUnit(strengthBaseLbs * genderMult.upper * ratios.barPull), barStep)
  );
  const dumbbellCompound = clamp(
    roundToIncrement(toTargetUnit(strengthBaseLbs * genderMult.upper * ratios.dbComp), dbStep),
    dbMin,
    dbDefaultCap
  );
  const dumbbellIsolation = clamp(
    roundToIncrement(toTargetUnit(strengthBaseLbs * genderMult.upper * ratios.dbIso), dbStep),
    dbMin,
    dbDefaultCap
  );
  const machineBase = Math.max(
    isKg ? 10 : 20,
    roundToIncrement(toTargetUnit(strengthBaseLbs * genderMult.upper * ratios.mach), barStep)
  );

  return {
    barbellLower,
    barbellUpperPush,
    barbellUpperPull,
    dumbbellCompound,
    dumbbellIsolation,
    machineBase,
  };
}

export interface BigThreeWeightInput {
  benchPress?: number | null;
  backSquat?: number | null;
  deadlift?: number | null;
  units: Units;
}

function positiveFinite(val: number | null | undefined): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
}

/**
 * Estimates full category baselines and exact Big-3 overrides from 1–3 user-entered
 * starting working weights (Bench Press, Back Squat, and/or Deadlift).
 */
export function estimateStartingWeightsFromBigThree(
  input: BigThreeWeightInput
): StartingWeightBaselines | null {
  const bench = positiveFinite(input.benchPress);
  const squat = positiveFinite(input.backSquat);
  const deadlift = positiveFinite(input.deadlift);
  if (bench == null && squat == null && deadlift == null) {
    return null;
  }

  const isKg = input.units === 'kg';
  const barStep = isKg ? 2.5 : 5;
  const dbStep = isKg ? 2 : 5;
  const barFloor = isKg ? 20 : 45;
  const dbMin = isKg ? 2 : 5;
  const dbCap = isKg ? 50 : 120;

  const inferredSquat =
    squat ?? (deadlift != null ? deadlift / 1.15 : (bench as number) * 1.3);
  const inferredBench =
    bench ?? (squat != null ? squat / 1.3 : (deadlift as number) / 1.5);

  const barbellLower = Math.max(barFloor, roundToIncrement(inferredSquat, barStep));
  const barbellUpperPush = Math.max(barFloor, roundToIncrement(inferredBench, barStep));
  const barbellUpperPull = Math.max(
    barFloor,
    roundToIncrement(inferredBench * 0.92, barStep)
  );
  const dumbbellCompound = clamp(
    roundToIncrement(inferredBench * 0.35, dbStep),
    dbMin,
    dbCap
  );
  const dumbbellIsolation = clamp(
    roundToIncrement(inferredBench * 0.18, dbStep),
    dbMin,
    dbCap
  );
  const machineBase = Math.max(
    isKg ? 10 : 20,
    roundToIncrement(inferredBench * 0.85, barStep)
  );

  const exerciseOverrides: Record<string, number> = {};
  if (bench != null) exerciseOverrides.bb_bench_press = bench;
  if (squat != null) exerciseOverrides.bb_back_squat = squat;
  if (deadlift != null) exerciseOverrides.bb_conventional_dl = deadlift;

  return {
    barbellLower,
    barbellUpperPush,
    barbellUpperPull,
    dumbbellCompound,
    dumbbellIsolation,
    machineBase,
    exerciseOverrides,
  };
}

/**
 * Maps stored starting-weight baselines to a specific Foundry exercise for a user's first session.
 */
export function getEstimatedStartingWeightForExercise(
  exercise: ExerciseDef,
  baselines: StartingWeightBaselines,
  settings: UserSettings
): number {
  const direct = baselines.exerciseOverrides?.[exercise.id];
  if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) {
    return direct;
  }

  if (
    exercise.loadType === 'bodyweight_plus' ||
    exercise.loadType === 'band' ||
    exercise.movementPattern === 'mobility'
  ) {
    return 0;
  }

  const isKg = settings.units === 'kg';
  const barStep = isKg ? 2.5 : 5;
  const dbStep = isKg ? 2 : 5;

  if (exercise.loadType === 'barbell') {
    let raw = baselines.barbellUpperPush;
    if (exercise.movementPattern === 'squat' || exercise.movementPattern === 'hinge') {
      if (exercise.id === 'bb_conventional_dl' || exercise.id === 'trap_bar_deadlift') {
        raw = baselines.barbellLower * 1.15;
      } else if (exercise.id === 'bb_front_squat') {
        raw = baselines.barbellLower * 0.82;
      } else {
        raw = baselines.barbellLower;
      }
    } else if (
      exercise.movementPattern === 'horizontal_push' ||
      exercise.movementPattern === 'triceps'
    ) {
      raw =
        exercise.id === 'bb_incline_bench' || exercise.id === 'bb_close_grip_bench'
          ? baselines.barbellUpperPush * 0.85
          : baselines.barbellUpperPush;
    } else if (exercise.movementPattern === 'vertical_push') {
      raw = baselines.barbellUpperPush * 0.62;
    } else if (exercise.movementPattern === 'horizontal_pull') {
      raw = baselines.barbellUpperPull;
    } else if (exercise.movementPattern === 'calf') {
      raw = baselines.barbellLower * 0.75;
    } else {
      raw = baselines.barbellUpperPull * 0.55;
    }

    return Math.max(settings.barbellWeight, roundToIncrement(raw, barStep));
  }

  if (exercise.loadType === 'dumbbell') {
    let raw = baselines.dumbbellIsolation;
    const isCompoundMove =
      exercise.category === 'compound' ||
      exercise.movementPattern === 'squat' ||
      exercise.movementPattern === 'hinge' ||
      exercise.movementPattern === 'lunge' ||
      exercise.movementPattern === 'horizontal_push' ||
      exercise.movementPattern === 'horizontal_pull';

    if (isCompoundMove) {
      raw =
        exercise.dumbbellMode === 'single'
          ? baselines.dumbbellCompound * 1.15
          : baselines.dumbbellCompound;
    } else if (exercise.movementPattern === 'vertical_push') {
      raw = baselines.dumbbellCompound * 0.75;
    } else if (exercise.movementPattern === 'fly_raise') {
      raw = baselines.dumbbellIsolation * 0.65;
    } else if (exercise.dumbbellMode === 'single') {
      raw = baselines.dumbbellIsolation * 1.2;
    }

    const dbMin = isKg ? 2 : 5;
    const rounded = Math.max(dbMin, roundToIncrement(raw, dbStep));
    if (settings.maxDumbbellWeight > 0) {
      return Math.min(rounded, settings.maxDumbbellWeight);
    }
    return rounded;
  }

  // Machine / cable
  let raw = baselines.machineBase;
  if (exercise.id === 'leg_press' || exercise.id === 'hack_squat') {
    raw = baselines.machineBase * 1.6;
  } else if (exercise.category === 'isolation') {
    raw = baselines.machineBase * 0.55;
  }

  return Math.max(barStep, roundToIncrement(raw, barStep));
}
