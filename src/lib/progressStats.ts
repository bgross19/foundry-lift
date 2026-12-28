import { EXERCISE_MAP } from '../data/exercises';
import { MUSCLE_LABELS } from '../data/splits';
import type { RunDistanceUnit } from '../types/running';
import type {
  ExerciseDef,
  MuscleGroup,
  ProgressStatId,
  StravaRunSummary,
  Units,
  Workout,
} from '../types/workout';

export interface ProgressStatMeta {
  id: ProgressStatId;
  label: string;
  shortLabel: string;
  description: string;
}

export const PROGRESS_STAT_ORDER: ProgressStatId[] = [
  'sessions_7d',
  'volume_7d',
  'effort_80_20',
  'weekly_streak',
  'working_sets_7d',
  'run_distance_7d',
  'prs_30d',
];

export const PROGRESS_STAT_META: Record<ProgressStatId, ProgressStatMeta> = {
  sessions_7d: {
    id: 'sessions_7d',
    label: '7d Sessions',
    shortLabel: '7d Sessions',
    description: 'Completed strength & mobility sessions over the past 7 days vs your weekly goal.',
  },
  volume_7d: {
    id: 'volume_7d',
    label: '7d Volume',
    shortLabel: '7d Volume',
    description: 'Total working-set tonnage completed over the last 7 days.',
  },
  effort_80_20: {
    id: 'effort_80_20',
    label: '80/20 Effort (30d)',
    shortLabel: '80/20 Effort',
    description:
      'Share of rated lifts logged at Easy or 1–2 RIR vs Hard (to-failure) over the past 30 days. Target ~80% non-failure to preserve leg recovery.',
  },
  weekly_streak: {
    id: 'weekly_streak',
    label: 'Weekly Streak',
    shortLabel: 'Streak',
    description: 'Consecutive weeks with at least one logged workout.',
  },
  working_sets_7d: {
    id: 'working_sets_7d',
    label: '7d Working Sets',
    shortLabel: '7d Sets',
    description: 'Completed non-warmup sets logged over the past 7 days.',
  },
  run_distance_7d: {
    id: 'run_distance_7d',
    label: '7d Run Distance',
    shortLabel: '7d Run',
    description: 'Total synced Strava run distance over the last 7 days.',
  },
  prs_30d: {
    id: 'prs_30d',
    label: '30d Set PRs',
    shortLabel: '30d PRs',
    description: 'Working sets marked as a personal record during the past 30 days.',
  },
};

export const DEFAULT_PROGRESS_STATS: ProgressStatId[] = [
  'sessions_7d',
  'volume_7d',
  'effort_80_20',
];

export function resolveProgressStatCards(ids?: ProgressStatId[] | null): ProgressStatId[] {
  const valid: ProgressStatId[] = [];
  if (Array.isArray(ids)) {
    for (const id of ids) {
      if (id in PROGRESS_STAT_META && !valid.includes(id)) {
        valid.push(id);
      }
      if (valid.length === 3) break;
    }
  }
  for (const fallback of DEFAULT_PROGRESS_STATS) {
    if (valid.length >= 3) break;
    if (!valid.includes(fallback)) valid.push(fallback);
  }
  for (const extra of PROGRESS_STAT_ORDER) {
    if (valid.length >= 3) break;
    if (!valid.includes(extra)) valid.push(extra);
  }
  return valid.slice(0, 3);
}

export interface ProgressMetricsSummary {
  sessions7d: number;
  volume7d: number;
  workingSets7d: number;
  effort30d: {
    pct: number | null;
    controlled: number;
    hard: number;
    totalRated: number;
  };
  prs30d: number;
  runDistance7dMeters: number;
  currentWeeklyStreak: number;
  units: Units;
  runUnit: RunDistanceUnit;
  weeklySessionGoal: number;
}

export function computeProgressMetrics(params: {
  workouts: Workout[];
  stravaRuns: StravaRunSummary[];
  currentWeeklyStreak: number;
  units: Units;
  runUnit: RunDistanceUnit;
  weeklySessionGoal: number;
  nowMs?: number;
}): ProgressMetricsSummary {
  const nowMs = params.nowMs ?? Date.now();
  const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgo = nowMs - 30 * 24 * 60 * 60 * 1000;

  let sessions7d = 0;
  let volume7d = 0;
  let workingSets7d = 0;
  let controlled = 0;
  let hard = 0;
  let prs30d = 0;

  for (const w of params.workouts) {
    if (!w.completedAt) continue;
    const ts = new Date(w.completedAt).getTime();
    if (!Number.isFinite(ts)) continue;

    if (ts >= sevenDaysAgo) {
      sessions7d++;
      volume7d += w.totalVolume;
      for (const ex of w.exercises) {
        workingSets7d += ex.sets.filter((s) => !s.isWarmup && s.completed).length;
      }
    }

    if (ts >= thirtyDaysAgo) {
      const isMobilityWorkout = w.dayKey === 'mobility';
      for (const ex of w.exercises) {
        const isMobilityEx =
          isMobilityWorkout || EXERCISE_MAP[ex.exerciseId]?.movementPattern === 'mobility';
        if (!isMobilityEx) {
          if (ex.effortRating === 'hard') hard++;
          else if (ex.effortRating === 'easy' || ex.effortRating === 'target') controlled++;
        }
        for (const s of ex.sets) {
          if (!s.isWarmup && s.completed && s.isPr) prs30d++;
        }
      }
    }
  }

  let runDistance7dMeters = 0;
  for (const run of params.stravaRuns) {
    const ts = new Date(run.startDate).getTime();
    if (Number.isFinite(ts) && ts >= sevenDaysAgo) {
      runDistance7dMeters += run.distanceMeters;
    }
  }

  const totalRated = controlled + hard;
  const pct = totalRated > 0 ? Math.round((controlled / totalRated) * 100) : null;

  return {
    sessions7d,
    volume7d,
    workingSets7d,
    effort30d: {
      pct,
      controlled,
      hard,
      totalRated,
    },
    prs30d,
    runDistance7dMeters,
    currentWeeklyStreak: params.currentWeeklyStreak,
    units: params.units,
    runUnit: params.runUnit,
    weeklySessionGoal: Math.max(1, Math.min(7, Math.round(params.weeklySessionGoal || 3))),
  };
}

export interface LoggedExerciseMuscleGroup<T> {
  key: string;
  label: string;
  items: T[];
  totalSessions: number;
}

const LOGGED_MUSCLE_GROUP_ORDER: MuscleGroup[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
  'neck',
];

/**
 * Groups logged exercises under canonical muscle-group headers (plus Mobility / PT
 * at the end when present), omitting empty sections and sorting lifts by session count.
 */
export function groupLoggedExercisesByMuscle<
  T extends { ex: ExerciseDef; history: Array<unknown> }
>(items: T[]): LoggedExerciseMuscleGroup<T>[] {
  const buckets = new Map<string, T[]>();

  for (const item of items) {
    let key: string;
    if (item.ex.movementPattern === 'mobility') {
      key = 'mobility';
    } else if (item.ex.movementPattern === 'physical_therapy') {
      key = 'physical_therapy';
    } else {
      key = item.ex.primaryMuscles[0] ?? 'core';
    }
    const existing = buckets.get(key);
    if (existing) existing.push(item);
    else buckets.set(key, [item]);
  }

  const orderedKeys: Array<{ key: string; label: string }> = [
    ...LOGGED_MUSCLE_GROUP_ORDER.map((m) => ({ key: m, label: MUSCLE_LABELS[m] })),
    { key: 'mobility', label: 'Mobility' },
    { key: 'physical_therapy', label: 'Physical Therapy' },
  ];

  const groups: LoggedExerciseMuscleGroup<T>[] = [];
  for (const { key, label } of orderedKeys) {
    const groupItems = buckets.get(key);
    if (!groupItems || groupItems.length === 0) continue;
    const sorted = [...groupItems].sort(
      (a, b) =>
        b.history.length - a.history.length || a.ex.name.localeCompare(b.ex.name)
    );
    const totalSessions = sorted.reduce((sum, item) => sum + item.history.length, 0);
    groups.push({ key, label, items: sorted, totalSessions });
  }

  return groups;
}
