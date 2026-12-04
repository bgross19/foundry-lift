import { formatWeightDisplay } from '../engine/progression';
import type { ExerciseDef, Units, WorkoutExercise } from '../types/workout';

/**
 * Returns true once all working sets (or all sets if none are working) are completed.
 */
export function isExerciseCompleted(ex: WorkoutExercise): boolean {
  const working = ex.sets.filter((s) => !s.isWarmup);
  const target = working.length > 0 ? working : ex.sets;
  return target.length > 0 && target.every((s) => s.completed);
}

/**
 * Finds the next incomplete exercise ID to focus, prioritizing exercises after
 * `justCompletedId` before wrapping to the start of the workout.
 */
export function findNextIncompleteExerciseId(
  exercises: WorkoutExercise[],
  justCompletedId?: string
): string | null {
  if (justCompletedId) {
    const startIdx = exercises.findIndex((ex) => ex.id === justCompletedId);
    if (startIdx >= 0) {
      const after = exercises.slice(startIdx + 1).find((ex) => !isExerciseCompleted(ex));
      if (after) return after.id;
    }
  }
  const first = exercises.find((ex) => !isExerciseCompleted(ex));
  return first ? first.id : null;
}

/**
 * Summarizes completed set counts, PR count, and top set label for a minimized lift card.
 */
export function summarizeCompletedExercise(
  ex: WorkoutExercise,
  def: ExerciseDef,
  units: Units,
  isTimed = false
): {
  completedSets: number;
  totalSets: number;
  bestSetLabel: string | null;
  prCount: number;
} {
  const working = ex.sets.filter((s) => !s.isWarmup);
  const target = working.length > 0 ? working : ex.sets;
  const completed = target.filter((s) => s.completed);
  const prCount = target.filter((s) => s.isPr).length;

  let best = completed[0] ?? null;
  for (const s of completed.slice(1)) {
    const sWeight = Number(s.weight) || 0;
    const bestWeight = Number(best.weight) || 0;
    if (
      sWeight > bestWeight ||
      (sWeight === bestWeight && (Number(s.reps) || 0) > (Number(best.reps) || 0))
    ) {
      best = s;
    }
  }

  let bestSetLabel: string | null = null;
  if (best) {
    const weightNum = Number(best.weight) || 0;
    if (isTimed) {
      bestSetLabel =
        weightNum > 0
          ? `${formatWeightDisplay(best.weight, def.loadType, units, def.dumbbellMode)} × ${best.reps}s`
          : `${best.reps}s`;
    } else {
      bestSetLabel = `${formatWeightDisplay(best.weight, def.loadType, units, def.dumbbellMode)} × ${best.reps}`;
    }
  }

  return {
    completedSets: completed.length,
    totalSets: target.length,
    bestSetLabel,
    prCount,
  };
}
