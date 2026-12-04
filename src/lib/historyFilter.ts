import { formatGymProfileLabel, MUSCLE_LABELS } from '../data/splits';
import { toLocalDateString } from '../engine/hybridPlan';
import type { ExerciseDef, Workout } from '../types/workout';

export interface HistoryFilterOptions {
  query: string;
  monthKey: string; // 'all' or 'YYYY-MM'
  fromDate: string; // '' or 'YYYY-MM-DD'
  toDate: string; // '' or 'YYYY-MM-DD'
}

export interface HistoryMonthOption {
  key: string; // 'YYYY-MM'
  label: string;
  count: number;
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

      if (w.title.toLowerCase().includes(q)) return true;
      if (w.notes?.toLowerCase().includes(q)) return true;
      if (formatGymProfileLabel(w.gymProfile).toLowerCase().includes(q)) return true;

      return w.exercises.some((ex) => {
        const def = exerciseMap[ex.exerciseId];
        if (!def) return ex.exerciseId.toLowerCase().includes(q);
        if (def.name.toLowerCase().includes(q)) return true;
        return def.primaryMuscles.some((m) => MUSCLE_LABELS[m].toLowerCase().includes(q));
      });
    })
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());
}
