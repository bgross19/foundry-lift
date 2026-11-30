import type {
  EffortRating,
  ExerciseDef,
  Units,
  UserSettings,
  Workout,
  WorkoutSet,
} from '../types/workout';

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
  // Dumbbell
  if (exercise.category === 'compound') return isKg ? 15 : 35;
  return isKg ? 10 : 20;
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
 * Computes Huberman Compound (5-8) vs Isolation (8-12) double-progression targets.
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
    return {
      suggestedWeight: startWeight,
      suggestedReps: Math.round((targetRepMin + targetRepMax) / 2),
      targetRepMin,
      targetRepMax,
      restSec,
      progressionNote: 'First session — find your 1–2 RIR working weight',
      progressionBadge: 'new',
      lastSessionSummary: null,
    };
  }

  const last = history[0];
  const sets = last.workingSets;
  const avgWeight = sets.reduce((sum, s) => sum + s.weight, 0) / sets.length;
  const step = getWeightIncrement(exercise, settings.units);
  const workingWeight = roundWeight(last.topWeight || avgWeight, step);

  const allSetsHitTop = sets.every((s) => s.reps >= targetRepMax);
  const minRepsHit = Math.min(...sets.map((s) => s.reps));
  const avgReps = Math.round(sets.reduce((sum, s) => sum + s.reps, 0) / sets.length);
  const lastSummary = `${last.topWeight}${settings.units === 'kg' ? 'kg' : 'lb'} × ${sets
    .map((s) => s.reps)
    .join('/')}`;

  // Effort-aware double progression aligned with Huberman 80/20 rule
  if (last.effortRating === 'hard' && !allSetsHitTop) {
    return {
      suggestedWeight: workingWeight,
      suggestedReps: Math.max(targetRepMin, Math.min(targetRepMax, minRepsHit)),
      targetRepMin,
      targetRepMax,
      restSec,
      progressionNote: 'Last felt hard — hold weight & own clean reps',
      progressionBadge: 'hold',
      lastSessionSummary: lastSummary,
    };
  }

  if (allSetsHitTop && last.effortRating !== 'hard') {
    const bump =
      last.effortRating === 'easy' && exercise.loadType === 'barbell' ? step * 2 : step;
    const nextWeight = workingWeight + bump;
    return {
      suggestedWeight: nextWeight,
      suggestedReps: targetRepMin,
      targetRepMin,
      targetRepMax,
      restSec,
      progressionNote: `Hit ${targetRepMax} reps across sets → +${bump} ${settings.units}`,
      progressionBadge: 'up_weight',
      lastSessionSummary: lastSummary,
    };
  }

  if (last.effortRating === 'easy' && workingWeight > 0) {
    const nextWeight = workingWeight + step;
    return {
      suggestedWeight: nextWeight,
      suggestedReps: Math.max(targetRepMin, avgReps),
      targetRepMin,
      targetRepMax,
      restSec,
      progressionNote: `Last felt easy → bump +${step} ${settings.units}`,
      progressionBadge: 'up_weight',
      lastSessionSummary: lastSummary,
    };
  }

  const nextReps = Math.min(targetRepMax, Math.max(targetRepMin, minRepsHit + 1));
  return {
    suggestedWeight: workingWeight,
    suggestedReps: nextReps,
    targetRepMin,
    targetRepMax,
    restSec,
    progressionNote: `Double progression: push toward ${nextReps} reps`,
    progressionBadge: 'up_reps',
    lastSessionSummary: lastSummary,
  };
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
 * Checks if a completed working set sets an all-time PR (highest E1RM or weight at >= reps).
 */
export function detectSetPR(
  exerciseId: string,
  weight: number,
  reps: number,
  completedWorkouts: Workout[]
): boolean {
  if (reps <= 0 || weight <= 0) return false;
  const history = getExerciseHistory(exerciseId, completedWorkouts);
  if (history.length === 0) return false; // First-ever session establishes baseline rather than false PR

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
