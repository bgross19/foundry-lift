import { buildExerciseMap } from '../data/exercises';
import { MOBILITY_DAY_KEY, MUSCLE_LABELS, PT_DAY_KEY, SPLITS } from '../data/splits';
import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  MuscleFreshness,
  MuscleGroup,
  SplitDayDef,
  SplitId,
  StravaRunSummary,
  Workout,
} from '../types/workout';
import { computeRunningLegFatigue, RUNNING_FATIGUE_MUSCLES } from './strava';

const ALL_MUSCLES = Object.keys(MUSCLE_LABELS) as MuscleGroup[];

const EFFORT_RECOVERY_HOURS: Record<string, number> = {
  easy: 42,
  target: 56,
  hard: 72,
};

export type HeatmapActivityKind = 'lift' | 'run' | 'mobility';

export interface HeatmapDay {
  dateKey: string;
  count: number;
  liftCount: number;
  runCount: number;
  mobilityCount: number;
  ptCount?: number;
  activities: HeatmapActivityKind[];
  workingSets: number;
  titles: string[];
  liftTitles: string[];
  runTitles: string[];
  mobilityTitles: string[];
  ptTitles?: string[];
  runDistanceMeters: number;
  isToday: boolean;
  isFuture: boolean;
}

export interface ConsistencyStats {
  weeks: HeatmapDay[][];
  currentWeeklyStreak: number;
  longestWeeklyStreak: number;
  totalWorkouts: number;
  totalLifts: number;
  totalRuns: number;
  totalMobility: number;
  totalPt?: number;
}

function toLocalDateKey(d: Date): string {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

function getMondayStart(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

/**
 * Computes recovery percentage (0..100) and weekly working sets per muscle group.
 */
export function calculateMuscleFreshness(
  workouts: Workout[],
  nowMs: number = Date.now(),
  customExercises: ExerciseDef[] = [],
  stravaRuns: StravaRunSummary[] = []
): Record<MuscleGroup, MuscleFreshness> {
  const exerciseMap = buildExerciseMap(customExercises);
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
    if (w.dayKey === MOBILITY_DAY_KEY || w.dayKey === PT_DAY_KEY) continue;
    const completedMs = new Date(w.completedAt!).getTime();
    const hoursAgo = Math.max(0, (nowMs - completedMs) / (1000 * 60 * 60));
    const isThisWeek = completedMs >= sevenDaysAgoMs;

    for (const ex of w.exercises) {
      const def = exerciseMap[ex.exerciseId];
      if (
        !def ||
        def.movementPattern === 'mobility' ||
        def.movementPattern === 'physical_therapy'
      ) {
        continue;
      }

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
          fatigueByMuscle[muscle] += workingSets * 13 * weightFactor * timeDecay;
        }
      };

      for (const m of def.primaryMuscles) applyStimulus(m, 1);
      for (const m of def.secondaryMuscles) applyStimulus(m, 0.45);
    }
  }

  if (stravaRuns.length > 0) {
    const runFatigue = computeRunningLegFatigue(stravaRuns, nowMs);
    for (const m of RUNNING_FATIGUE_MUSCLES) {
      const key = m as keyof typeof runFatigue.penalties;
      fatigueByMuscle[m] += runFatigue.penalties[key] ?? 0;
    }
  }

  for (const muscle of ALL_MUSCLES) {
    const clamped = Math.max(5, Math.min(100, Math.round(100 - fatigueByMuscle[muscle])));
    result[muscle].freshnessPct = clamped;
  }

  return result;
}

export interface WorkoutMuscleImpact {
  muscle: MuscleGroup;
  label: string;
  beforePct: number;
  afterPct: number;
  deltaPct: number;
}

/**
 * Computes readiness before vs. after a single workout so post-workout summaries
 * can show exact depletion per muscle (e.g. Quads: 100% -> 45% (-55%)).
 * Returns [] for pure Mobility or PT sessions.
 */
export function calculateWorkoutMuscleImpact(
  targetWorkout: Workout,
  priorCompletedWorkouts: Workout[],
  customExercises: ExerciseDef[] = [],
  stravaRuns: StravaRunSummary[] = [],
  referenceNowMs?: number
): WorkoutMuscleImpact[] {
  if (targetWorkout.dayKey === MOBILITY_DAY_KEY || targetWorkout.dayKey === PT_DAY_KEY) {
    return [];
  }

  const parsedCompletedMs = targetWorkout.completedAt
    ? new Date(targetWorkout.completedAt).getTime()
    : NaN;
  const targetMs =
    referenceNowMs ?? (Number.isFinite(parsedCompletedMs) ? parsedCompletedMs : Date.now());
  const targetIso = new Date(targetMs).toISOString();

  const baselineWorkouts = priorCompletedWorkouts.filter((w) => {
    if (w.id === targetWorkout.id || !w.completedAt) return false;
    const wMs = new Date(w.completedAt).getTime();
    return Number.isFinite(wMs) && wMs <= targetMs;
  });

  const baselineRuns = stravaRuns.filter((r) => {
    const rMs = new Date(r.startDate).getTime();
    return Number.isFinite(rMs) && rMs <= targetMs;
  });

  const before = calculateMuscleFreshness(baselineWorkouts, targetMs, customExercises, baselineRuns);
  const after = calculateMuscleFreshness(
    [{ ...targetWorkout, completedAt: targetIso }, ...baselineWorkouts],
    targetMs,
    customExercises,
    baselineRuns
  );

  const impacts: WorkoutMuscleImpact[] = [];
  for (const muscle of ALL_MUSCLES) {
    const beforePct = before[muscle].freshnessPct;
    const afterPct = after[muscle].freshnessPct;
    const deltaPct = afterPct - beforePct;
    if (deltaPct < 0) {
      impacts.push({
        muscle,
        label: MUSCLE_LABELS[muscle],
        beforePct,
        afterPct,
        deltaPct,
      });
    }
  }

  return impacts.sort((a, b) => a.deltaPct - b.deltaPct || a.afterPct - b.afterPct);
}

/**
 * Returns the user's least-ready (most fatigued) muscles sorted ascending by freshnessPct.
 * Excludes muscles currently at 100% readiness.
 */
export function getLeastReadyMuscles(
  freshness: Record<MuscleGroup, MuscleFreshness>,
  limit: number = 4
): MuscleFreshness[] {
  if (limit <= 0) return [];
  const orderIdx = new Map(ALL_MUSCLES.map((m, idx) => [m, idx]));
  return ALL_MUSCLES.map((m) => freshness[m])
    .filter((f): f is MuscleFreshness => Boolean(f) && f.freshnessPct < 100)
    .sort((a, b) => {
      if (a.freshnessPct !== b.freshnessPct) {
        return a.freshnessPct - b.freshnessPct;
      }
      if (a.weeklyWorkingSets !== b.weeklyWorkingSets) {
        return b.weeklyWorkingSets - a.weeklyWorkingSets;
      }
      const rawA = a.lastTrainedAt ? new Date(a.lastTrainedAt).getTime() : 0;
      const rawB = b.lastTrainedAt ? new Date(b.lastTrainedAt).getTime() : 0;
      const aTime = Number.isFinite(rawA) ? rawA : 0;
      const bTime = Number.isFinite(rawB) ? rawB : 0;
      if (aTime !== bTime) {
        return bTime - aTime;
      }
      return (orderIdx.get(a.muscle) ?? 0) - (orderIdx.get(b.muscle) ?? 0);
    })
    .slice(0, limit);
}

/**
 * Recommends the next training day in a split based on rotation & muscle freshness.
 */
export function recommendNextDay(
  splitId: SplitId,
  workouts: Workout[],
  nowMs: number = Date.now(),
  customExercises: ExerciseDef[] = [],
  stravaRuns: StravaRunSummary[] = []
): SplitDayDef {
  const split = SPLITS[splitId];
  if (split.days.length <= 1) return split.days[0];

  const completed = workouts
    .filter(
      (w) =>
        Boolean(w.completedAt) &&
        w.dayKey !== MOBILITY_DAY_KEY &&
        w.dayKey !== PT_DAY_KEY
    )
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());

  const lastMatchingSplit = completed.find((w) => w.splitId === splitId);
  if (lastMatchingSplit) {
    const lastIdx = split.days.findIndex((d) => d.key === lastMatchingSplit.dayKey);
    if (lastIdx !== -1) {
      return split.days[(lastIdx + 1) % split.days.length];
    }
  }

  const freshness = calculateMuscleFreshness(workouts, nowMs, customExercises, stravaRuns);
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

/**
 * Computes 16-week multi-activity consistency heatmap (lifts, runs, mobility)
 * and weekly streaks (>=1 logged activity/week).
 */
export function computeConsistencyStats(
  workouts: Workout[],
  nowMs: number = Date.now(),
  numWeeks = 16,
  stravaRuns: StravaRunSummary[] = [],
  plannedWorkouts: PlannedWorkout[] = []
): ConsistencyStats {
  const completed = workouts.filter((w) => Boolean(w.completedAt));
  interface DayBucket {
    count: number;
    liftCount: number;
    runCount: number;
    mobilityCount: number;
    ptCount: number;
    workingSets: number;
    titles: string[];
    liftTitles: string[];
    runTitles: string[];
    mobilityTitles: string[];
    ptTitles: string[];
    runDistanceMeters: number;
  }
  const byDay = new Map<string, DayBucket>();
  const getOrCreateDay = (key: string): DayBucket => {
    let bucket = byDay.get(key);
    if (!bucket) {
      bucket = {
        count: 0,
        liftCount: 0,
        runCount: 0,
        mobilityCount: 0,
        ptCount: 0,
        workingSets: 0,
        titles: [],
        liftTitles: [],
        runTitles: [],
        mobilityTitles: [],
        ptTitles: [],
        runDistanceMeters: 0,
      };
      byDay.set(key, bucket);
    }
    return bucket;
  };

  const activeWeekKeys = new Set<string>();
  const completedWorkoutIds = new Set<string>();
  const seenStravaIds = new Set<number>();
  let totalLifts = 0;
  let totalRuns = 0;
  let totalMobility = 0;
  let totalPt = 0;

  for (const w of completed) {
    completedWorkoutIds.add(w.id);
    const d = new Date(w.completedAt!);
    if (Number.isNaN(d.getTime())) continue;
    const key = toLocalDateKey(d);
    const weekKey = toLocalDateKey(getMondayStart(d));
    activeWeekKeys.add(weekKey);

    const bucket = getOrCreateDay(key);
    bucket.count += 1;

    if (w.dayKey === MOBILITY_DAY_KEY) {
      bucket.mobilityCount += 1;
      totalMobility += 1;
      const title = w.title || 'Mobility';
      bucket.mobilityTitles.push(title);
      bucket.titles.push(title);
    } else if (w.dayKey === PT_DAY_KEY) {
      bucket.ptCount += 1;
      totalPt += 1;
      const title = w.title || 'Physical Therapy';
      bucket.ptTitles.push(title);
      bucket.titles.push(title);
    } else {
      const sets = w.exercises.reduce(
        (acc, ex) => acc + ex.sets.filter((s) => !s.isWarmup && s.completed).length,
        0
      );
      bucket.liftCount += 1;
      totalLifts += 1;
      bucket.workingSets += sets;
      bucket.liftTitles.push(w.title);
      bucket.titles.push(w.title);
    }
  }

  for (const run of stravaRuns) {
    seenStravaIds.add(run.id);
    const d = new Date(run.startDate);
    if (Number.isNaN(d.getTime())) continue;
    const key = toLocalDateKey(d);
    const weekKey = toLocalDateKey(getMondayStart(d));
    activeWeekKeys.add(weekKey);

    const bucket = getOrCreateDay(key);
    bucket.count += 1;
    bucket.runCount += 1;
    totalRuns += 1;
    bucket.runDistanceMeters += run.distanceMeters || 0;
    const title = run.name || 'Run';
    bucket.runTitles.push(title);
    bucket.titles.push(title);
  }

  for (const pw of plannedWorkouts) {
    if (pw.status !== 'completed') continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pw.scheduledDate)) continue;
    const [yr, mo, dy] = pw.scheduledDate.split('-').map(Number);
    const localDate = new Date(yr, mo - 1, dy);
    if (Number.isNaN(localDate.getTime())) continue;
    const weekKey = toLocalDateKey(getMondayStart(localDate));

    if (pw.sport === 'run') {
      if (
        (pw.completedStravaActivityId && seenStravaIds.has(pw.completedStravaActivityId)) ||
        (pw.stravaActual && seenStravaIds.has(pw.stravaActual.id))
      ) {
        continue;
      }
      activeWeekKeys.add(weekKey);
      const bucket = getOrCreateDay(pw.scheduledDate);
      bucket.count += 1;
      bucket.runCount += 1;
      totalRuns += 1;
      bucket.runDistanceMeters +=
        pw.stravaActual?.distanceMeters ?? pw.estimatedDistanceMeters ?? 0;
      const title = pw.title || 'Run';
      bucket.runTitles.push(title);
      bucket.titles.push(title);
    } else if (pw.sport === 'mobility') {
      const existingMobility = byDay.get(pw.scheduledDate)?.mobilityCount ?? 0;
      if (
        (pw.completedWorkoutId && completedWorkoutIds.has(pw.completedWorkoutId)) ||
        existingMobility > 0
      ) {
        continue;
      }
      activeWeekKeys.add(weekKey);
      const bucket = getOrCreateDay(pw.scheduledDate);
      bucket.count += 1;
      bucket.mobilityCount += 1;
      totalMobility += 1;
      const title = pw.title || 'Mobility';
      bucket.mobilityTitles.push(title);
      bucket.titles.push(title);
    } else if (pw.sport === 'physical_therapy') {
      const existingPt = byDay.get(pw.scheduledDate)?.ptCount ?? 0;
      if (
        (pw.completedWorkoutId && completedWorkoutIds.has(pw.completedWorkoutId)) ||
        existingPt > 0
      ) {
        continue;
      }
      activeWeekKeys.add(weekKey);
      const bucket = getOrCreateDay(pw.scheduledDate);
      bucket.count += 1;
      bucket.ptCount += 1;
      totalPt += 1;
      const title = pw.title || 'Physical Therapy';
      bucket.ptTitles.push(title);
      bucket.titles.push(title);
    }
  }

  const today = new Date(nowMs);
  const todayKey = toLocalDateKey(today);
  const currentMonday = getMondayStart(today);
  const startMonday = new Date(currentMonday);
  startMonday.setDate(startMonday.getDate() - (numWeeks - 1) * 7);

  const weeks: HeatmapDay[][] = [];
  for (let wIdx = 0; wIdx < numWeeks; wIdx++) {
    const col: HeatmapDay[] = [];
    for (let dIdx = 0; dIdx < 7; dIdx++) {
      const cellDate = new Date(startMonday);
      cellDate.setDate(startMonday.getDate() + wIdx * 7 + dIdx);
      const dateKey = toLocalDateKey(cellDate);
      const info = byDay.get(dateKey);
      const liftCount = info?.liftCount ?? 0;
      const runCount = info?.runCount ?? 0;
      const mobilityCount = info?.mobilityCount ?? 0;
      const ptCount = info?.ptCount ?? 0;
      const activities: HeatmapActivityKind[] = [];
      if (liftCount > 0) activities.push('lift');
      if (runCount > 0) activities.push('run');
      if (mobilityCount > 0 || ptCount > 0) activities.push('mobility');

      col.push({
        dateKey,
        count: info?.count ?? 0,
        liftCount,
        runCount,
        mobilityCount,
        ptCount,
        activities,
        workingSets: info?.workingSets ?? 0,
        titles: info?.titles ?? [],
        liftTitles: info?.liftTitles ?? [],
        runTitles: info?.runTitles ?? [],
        mobilityTitles: info?.mobilityTitles ?? [],
        ptTitles: info?.ptTitles ?? [],
        runDistanceMeters: info?.runDistanceMeters ?? 0,
        isToday: dateKey === todayKey,
        isFuture: cellDate.getTime() > today.getTime() && dateKey !== todayKey,
      });
    }
    weeks.push(col);
  }

  // Current streak: count backwards from current week (or last week if current week has 0 so far)
  let currentWeeklyStreak = 0;
  const cursor = new Date(currentMonday);
  if (!activeWeekKeys.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 7);
  }
  while (activeWeekKeys.has(toLocalDateKey(cursor))) {
    currentWeeklyStreak++;
    cursor.setDate(cursor.getDate() - 7);
  }

  // Longest weekly streak across all logged history
  let longestWeeklyStreak = currentWeeklyStreak;
  if (activeWeekKeys.size > 0) {
    const sortedWeeks = Array.from(activeWeekKeys).sort();
    let run = 0;
    let prevDate: Date | null = null;
    for (const wk of sortedWeeks) {
      const [y, m, d] = wk.split('-').map(Number);
      const curr = new Date(y, m - 1, d);
      if (prevDate) {
        const diffDays = Math.round((curr.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
        run = diffDays === 7 ? run + 1 : 1;
      } else {
        run = 1;
      }
      if (run > longestWeeklyStreak) longestWeeklyStreak = run;
      prevDate = curr;
    }
  }

  return {
    weeks,
    currentWeeklyStreak,
    longestWeeklyStreak,
    totalWorkouts: completed.length,
    totalLifts,
    totalRuns,
    totalMobility,
    totalPt,
  };
}
