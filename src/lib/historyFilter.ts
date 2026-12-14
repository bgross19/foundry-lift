import {
  formatGymProfileLabel,
  MOBILITY_DAY_KEY,
  MUSCLE_LABELS,
  PT_DAY_KEY,
} from '../data/splits';
import { toLocalDateString } from '../engine/hybridPlan';
import { getStravaActivitySport } from './enduranceSports';
import type { PlannedWorkout } from '../types/running';
import type { ExerciseDef, StravaRunSummary, Workout } from '../types/workout';

export type HistoryActivityKind = 'lift' | 'run' | 'bike' | 'mobility' | 'physical_therapy';

export interface HistoryFilterOptions {
  query: string;
  monthKey: string; // 'all' or 'YYYY-MM'
  fromDate: string; // '' or 'YYYY-MM-DD'
  toDate: string; // '' or 'YYYY-MM-DD'
}

export interface HistoryFeedFilterOptions extends HistoryFilterOptions {
  activityTypes: HistoryActivityKind[];
  prsOnly?: boolean;
}

export interface HistoryMonthOption {
  key: string; // 'YYYY-MM'
  label: string;
  count: number;
}

export interface HistoryWorkoutItem {
  kind: 'lift' | 'mobility' | 'physical_therapy';
  id: string;
  dateKey: string;
  monthKey: string;
  timestampMs: number;
  workout: Workout;
  prCount: number;
}

export interface HistoryRunItem {
  kind: 'run' | 'bike';
  id: string;
  dateKey: string;
  monthKey: string;
  timestampMs: number;
  title: string;
  distanceMeters: number;
  durationSec: number;
  elevationGainMeters: number;
  averageHeartrate: number | null;
  averageWatts?: number | null;
  sportType: string;
  notes: string;
  stravaActivityId?: number;
  stravaRun?: StravaRunSummary;
  plannedRun?: PlannedWorkout;
}

export type HistoryFeedItem = HistoryWorkoutItem | HistoryRunItem;

export function isHistoryWorkoutItem(
  item: HistoryFeedItem
): item is HistoryWorkoutItem {
  return 'workout' in item;
}

export function getWorkoutDateKey(w: Workout): string {
  return toLocalDateString(new Date(w.completedAt ?? w.startedAt));
}

export function getWorkoutMonthKey(w: Workout): string {
  return getWorkoutDateKey(w).slice(0, 7);
}

export function formatMonthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, 1, 12, 0, 0, 0);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function classifyWorkoutKind(
  w: Workout,
  exerciseMap: Record<string, ExerciseDef>
): 'lift' | 'mobility' | 'physical_therapy' {
  if (w.dayKey === PT_DAY_KEY) return 'physical_therapy';
  if (w.dayKey === MOBILITY_DAY_KEY) return 'mobility';
  if (
    w.exercises.length > 0 &&
    w.exercises.every((ex) => exerciseMap[ex.exerciseId]?.movementPattern === 'physical_therapy')
  ) {
    return 'physical_therapy';
  }
  if (
    w.exercises.length > 0 &&
    w.exercises.every((ex) => exerciseMap[ex.exerciseId]?.movementPattern === 'mobility')
  ) {
    return 'mobility';
  }
  return 'lift';
}

export function extractHistoryMonths(workouts: Workout[]): HistoryMonthOption[] {
  const completed = workouts
    .filter((w) => Boolean(w.completedAt))
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());

  const counts = new Map<string, number>();
  for (const w of completed) {
    const key = getWorkoutMonthKey(w);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, count]) => ({
      key,
      label: formatMonthKeyLabel(key),
      count,
    }));
}

export function extractUnifiedHistoryMonths(items: HistoryFeedItem[]): HistoryMonthOption[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.monthKey, (counts.get(item.monthKey) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, count]) => ({
      key,
      label: formatMonthKeyLabel(key),
      count,
    }));
}

export function buildUnifiedHistoryItems(params: {
  workouts: Workout[];
  exerciseMap: Record<string, ExerciseDef>;
  stravaRuns?: StravaRunSummary[];
  plannedWorkouts?: PlannedWorkout[];
}): HistoryFeedItem[] {
  const { workouts, exerciseMap, stravaRuns = [], plannedWorkouts = [] } = params;
  const items: HistoryFeedItem[] = [];

  for (const w of workouts) {
    if (!w.completedAt) continue;
    const dateKey = getWorkoutDateKey(w);
    const ts = new Date(w.completedAt).getTime();
    const prCount = w.exercises.reduce(
      (acc, ex) => acc + ex.sets.filter((s) => s.isPr && !s.isWarmup).length,
      0
    );
    items.push({
      kind: classifyWorkoutKind(w, exerciseMap),
      id: w.id,
      dateKey,
      monthKey: dateKey.slice(0, 7),
      timestampMs: Number.isFinite(ts) ? ts : 0,
      workout: w,
      prCount,
    });
  }

  const matchedPlanByStravaId = new Map<number, PlannedWorkout>();
  for (const pw of plannedWorkouts) {
    if (pw.completedStravaActivityId != null) {
      matchedPlanByStravaId.set(pw.completedStravaActivityId, pw);
    }
  }

  const seenStravaIds = new Set<number>();
  for (const run of stravaRuns) {
    seenStravaIds.add(run.id);
    const startDt = new Date(run.startDate);
    const dateKey = toLocalDateString(startDt);
    const ts = startDt.getTime();
    const matchedPlan = matchedPlanByStravaId.get(run.id);
    const activitySport = getStravaActivitySport(run);
    items.push({
      kind: activitySport,
      id: `strava:${run.id}`,
      dateKey,
      monthKey: dateKey.slice(0, 7),
      timestampMs: Number.isFinite(ts) ? ts : 0,
      title: run.name || (activitySport === 'bike' ? 'Strava Ride' : 'Strava Run'),
      distanceMeters: Number(run.distanceMeters) || 0,
      durationSec: Number(run.movingTimeSec || run.elapsedTimeSec) || 0,
      elevationGainMeters: Number(run.elevationGainMeters) || 0,
      averageHeartrate: run.averageHeartrate ?? null,
      averageWatts: run.averageWatts ?? null,
      sportType: run.sportType || (activitySport === 'bike' ? 'Ride' : 'Run'),
      notes: matchedPlan?.notes?.trim() ?? '',
      stravaActivityId: run.id,
      stravaRun: run,
      plannedRun: matchedPlan,
    });
  }

  for (const pw of plannedWorkouts) {
    if ((pw.sport !== 'run' && pw.sport !== 'bike') || pw.status !== 'completed') continue;
    if (pw.completedStravaActivityId != null && seenStravaIds.has(pw.completedStravaActivityId)) {
      continue;
    }
    const ts = new Date(`${pw.scheduledDate}T12:00:00`).getTime();
    const isBike = pw.sport === 'bike';
    items.push({
      kind: isBike ? 'bike' : 'run',
      id: `planned:${pw.id}`,
      dateKey: pw.scheduledDate,
      monthKey: pw.scheduledDate.slice(0, 7),
      timestampMs: Number.isFinite(ts) ? ts : 0,
      title: pw.title || (isBike ? 'Completed Ride' : 'Completed Run'),
      distanceMeters: pw.estimatedDistanceMeters ?? 0,
      durationSec: pw.estimatedDurationSec ?? 0,
      elevationGainMeters: 0,
      averageHeartrate: null,
      averageWatts: null,
      sportType: isBike ? 'Planned Ride' : 'Planned Run',
      notes: pw.notes ?? '',
      plannedRun: pw,
    });
  }

  return items.sort((a, b) => b.timestampMs - a.timestampMs);
}

function workoutMatchesQuery(
  w: Workout,
  exerciseMap: Record<string, ExerciseDef>,
  q: string
): boolean {
  if (w.title.toLowerCase().includes(q)) return true;
  if (w.notes?.toLowerCase().includes(q)) return true;
  if (formatGymProfileLabel(w.gymProfile).toLowerCase().includes(q)) return true;

  return w.exercises.some((ex) => {
    const def = exerciseMap[ex.exerciseId];
    if (!def) return ex.exerciseId.toLowerCase().includes(q);
    if (def.name.toLowerCase().includes(q)) return true;
    return def.primaryMuscles.some((m) => MUSCLE_LABELS[m].toLowerCase().includes(q));
  });
}

export function filterHistoryWorkouts(
  workouts: Workout[],
  exerciseMap: Record<string, ExerciseDef>,
  opts: HistoryFilterOptions
): Workout[] {
  const q = opts.query.trim().toLowerCase();

  return workouts
    .filter((w) => Boolean(w.completedAt))
    .filter((w) => {
      const dateKey = getWorkoutDateKey(w);
      if (opts.monthKey && opts.monthKey !== 'all' && !dateKey.startsWith(opts.monthKey)) {
        return false;
      }
      if (opts.fromDate && dateKey < opts.fromDate) {
        return false;
      }
      if (opts.toDate && dateKey > opts.toDate) {
        return false;
      }
      if (!q) return true;
      return workoutMatchesQuery(w, exerciseMap, q);
    })
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());
}

export function filterHistoryFeed(
  items: HistoryFeedItem[],
  exerciseMap: Record<string, ExerciseDef>,
  opts: HistoryFeedFilterOptions
): HistoryFeedItem[] {
  const q = opts.query.trim().toLowerCase();
  const hasTypeFilter = opts.activityTypes.length > 0;

  return items.filter((item) => {
    if (hasTypeFilter && !opts.activityTypes.includes(item.kind)) {
      return false;
    }
    if (opts.prsOnly && (!isHistoryWorkoutItem(item) || item.prCount === 0)) {
      return false;
    }
    if (opts.monthKey && opts.monthKey !== 'all' && item.monthKey !== opts.monthKey) {
      return false;
    }
    if (opts.fromDate && item.dateKey < opts.fromDate) {
      return false;
    }
    if (opts.toDate && item.dateKey > opts.toDate) {
      return false;
    }
    if (!q) return true;

    if (!isHistoryWorkoutItem(item)) {
      const sportKeywords =
        item.kind === 'bike' ? 'bike cycling ride cycling strava' : 'run running strava';
      return (
        item.title.toLowerCase().includes(q) ||
        item.sportType.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        sportKeywords.includes(q) ||
        (item.stravaActivityId ? 'strava'.includes(q) : false)
      );
    }

    if (item.kind === 'mobility' && 'mobility'.includes(q)) return true;
    if (
      item.kind === 'physical_therapy' &&
      ('pt'.includes(q) || 'physical therapy'.includes(q) || 'rehab'.includes(q))
    ) {
      return true;
    }
    return workoutMatchesQuery(item.workout, exerciseMap, q);
  });
}
