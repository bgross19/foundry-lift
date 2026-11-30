import { EXERCISE_MAP } from '../data/exercises';
import { MUSCLE_LABELS, SPLITS } from '../data/splits';
import type { MuscleFreshness, MuscleGroup, SplitDayDef, SplitId, Workout } from '../types/workout';

const ALL_MUSCLES = Object.keys(MUSCLE_LABELS) as MuscleGroup[];

const EFFORT_RECOVERY_HOURS: Record<string, number> = {
  easy: 42,
  target: 56,
  hard: 72,
};

/**
 * Computes recovery percentage (0..100) and weekly working sets per muscle group.
 */
export function calculateMuscleFreshness(
  workouts: Workout[],
  nowMs: number = Date.now()
): Record<MuscleGroup, MuscleFreshness> {
  const result = {} as Record<MuscleGroup, MuscleFreshness>;

  for (const muscle of ALL_MUSCLES) {
    result[muscle] = {
      muscle,
      freshnessPct: 100,
      lastTrainedAt: null,
      weeklyWorkingSets: 0,
    };
  }

  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const fatigueByMuscle: Record<MuscleGroup, number> = Object.fromEntries(
    ALL_MUSCLES.map((m) => [m, 0])
  ) as Record<MuscleGroup, number>;

  const completed = workouts
    .filter((w) => Boolean(w.completedAt))
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());

  for (const w of completed) {
    const completedMs = new Date(w.completedAt!).getTime();
    const hoursAgo = Math.max(0, (nowMs - completedMs) / (1000 * 60 * 60));
    const isThisWeek = completedMs >= sevenDaysAgoMs;

    for (const ex of w.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      if (!def) continue;

      const workingSets = ex.sets.filter((s) => !s.isWarmup && s.completed).length;
      if (workingSets === 0) continue;

      const recoveryWindow = EFFORT_RECOVERY_HOURS[ex.effortRating ?? 'target'] ?? 56;
      const timeDecay = Math.max(0, 1 - hoursAgo / recoveryWindow);

      const applyStimulus = (muscle: MuscleGroup, weightFactor: number) => {
        if (!result[muscle].lastTrainedAt) {
          result[muscle].lastTrainedAt = w.completedAt;
        }
        if (isThisWeek && weightFactor === 1) {
          result[muscle].weeklyWorkingSets += workingSets;
        }
        if (timeDecay > 0) {
          // 3 working sets at 100% recency => ~39% fatigue; 6 sets => ~78% fatigue
          fatigueByMuscle[muscle] += workingSets * 13 * weightFactor * timeDecay;
        }
      };

      for (const m of def.primaryMuscles) applyStimulus(m, 1);
      for (const m of def.secondaryMuscles) applyStimulus(m, 0.45);
    }
  }

  for (const muscle of ALL_MUSCLES) {
    const clamped = Math.max(5, Math.min(100, Math.round(100 - fatigueByMuscle[muscle])));
    result[muscle].freshnessPct = clamped;
  }

  return result;
}

/**
 * Recommends the next training day in a split based on rotation & muscle freshness.
 */
export function recommendNextDay(
  splitId: SplitId,
  workouts: Workout[],
  nowMs: number = Date.now()
): SplitDayDef {
  const split = SPLITS[splitId];
  if (split.days.length <= 1) return split.days[0];

  const completed = workouts
    .filter((w) => Boolean(w.completedAt))
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());

  // If the last workout belongs to the current split, rotate cleanly to the next day in cycle
  const lastMatchingSplit = completed.find((w) => w.splitId === splitId);
  if (lastMatchingSplit) {
    const lastIdx = split.days.findIndex((d) => d.key === lastMatchingSplit.dayKey);
    if (lastIdx !== -1) {
      return split.days[(lastIdx + 1) % split.days.length];
    }
  }

  // Otherwise pick whichever day's target muscles have the highest average freshness
  const freshness = calculateMuscleFreshness(workouts, nowMs);
  let bestDay = split.days[0];
  let bestScore = -1;

  for (const day of split.days) {
    const avg =
      day.targetMuscles.reduce((sum, m) => sum + freshness[m].freshnessPct, 0) /
      Math.max(1, day.targetMuscles.length);
    if (avg > bestScore) {
      bestScore = avg;
      bestDay = day;
    }
  }

  return bestDay;
}
