import type {
  DumbbellMode,
  EffortRating,
  ExerciseDef,
  LoadType,
  MuscleGroup,
  Units,
  UserSettings,
  Workout,
  WorkoutSet,
} from '../types/workout';
import { getEstimatedStartingWeightForExercise } from './startingWeights';

export type MuscleProgressionTier =
  | 'lower_compound'
  | 'upper_compound'
  | 'small_isolation';

export interface MuscleProgressionProfile {
  tier: MuscleProgressionTier;
  /** Base plate/pin/bell step & manual UI +/- step */
  manualStep: number;
  /** Standard automatic progression jump when graduating weight */
  progressionStep: number;
  /** Optional extra stretch ceiling above suggestedWeight for targetRangeLabel */
  stretchStep: number;
}

export interface TargetSuggestion {
  suggestedWeight: number;
  suggestedWeightMax: number;
  suggestedReps: number;
  goalRepMin: number;
  goalRepMax: number;
  targetRepMin: number;
  targetRepMax: number;
  targetRangeLabel: string;
  muscleTier: MuscleProgressionTier;
  weightIncrement: number;
  restSec: number;
  progressionNote: string;
  progressionBadge: 'up_weight' | 'up_reps' | 'hold' | 'new';
  lastSessionSummary: string | null;
}

export interface ExerciseHistoryEntry {
  workoutId: string;
  completedAt: string;
  effortRating: EffortRating | null;
  workingSets: WorkoutSet[];
  topWeight: number;
  topReps: number;
  bestEstimated1RM: number;
  totalVolume: number;
}

const LOWER_MUSCLES: MuscleGroup[] = ['quads', 'hamstrings', 'glutes', 'calves'];

/**
 * Returns 'each' or 'single' for dumbbell/kettlebell exercises, or null for non-dumbbell lifts.
 */
export function getDumbbellMode(def?: ExerciseDef): DumbbellMode | null {
  if (!def || def.loadType !== 'dumbbell') return null;
  return def.dumbbellMode ?? 'each';
}

/**
 * Formats weight cleanly for standard lifts, dumbbells (per hand vs single bell),
 * and weighted bodyweight lifts (BW / BW + 25 lb).
 */
export function formatWeightDisplay(
  weight: number,
  loadType: LoadType | undefined,
  units: Units,
  dumbbellMode?: DumbbellMode
): string {
  if (loadType === 'bodyweight_plus') {
    return weight > 0 ? `BW + ${weight} ${units}` : 'BW';
  }
  if (loadType === 'dumbbell') {
    return dumbbellMode === 'single'
      ? `${weight} ${units} (1 DB)`
      : `${weight} ${units} ea`;
  }
  return `${weight} ${units}`;
}

/**
 * Epley estimated 1-rep max formula. Returns weight directly when reps <= 1.
 */
export function estimate1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weight * 10) / 10;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

/**
 * Rounds weight cleanly to gym plate increments.
 */
export function roundWeight(weight: number, step: number): number {
  if (weight <= 0) return 0;
  return Math.round(weight / step) * step;
}

const LOWER_POWER_MUSCLES: MuscleGroup[] = ['quads', 'hamstrings', 'glutes'];

/**
 * Classifies an exercise into a physiological progression tier so large lower-body
 * compounds, upper compounds, and small isolations scale by realistic increments.
 */
export function getMuscleProgressionProfile(
  exercise: ExerciseDef,
  units: Units,
  workingWeight = 0
): MuscleProgressionProfile {
  const isKg = units === 'kg';
  const primary = exercise.primaryMuscles[0];
  const isLowerPower = primary ? LOWER_POWER_MUSCLES.includes(primary) : false;
  const isHeavyEquip = exercise.loadType === 'barbell' || exercise.loadType === 'machine';
  const isBwOrBand =
    exercise.loadType === 'bodyweight_plus' || exercise.loadType === 'band';

  if (exercise.category === 'compound' && isLowerPower) {
    const manualStep = isKg
      ? exercise.loadType === 'dumbbell'
        ? 2
        : isBwOrBand
        ? 1.25
        : 2.5
      : isBwOrBand
      ? 2.5
      : 5;
    const progressionStep =
      isHeavyEquip && workingWeight >= (isKg ? 60 : 135)
        ? isKg
          ? 5
          : 10
        : manualStep;
    const stretchStep = isHeavyEquip
      ? manualStep
      : exercise.loadType === 'dumbbell' &&
        exercise.dumbbellMode === 'single' &&
        workingWeight >= (isKg ? 20 : 45)
      ? manualStep
      : 0;
    return { tier: 'lower_compound', manualStep, progressionStep, stretchStep };
  }

  const isHeavyLowerIsolation =
    exercise.category === 'isolation' &&
    (isLowerPower || primary === 'calves') &&
    isHeavyEquip;

  if ((exercise.category === 'compound' && !isLowerPower) || isHeavyLowerIsolation) {
    const manualStep = isBwOrBand
      ? isKg
        ? 1.25
        : 2.5
      : exercise.loadType === 'dumbbell'
      ? isKg
        ? 2
        : 5
      : isKg
      ? 2.5
      : 5;
    const stretchStep =
      (isHeavyEquip && workingWeight >= (isKg ? 40 : 95)) ||
      exercise.loadType === 'bodyweight_plus'
        ? manualStep
        : 0;
    return {
      tier: 'upper_compound',
      manualStep,
      progressionStep: manualStep,
      stretchStep,
    };
  }

  const manualStep =
    exercise.loadType === 'dumbbell' ? (isKg ? 2 : 5) : isKg ? 1.25 : 2.5;
  const stretchStep =
    isHeavyEquip && workingWeight >= (isKg ? 15 : 35) ? manualStep : 0;
  return {
    tier: 'small_isolation',
    manualStep,
    progressionStep: manualStep,
    stretchStep,
  };
}

/**
 * Base plate/pin/bell step for manual +/- UI controls on a given exercise.
 */
export function getManualWeightStep(exercise: ExerciseDef, units: Units): number {
  return getMuscleProgressionProfile(exercise, units, 0).manualStep;
}

/**
 * Formats a target weight/rep range cleanly (e.g. "195–200 lbs × 6–7" or "35 lbs ea × 8–10").
 */
export function formatTargetRangeLabel(params: {
  weightMin: number;
  weightMax: number;
  repMin: number;
  repMax: number;
  exercise: ExerciseDef;
  units: Units;
}): string {
  const { weightMin, weightMax, repMin, repMax, exercise, units } = params;
  let weightStr: string;
  if (weightMax <= weightMin) {
    weightStr = formatWeightDisplay(
      weightMin,
      exercise.loadType,
      units,
      exercise.dumbbellMode
    );
  } else if (exercise.loadType === 'bodyweight_plus') {
    weightStr =
      weightMin <= 0
        ? `BW–BW + ${weightMax} ${units}`
        : `BW + ${weightMin}–${weightMax} ${units}`;
  } else if (exercise.loadType === 'dumbbell') {
    weightStr =
      exercise.dumbbellMode === 'single'
        ? `${weightMin}–${weightMax} ${units} (1 DB)`
        : `${weightMin}–${weightMax} ${units} ea`;
  } else {
    weightStr = `${weightMin}–${weightMax} ${units}`;
  }

  const repStr = repMax > repMin ? `${repMin}–${repMax}` : `${repMin}`;
  return `${weightStr} × ${repStr}`;
}

function defaultStartingWeight(exercise: ExerciseDef, settings: UserSettings): number {
  if (settings.startingWeights) {
    return getEstimatedStartingWeightForExercise(
      exercise,
      settings.startingWeights,
      settings
    );
  }
  const isKg = settings.units === 'kg';
  if (exercise.loadType === 'bodyweight_plus' || exercise.loadType === 'band') return 0;
  if (exercise.loadType === 'barbell') {
    if (exercise.movementPattern === 'squat' || exercise.movementPattern === 'hinge') {
      return isKg ? 60 : 135;
    }
    if (exercise.movementPattern === 'horizontal_push' || exercise.movementPattern === 'horizontal_pull') {
      return isKg ? 45 : 95;
    }
    return settings.barbellWeight;
  }
  if (exercise.loadType === 'machine') return isKg ? 35 : 70;
  // Dumbbell (respect school gym cap)
  const baseDb = exercise.category === 'compound' ? (isKg ? 15 : 35) : (isKg ? 10 : 20);
  if (settings.maxDumbbellWeight > 0) {
    return Math.min(baseDb, settings.maxDumbbellWeight);
  }
  return baseDb;
}

function applyTrainingModifier(
  suggestion: TargetSuggestion,
  exercise: ExerciseDef,
  settings: UserSettings
): TargetSuggestion {
  const step = getManualWeightStep(exercise, settings.units);
  const floor = exercise.loadType === 'barbell' ? settings.barbellWeight : 0;

  if (settings.trainingModifier === 'deload') {
    const scaled =
      suggestion.suggestedWeight > 0
        ? Math.max(floor, roundWeight(suggestion.suggestedWeight * 0.85, step))
        : 0;
    return {
      ...suggestion,
      suggestedWeight: scaled,
      suggestedWeightMax: scaled,
      targetRangeLabel: formatTargetRangeLabel({
        weightMin: scaled,
        weightMax: scaled,
        repMin: suggestion.goalRepMin,
        repMax: suggestion.goalRepMax,
        exercise,
        units: settings.units,
      }),
      progressionBadge: 'hold',
      progressionNote: 'Deload week (-15% load · 2 sets)',
    };
  }

  const isLower = exercise.primaryMuscles.some((m) => LOWER_MUSCLES.includes(m));
  if (settings.runnerFeaturesEnabled && settings.trainingModifier === 'pre_long_run' && isLower) {
    const scaled =
      suggestion.suggestedWeight > 0
        ? Math.max(floor, roundWeight(suggestion.suggestedWeight * 0.925, step))
        : 0;
    return {
      ...suggestion,
      suggestedWeight: scaled,
      suggestedWeightMax: scaled,
      targetRangeLabel: formatTargetRangeLabel({
        weightMin: scaled,
        weightMax: scaled,
        repMin: suggestion.goalRepMin,
        repMax: suggestion.goalRepMax,
        exercise,
        units: settings.units,
      }),
      progressionBadge: 'hold',
      progressionNote: 'Pre-long-run mode (low DOMS · 2 sets)',
    };
  }

  return suggestion;
}

/**
 * Extracts chronological (newest first) completed history entries for one exercise.
 */
export function getExerciseHistory(
  exerciseId: string,
  completedWorkouts: Workout[]
): ExerciseHistoryEntry[] {
  const entries: ExerciseHistoryEntry[] = [];
  const sorted = [...completedWorkouts]
    .filter((w) => Boolean(w.completedAt))
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());

  for (const w of sorted) {
    const match = w.exercises.find((e) => e.exerciseId === exerciseId);
    if (!match) continue;
    const workingSets = match.sets.filter((s) => !s.isWarmup && s.completed);
    if (workingSets.length === 0) continue;

    let topWeight = 0;
    let topReps = 0;
    let bestEstimated1RM = 0;
    let totalVolume = 0;

    for (const s of workingSets) {
      totalVolume += s.weight * s.reps;
      const e1rm = estimate1RM(s.weight, s.reps);
      if (e1rm > bestEstimated1RM) bestEstimated1RM = e1rm;
      if (s.weight > topWeight || (s.weight === topWeight && s.reps > topReps)) {
        topWeight = s.weight;
        topReps = s.reps;
      }
    }

    entries.push({
      workoutId: w.id,
      completedAt: w.completedAt!,
      effortRating: match.effortRating,
      workingSets,
      topWeight,
      topReps,
      bestEstimated1RM,
      totalVolume,
    });
  }

  return entries;
}

/**
 * Computes Compound (5-8) vs Isolation (8-12) double-progression targets,
 * respecting dumbbell rack caps, BW+ progression, and Marathon/Deload modifiers.
 */
export function suggestExerciseTargets(
  exercise: ExerciseDef,
  completedWorkouts: Workout[],
  settings: UserSettings
): TargetSuggestion {
  const isCompound = exercise.category === 'compound';
  const targetRepMin = isCompound ? settings.compoundRepMin : settings.isolationRepMin;
  const targetRepMax = isCompound ? settings.compoundRepMax : settings.isolationRepMax;
  const restSec = isCompound ? settings.compoundRestSec : settings.isolationRestSec;

  const baseProfile = getMuscleProgressionProfile(exercise, settings.units, 0);
  const history = getExerciseHistory(exercise.id, completedWorkouts);
  if (history.length === 0) {
    const startWeight = defaultStartingWeight(exercise, settings);
    const startReps = Math.round((targetRepMin + targetRepMax) / 2);
    const startRangeLabel = formatTargetRangeLabel({
      weightMin: startWeight,
      weightMax: startWeight,
      repMin: targetRepMin,
      repMax: targetRepMax,
      exercise,
      units: settings.units,
    });
    return applyTrainingModifier(
      {
        suggestedWeight: startWeight,
        suggestedWeightMax: startWeight,
        suggestedReps: startReps,
        goalRepMin: targetRepMin,
        goalRepMax: targetRepMax,
        targetRepMin,
        targetRepMax,
        targetRangeLabel: startRangeLabel,
        muscleTier: baseProfile.tier,
        weightIncrement: baseProfile.manualStep,
        restSec,
        progressionNote: 'First session — find your 1–2 RIR working weight',
        progressionBadge: 'new',
        lastSessionSummary: null,
      },
      exercise,
      settings
    );
  }

  const last = history[0];
  const sets = last.workingSets;
  const avgWeight = sets.reduce((sum, s) => sum + s.weight, 0) / sets.length;
  const workingWeight = roundWeight(last.topWeight || avgWeight, baseProfile.manualStep);
  const profile = getMuscleProgressionProfile(exercise, settings.units, workingWeight);

  const allSetsHitTop = sets.every((s) => s.reps >= targetRepMax);
  const setsAtTop = sets.filter((s) => s.reps >= targetRepMax).length;
  const minRepsHit = Math.min(...sets.map((s) => s.reps));
  const maxRepsHit = Math.max(...sets.map((s) => s.reps));
  const totalReps = sets.reduce((sum, s) => sum + s.reps, 0);
  const avgReps = Math.round(totalReps / sets.length);
  const exceededRepCeiling =
    (allSetsHitTop && sets.some((s) => s.reps > targetRepMax)) ||
    (totalReps > sets.length * targetRepMax && minRepsHit >= targetRepMin);
  const unitShort = settings.units === 'kg' ? 'kg' : 'lb';
  const weightTag =
    exercise.loadType === 'bodyweight_plus'
      ? last.topWeight > 0
        ? `BW+${last.topWeight}${unitShort}`
        : 'BW'
      : exercise.loadType === 'dumbbell'
      ? `${last.topWeight}${unitShort}${exercise.dumbbellMode === 'single' ? ' (1 DB)' : ' ea'}`
      : `${last.topWeight}${unitShort}`;
  const lastSummary = `${weightTag} × ${sets.map((s) => s.reps).join('/')}`;

  const dbCap =
    exercise.loadType === 'dumbbell' && settings.maxDumbbellWeight > 0
      ? settings.maxDumbbellWeight
      : null;
  const cappedCurrent = dbCap !== null ? Math.min(workingWeight, dbCap) : workingWeight;

  let baseSuggestion: TargetSuggestion;

  if (exceededRepCeiling || (allSetsHitTop && last.effortRating !== 'hard')) {
    if (dbCap !== null && workingWeight >= dbCap) {
      const repCapBoost = Math.min(targetRepMax + 2, avgReps + 1);
      const goalRepMax = repCapBoost + 1;
      const targetRangeLabel = formatTargetRangeLabel({
        weightMin: dbCap,
        weightMax: dbCap,
        repMin: repCapBoost,
        repMax: goalRepMax,
        exercise,
        units: settings.units,
      });
      baseSuggestion = {
        suggestedWeight: dbCap,
        suggestedWeightMax: dbCap,
        suggestedReps: repCapBoost,
        goalRepMin: repCapBoost,
        goalRepMax,
        targetRepMin,
        targetRepMax,
        targetRangeLabel,
        muscleTier: profile.tier,
        weightIncrement: profile.manualStep,
        restSec,
        progressionNote: `At ${dbCap} ${settings.units} DB cap → push ${repCapBoost}–${goalRepMax} reps / slow tempo`,
        progressionBadge: 'up_reps',
        lastSessionSummary: lastSummary,
      };
    } else if (last.effortRating === 'hard') {
      // Exceeded rep ceiling even though rated hard: take a single conservative manualStep bump
      const rawNextWeight = workingWeight + profile.manualStep;
      const cappedWeight = dbCap !== null ? Math.min(rawNextWeight, dbCap) : rawNextWeight;
      const actualBump = cappedWeight - workingWeight;
      const goalRepMin = targetRepMin;
      const goalRepMax = Math.min(targetRepMax, targetRepMin + 1);
      const targetRangeLabel = formatTargetRangeLabel({
        weightMin: cappedWeight,
        weightMax: cappedWeight,
        repMin: goalRepMin,
        repMax: goalRepMax,
        exercise,
        units: settings.units,
      });
      const progressionNote =
        exercise.loadType === 'bodyweight_plus' && workingWeight === 0
          ? `Exceeded ${targetRepMax} BW reps (${maxRepsHit}) → add +${actualBump} ${settings.units}`
          : `Exceeded ${targetRepMax}-rep cap (${maxRepsHit} reps) → +${actualBump} ${settings.units}`;
      baseSuggestion = {
        suggestedWeight: cappedWeight,
        suggestedWeightMax: cappedWeight,
        suggestedReps: goalRepMin,
        goalRepMin,
        goalRepMax,
        targetRepMin,
        targetRepMax,
        targetRangeLabel,
        muscleTier: profile.tier,
        weightIncrement: profile.manualStep,
        restSec,
        progressionNote,
        progressionBadge: 'up_weight',
        lastSessionSummary: lastSummary,
      };
    } else {
      const bump =
        last.effortRating === 'easy' &&
        profile.tier !== 'small_isolation' &&
        (exercise.loadType === 'barbell' || exercise.loadType === 'machine')
          ? Math.max(profile.progressionStep, profile.manualStep * 2)
          : profile.progressionStep;
      const rawNextWeight = workingWeight + bump;
      const cappedWeight = dbCap !== null ? Math.min(rawNextWeight, dbCap) : rawNextWeight;
      const rawMax = cappedWeight + profile.stretchStep;
      const suggestedWeightMax = dbCap !== null ? Math.min(rawMax, dbCap) : rawMax;
      const relJump = workingWeight > 0 ? (cappedWeight - workingWeight) / workingWeight : 0;

      let goalRepMin: number;
      let goalRepMax: number;
      let suggestedReps: number;
      if (workingWeight > 0 && relJump >= 0.1) {
        goalRepMin = targetRepMin;
        goalRepMax = Math.min(targetRepMax, targetRepMin + 2);
        suggestedReps = Math.min(goalRepMax, targetRepMin + 1);
      } else {
        goalRepMin = Math.min(targetRepMax, targetRepMin + 1);
        goalRepMax = Math.min(
          targetRepMax,
          targetRepMin + 2 + (last.effortRating === 'easy' ? 1 : 0)
        );
        suggestedReps = goalRepMin;
      }

      const targetRangeLabel = formatTargetRangeLabel({
        weightMin: cappedWeight,
        weightMax: suggestedWeightMax,
        repMin: goalRepMin,
        repMax: goalRepMax,
        exercise,
        units: settings.units,
      });
      const progressionNote =
        exercise.loadType === 'bodyweight_plus' && workingWeight === 0
          ? `Hit ${targetRepMax} BW reps → shoot for ${targetRangeLabel}`
          : exceededRepCeiling
          ? `Exceeded ${targetRepMax}-rep cap (${maxRepsHit} reps) → shoot for ${targetRangeLabel}`
          : `Hit ${targetRepMax} reps → shoot for ${targetRangeLabel}`;
      baseSuggestion = {
        suggestedWeight: cappedWeight,
        suggestedWeightMax,
        suggestedReps,
        goalRepMin,
        goalRepMax,
        targetRepMin,
        targetRepMax,
        targetRangeLabel,
        muscleTier: profile.tier,
        weightIncrement: profile.manualStep,
        restSec,
        progressionNote,
        progressionBadge: 'up_weight',
        lastSessionSummary: lastSummary,
      };
    }
  } else if (last.effortRating === 'hard') {
    const suggestedReps = allSetsHitTop
      ? targetRepMax
      : Math.max(targetRepMin, Math.min(targetRepMax, minRepsHit));
    const goalRepMax = Math.min(targetRepMax, Math.max(suggestedReps, avgReps));
    const targetRangeLabel = formatTargetRangeLabel({
      weightMin: cappedCurrent,
      weightMax: cappedCurrent,
      repMin: suggestedReps,
      repMax: goalRepMax,
      exercise,
      units: settings.units,
    });
    baseSuggestion = {
      suggestedWeight: cappedCurrent,
      suggestedWeightMax: cappedCurrent,
      suggestedReps,
      goalRepMin: suggestedReps,
      goalRepMax,
      targetRepMin,
      targetRepMax,
      targetRangeLabel,
      muscleTier: profile.tier,
      weightIncrement: profile.manualStep,
      restSec,
      progressionNote: allSetsHitTop
        ? `Hit ${targetRepMax} reps (felt hard) — own cleanly before bumping`
        : 'Last felt hard — hold weight & own clean reps',
      progressionBadge: 'hold',
      lastSessionSummary: lastSummary,
    };
  } else if (
    last.effortRating === 'easy' &&
    (workingWeight > 0 || exercise.loadType === 'bodyweight_plus')
  ) {
    if (dbCap !== null && workingWeight >= dbCap) {
      const repCapBoost = Math.min(targetRepMax + 2, avgReps + 1);
      const goalRepMax = repCapBoost + 1;
      const targetRangeLabel = formatTargetRangeLabel({
        weightMin: dbCap,
        weightMax: dbCap,
        repMin: repCapBoost,
        repMax: goalRepMax,
        exercise,
        units: settings.units,
      });
      baseSuggestion = {
        suggestedWeight: dbCap,
        suggestedWeightMax: dbCap,
        suggestedReps: repCapBoost,
        goalRepMin: repCapBoost,
        goalRepMax,
        targetRepMin,
        targetRepMax,
        targetRangeLabel,
        muscleTier: profile.tier,
        weightIncrement: profile.manualStep,
        restSec,
        progressionNote: `At ${dbCap} ${settings.units} DB cap → push ${repCapBoost}–${goalRepMax} reps`,
        progressionBadge: 'up_reps',
        lastSessionSummary: lastSummary,
      };
    } else if (
      profile.tier === 'small_isolation' &&
      exercise.loadType === 'dumbbell' &&
      workingWeight > 0 &&
      profile.progressionStep / workingWeight > 0.12 &&
      avgReps < targetRepMax - 1
    ) {
      const rawNextWeight = workingWeight + profile.progressionStep;
      const cappedNext = dbCap !== null ? Math.min(rawNextWeight, dbCap) : rawNextWeight;
      const goalRepMin = Math.min(targetRepMax, avgReps + 1);
      const targetRangeLabel = formatTargetRangeLabel({
        weightMin: cappedCurrent,
        weightMax: cappedNext,
        repMin: goalRepMin,
        repMax: targetRepMax,
        exercise,
        units: settings.units,
      });
      baseSuggestion = {
        suggestedWeight: cappedCurrent,
        suggestedWeightMax: cappedNext,
        suggestedReps: targetRepMax,
        goalRepMin,
        goalRepMax: targetRepMax,
        targetRepMin,
        targetRepMax,
        targetRangeLabel,
        muscleTier: profile.tier,
        weightIncrement: profile.manualStep,
        restSec,
        progressionNote: `Last felt easy → shoot for ${targetRangeLabel}`,
        progressionBadge: 'up_reps',
        lastSessionSummary: lastSummary,
      };
    } else {
      const rawNextWeight = workingWeight + profile.progressionStep;
      const cappedWeight = dbCap !== null ? Math.min(rawNextWeight, dbCap) : rawNextWeight;
      const rawStretch = cappedWeight + profile.stretchStep;
      const suggestedWeightMax = dbCap !== null ? Math.min(rawStretch, dbCap) : rawStretch;
      const goalRepMin = Math.max(targetRepMin, avgReps);
      const goalRepMax = Math.min(targetRepMax, goalRepMin + 1);
      const targetRangeLabel = formatTargetRangeLabel({
        weightMin: cappedWeight,
        weightMax: suggestedWeightMax,
        repMin: goalRepMin,
        repMax: goalRepMax,
        exercise,
        units: settings.units,
      });
      baseSuggestion = {
        suggestedWeight: cappedWeight,
        suggestedWeightMax,
        suggestedReps: goalRepMin,
        goalRepMin,
        goalRepMax,
        targetRepMin,
        targetRepMax,
        targetRangeLabel,
        muscleTier: profile.tier,
        weightIncrement: profile.manualStep,
        restSec,
        progressionNote: `Last felt easy → shoot for ${targetRangeLabel}`,
        progressionBadge: 'up_weight',
        lastSessionSummary: lastSummary,
      };
    }
  } else if (
    setsAtTop >= Math.ceil(sets.length / 2) &&
    minRepsHit >= targetRepMax - 1 &&
    !allSetsHitTop
  ) {
    // Near-ceiling stretch: e.g. 8/8/7 on 5-8 or 12/11 on 8-12 -> offer stretch weight option
    const rawStretch = workingWeight + profile.progressionStep;
    const stretchW = dbCap !== null ? Math.min(rawStretch, dbCap) : rawStretch;
    const goalRepMin = Math.max(targetRepMin, targetRepMax - 1);
    const goalRepMax = targetRepMax;
    const stretchReps = Math.min(targetRepMax, targetRepMin + 1);
    const targetRangeLabel =
      stretchW > cappedCurrent
        ? `${formatWeightDisplay(
            cappedCurrent,
            exercise.loadType,
            settings.units,
            exercise.dumbbellMode
          )} × ${targetRepMax} (or ${formatWeightDisplay(
            stretchW,
            exercise.loadType,
            settings.units,
            exercise.dumbbellMode
          )} × ${stretchReps})`
        : formatTargetRangeLabel({
            weightMin: cappedCurrent,
            weightMax: cappedCurrent,
            repMin: goalRepMin,
            repMax: goalRepMax,
            exercise,
            units: settings.units,
          });
    baseSuggestion = {
      suggestedWeight: cappedCurrent,
      suggestedWeightMax: stretchW,
      suggestedReps: targetRepMax,
      goalRepMin,
      goalRepMax,
      targetRepMin,
      targetRepMax,
      targetRangeLabel,
      muscleTier: profile.tier,
      weightIncrement: profile.manualStep,
      restSec,
      progressionNote: `Nearly cleared ${targetRepMax}s → shoot for ${targetRangeLabel}`,
      progressionBadge: 'up_reps',
      lastSessionSummary: lastSummary,
    };
  } else {
    const goalRepMin = Math.min(
      targetRepMax,
      Math.max(targetRepMin, minRepsHit < avgReps ? avgReps : avgReps + 1)
    );
    const goalRepMax = Math.min(targetRepMax, goalRepMin + 1);
    const targetRangeLabel = formatTargetRangeLabel({
      weightMin: cappedCurrent,
      weightMax: cappedCurrent,
      repMin: goalRepMin,
      repMax: goalRepMax,
      exercise,
      units: settings.units,
    });
    baseSuggestion = {
      suggestedWeight: cappedCurrent,
      suggestedWeightMax: cappedCurrent,
      suggestedReps: goalRepMin,
      goalRepMin,
      goalRepMax,
      targetRepMin,
      targetRepMax,
      targetRangeLabel,
      muscleTier: profile.tier,
      weightIncrement: profile.manualStep,
      restSec,
      progressionNote: `Double progression → shoot for ${targetRangeLabel}`,
      progressionBadge: 'up_reps',
      lastSessionSummary: lastSummary,
    };
  }

  return applyTrainingModifier(baseSuggestion, exercise, settings);
}

/**
 * Generates 2 ramping warmup sets (~50% x 6 and ~75% x 3) for heavy compound openers.
 */
export function generateWarmupSets(
  workingWeight: number,
  exercise: ExerciseDef,
  settings: UserSettings
): Array<{ weight: number; reps: number }> {
  if (workingWeight <= 0 || exercise.loadType === 'band' || exercise.loadType === 'bodyweight_plus') {
    return [];
  }

  const step = settings.units === 'kg' ? 2.5 : 5;
  const floor = exercise.loadType === 'barbell' ? settings.barbellWeight : step;

  if (workingWeight <= floor * 1.15) {
    return [{ weight: floor, reps: 6 }];
  }

  const w1 = Math.max(floor, roundWeight(workingWeight * 0.5, step));
  const w2 = Math.max(w1, roundWeight(workingWeight * 0.75, step));

  if (w1 === w2) {
    return [{ weight: w1, reps: 6 }];
  }

  return [
    { weight: w1, reps: 6 },
    { weight: w2, reps: 3 },
  ];
}

/**
 * Checks if a completed working set sets an all-time PR (supports weighted & BW-only lifts).
 */
export function detectSetPR(
  exerciseId: string,
  weight: number,
  reps: number,
  completedWorkouts: Workout[]
): boolean {
  if (reps <= 0 || weight < 0) return false;
  const history = getExerciseHistory(exerciseId, completedWorkouts);
  if (history.length === 0) return false;

  if (weight === 0) {
    let bestZeroReps = 0;
    for (const h of history) {
      for (const s of h.workingSets) {
        if (s.weight > 0) return false; // Already moved beyond bodyweight-only
        if (s.reps > bestZeroReps) bestZeroReps = s.reps;
      }
    }
    return reps > bestZeroReps;
  }

  const currentE1RM = estimate1RM(weight, reps);
  const historicalBestE1RM = Math.max(...history.map((h) => h.bestEstimated1RM));
  if (currentE1RM > historicalBestE1RM) return true;

  for (const h of history) {
    for (const s of h.workingSets) {
      if (s.weight >= weight && s.reps >= reps) {
        return false;
      }
    }
  }
  return true;
}
