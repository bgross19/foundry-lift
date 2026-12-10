import { formatWeightDisplay } from '../engine/progression';
import type {
  ExerciseDef,
  MuscleFreshness,
  MuscleGroup,
  Units,
  Workout,
  WorkoutExercise,
} from '../types/workout';

/**
 * Returns the count of completed working sets (or all completed sets if none are working).
 */
export function countCompletedWorkingSets(ex: WorkoutExercise): number {
  const working = ex.sets.filter((s) => !s.isWarmup);
  const target = working.length > 0 ? working : ex.sets;
  return target.filter((s) => s.completed).length;
}

/**
 * Returns true once all working sets (or all sets if none are working) are completed.
 */
export function isExerciseCompleted(ex: WorkoutExercise): boolean {
  const working = ex.sets.filter((s) => !s.isWarmup);
  const target = working.length > 0 ? working : ex.sets;
  return target.length > 0 && target.every((s) => s.completed);
}

/**
 * Finds the partner lift in the same superset that still needs to complete the
 * current round, prioritizing lifts below `justUpdatedId` before wrapping upward.
 */
export function findNextSupersetPartnerId(
  exercises: WorkoutExercise[],
  justUpdatedId: string
): string | null {
  const currentIdx = exercises.findIndex((ex) => ex.id === justUpdatedId);
  if (currentIdx === -1) return null;

  const current = exercises[currentIdx];
  if (!current.supersetGroup) return null;

  const currentCompleted = countCompletedWorkingSets(current);
  if (currentCompleted <= 0) return null;

  const isBehindAndIncomplete = (other: WorkoutExercise): boolean =>
    other.id !== current.id &&
    other.supersetGroup === current.supersetGroup &&
    !isExerciseCompleted(other) &&
    countCompletedWorkingSets(other) < currentCompleted;

  const after = exercises.slice(currentIdx + 1).find(isBehindAndIncomplete);
  if (after) return after.id;

  const before = exercises.slice(0, currentIdx).find(isBehindAndIncomplete);
  return before ? before.id : null;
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

export const HOLD_COUNTDOWN_SEC = 3;

export interface HoldTimerSnapshot {
  phase: 'countdown' | 'holding' | 'target_reached';
  countdownRemainingSec: number;
  elapsedSec: number;
}

/**
 * Computes the current hold-timer phase (`countdown`, `holding`, or `target_reached`),
 * remaining get-ready seconds, and active hold elapsed seconds.
 */
export function computeHoldTimerSnapshot(
  startedAtMs: number,
  targetSec: number,
  nowMs: number
): HoldTimerSnapshot {
  const diffUntilStartMs = startedAtMs - nowMs;
  if (diffUntilStartMs > 0) {
    return {
      phase: 'countdown',
      countdownRemainingSec: Math.ceil(diffUntilStartMs / 1000),
      elapsedSec: 0,
    };
  }
  const elapsedSec = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  return {
    phase: elapsedSec >= targetSec ? 'target_reached' : 'holding',
    countdownRemainingSec: 0,
    elapsedSec,
  };
}

export interface DesktopStudioMetrics {
  avgTargetReadinessPct: number;
  totalWorkingSets: number;
  estimatedMinutes: number;
  sessionsThisWeek: number;
  weeklyGoal: number;
  mostFatiguedMuscle: { muscle: MuscleGroup; pct: number } | null;
}

export function computeDesktopStudioMetrics(params: {
  previewWorkout: Workout;
  targetMuscles: MuscleGroup[];
  freshness: Record<MuscleGroup, MuscleFreshness>;
  completedWorkouts: Workout[];
  weeklySessionGoal: number;
  nowMs?: number;
}): DesktopStudioMetrics {
  const {
    previewWorkout,
    targetMuscles,
    freshness,
    completedWorkouts,
    weeklySessionGoal,
    nowMs = Date.now(),
  } = params;

  const avgTargetReadinessPct =
    targetMuscles.length > 0
      ? Math.round(
          targetMuscles.reduce(
            (sum, m) => sum + (freshness[m]?.freshnessPct ?? 100),
            0
          ) / targetMuscles.length
        )
      : 100;

  let totalWorkingSets = 0;
  let activeAndRestSec = 300;
  for (const ex of previewWorkout.exercises) {
    const workingCount = ex.sets.filter((s) => !s.isWarmup).length;
    totalWorkingSets += workingCount;
    activeAndRestSec += workingCount * (45 + (ex.restSec || 90));
  }
  const estimatedMinutes = Math.max(15, Math.round(activeAndRestSec / 60));

  const sevenDaysAgoMs = nowMs - 7 * 86400 * 1000;
  const sessionsThisWeek = completedWorkouts.filter((w) => {
    if (!w.completedAt) return false;
    const t = new Date(w.completedAt).getTime();
    return t >= sevenDaysAgoMs && t <= nowMs;
  }).length;

  let mostFatiguedMuscle: { muscle: MuscleGroup; pct: number } | null = null;
  for (const m of Object.keys(freshness) as MuscleGroup[]) {
    if (m === 'neck') continue;
    const pct = freshness[m]?.freshnessPct ?? 100;
    if (pct < 80 && (!mostFatiguedMuscle || pct < mostFatiguedMuscle.pct)) {
      mostFatiguedMuscle = { muscle: m, pct };
    }
  }

  return {
    avgTargetReadinessPct,
    totalWorkingSets,
    estimatedMinutes,
    sessionsThisWeek,
    weeklyGoal: Math.max(1, weeklySessionGoal || 4),
    mostFatiguedMuscle,
  };
}
