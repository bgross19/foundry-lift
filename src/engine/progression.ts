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

export interface TargetSuggestion {
  suggestedWeight: number;
  suggestedReps: number;
  targetRepMin: number;
  targetRepMax: number;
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

function getWeightIncrement(exercise: ExerciseDef, units: Units): number {
  if (units === 'kg') {
    return exercise.loadType === 'barbell' || exercise.loadType === 'machine' ? 2.5 : 2;
  }
  if (exercise.loadType === 'dumbbell') return 5;
  if (exercise.loadType === 'barbell' || exercise.loadType === 'machine') return 5;
  return 2.5;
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
  const step = getWeightIncrement(exercise, settings.units);
  const floor = exercise.loadType === 'barbell' ? settings.barbellWeight : 0;

  if (settings.trainingModifier === 'deload') {
    const scaled =
      suggestion.suggestedWeight > 0
        ? Math.max(floor, roundWeight(suggestion.suggestedWeight * 0.85, step))
        : 0;
    return {
      ...suggestion,
      suggestedWeight: scaled,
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

  const history = getExerciseHistory(exercise.id, completedWorkouts);
  if (history.length === 0) {
    const startWeight = defaultStartingWeight(exercise, settings);
    return applyTrainingModifier(
      {
        suggestedWeight: startWeight,
        suggestedReps: Math.round((targetRepMin + targetRepMax) / 2),
        targetRepMin,
        targetRepMax,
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
  const step = getWeightIncrement(exercise, settings.units);
  const workingWeight = roundWeight(last.topWeight || avgWeight, step);

  const allSetsHitTop = sets.every((s) => s.reps >= targetRepMax);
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

  let baseSuggestion: TargetSuggestion;

  if (exceededRepCeiling || (allSetsHitTop && last.effortRating !== 'hard')) {
    const bump =
      last.effortRating === 'easy' && exercise.loadType === 'barbell' ? step * 2 : step;
    const rawNextWeight = workingWeight + bump;

    if (dbCap !== null && workingWeight >= dbCap) {
      const repCapBoost = Math.min(targetRepMax + 2, avgReps + 1);
      baseSuggestion = {
        suggestedWeight: dbCap,
        suggestedReps: repCapBoost,
        targetRepMin,
        targetRepMax,
        restSec,
        progressionNote: `At ${dbCap} ${settings.units} DB cap → push ${repCapBoost} reps / slow tempo`,
        progressionBadge: 'up_reps',
        lastSessionSummary: lastSummary,
      };
    } else {
      const cappedWeight = dbCap !== null ? Math.min(rawNextWeight, dbCap) : rawNextWeight;
      const actualBump = cappedWeight - workingWeight;
      const progressionNote =
        exceededRepCeiling && last.effortRating === 'hard'
          ? exercise.loadType === 'bodyweight_plus' && workingWeight === 0
            ? `Exceeded ${targetRepMax} BW reps (${maxRepsHit}) → add +${actualBump} ${settings.units}`
            : `Exceeded ${targetRepMax}-rep cap (${maxRepsHit} reps) → +${actualBump} ${settings.units}`
          : exercise.loadType === 'bodyweight_plus' && workingWeight === 0
          ? `Hit ${targetRepMax} BW reps → add +${actualBump} ${settings.units}`
          : `Hit ${targetRepMax} reps across sets → +${actualBump} ${settings.units}`;
      baseSuggestion = {
        suggestedWeight: cappedWeight,
        suggestedReps: targetRepMin,
        targetRepMin,
        targetRepMax,
        restSec,
        progressionNote,
        progressionBadge: 'up_weight',
        lastSessionSummary: lastSummary,
      };
    }
  } else if (last.effortRating === 'hard') {
    baseSuggestion = {
      suggestedWeight: dbCap ? Math.min(workingWeight, dbCap) : workingWeight,
      suggestedReps: allSetsHitTop
        ? targetRepMax
        : Math.max(targetRepMin, Math.min(targetRepMax, minRepsHit)),
      targetRepMin,
      targetRepMax,
      restSec,
      progressionNote: allSetsHitTop
        ? `Hit ${targetRepMax} reps (felt hard) — own cleanly before bumping`
        : 'Last felt hard — hold weight & own clean reps',
      progressionBadge: 'hold',
      lastSessionSummary: lastSummary,
    };
  } else if (last.effortRating === 'easy' && (workingWeight > 0 || exercise.loadType === 'bodyweight_plus')) {
    const rawNextWeight = workingWeight + step;
    if (dbCap !== null && workingWeight >= dbCap) {
      const repCapBoost = Math.min(targetRepMax + 2, avgReps + 1);
      baseSuggestion = {
        suggestedWeight: dbCap,
        suggestedReps: repCapBoost,
        targetRepMin,
        targetRepMax,
        restSec,
        progressionNote: `At ${dbCap} ${settings.units} DB cap → push ${repCapBoost} reps`,
        progressionBadge: 'up_reps',
        lastSessionSummary: lastSummary,
      };
    } else {
      const cappedWeight = dbCap !== null ? Math.min(rawNextWeight, dbCap) : rawNextWeight;
      baseSuggestion = {
        suggestedWeight: cappedWeight,
        suggestedReps: Math.max(targetRepMin, avgReps),
        targetRepMin,
        targetRepMax,
        restSec,
        progressionNote:
          exercise.loadType === 'bodyweight_plus' && workingWeight === 0
            ? `Last felt easy → add +${cappedWeight} ${settings.units}`
            : `Last felt easy → bump +${cappedWeight - workingWeight} ${settings.units}`,
        progressionBadge: 'up_weight',
        lastSessionSummary: lastSummary,
      };
    }
  } else {
    const nextReps = Math.min(targetRepMax, Math.max(targetRepMin, minRepsHit + 1));
    baseSuggestion = {
      suggestedWeight: dbCap ? Math.min(workingWeight, dbCap) : workingWeight,
      suggestedReps: nextReps,
      targetRepMin,
      targetRepMax,
      restSec,
      progressionNote: `Double progression: push toward ${nextReps} reps`,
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
