import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  MuscleGroup,
  TrainingModifier,
  WorkoutExercise,
} from '../types/workout';
import type { RunningLegFatigue } from './strava';

export type HybridLookaheadMode = 'none' | 'suggest_pre_long_run' | 'auto_deload';

export interface HybridLookaheadAdvice {
  mode: HybridLookaheadMode;
  recommendedModifier: 'pre_long_run' | 'deload' | null;
  event: PlannedWorkout | null;
  daysUntil: number | null;
  reason: string | null;
}

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDateNoon(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map((n) => Number(n));
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const dt = parseLocalDateNoon(dateStr);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateString(dt);
}

export function diffDaysDateString(fromDateStr: string, toDateStr: string): number {
  const a = parseLocalDateNoon(fromDateStr).getTime();
  const b = parseLocalDateNoon(toDateStr).getTime();
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

export function getWeekStartDateString(dateStr: string): string {
  const dt = parseLocalDateNoon(dateStr);
  const day = dt.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMon);
  return toLocalDateString(dt);
}

export function formatShortCalendarDate(dateStr: string): string {
  return parseLocalDateNoon(dateStr).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatCountdownPhrase(daysUntil: number): string {
  if (daysUntil === 0) return 'today';
  if (daysUntil === 1) return 'tomorrow';
  return `in ${daysUntil} days`;
}

/**
 * Inspects upcoming planned runs to proactively adapt strength recommendations:
 * 1) Upcoming Race within 7 days -> auto-recommends Taper Deload.
 * 2) Upcoming Long Run or Key workout within 48 hours -> suggests Pre-Long-Run mode.
 */
export function computeHybridLookahead(
  plannedWorkouts: PlannedWorkout[],
  todayDateStr: string = toLocalDateString()
): HybridLookaheadAdvice {
  const upcomingRuns = plannedWorkouts
    .filter((w) => (w.sport === 'run' || w.sport === 'bike') && w.status === 'planned')
    .map((w) => ({ w, daysUntil: diffDaysDateString(todayDateStr, w.scheduledDate) }))
    .filter((item) => item.daysUntil >= 0)
    .sort((a, b) => a.daysUntil - b.daysUntil);

  const race = upcomingRuns.find(
    ({ w, daysUntil }) =>
      daysUntil <= 7 && (w.priority === 'race' || w.runCategory === 'race')
  );
  if (race) {
    return {
      mode: 'auto_deload',
      recommendedModifier: 'deload',
      event: race.w,
      daysUntil: race.daysUntil,
      reason: `Race Taper: "${race.w.title}" is ${formatCountdownPhrase(race.daysUntil)} — Deload auto-applied`,
    };
  }

  const keyOrLong = upcomingRuns.find(
    ({ w, daysUntil }) =>
      daysUntil <= 2 &&
      (w.priority === 'long_run' ||
        w.priority === 'key' ||
        w.runCategory === 'long_run' ||
        w.runCategory === 'workout' ||
        w.runCategory === 'tempo')
  );
  if (keyOrLong) {
    return {
      mode: 'suggest_pre_long_run',
      recommendedModifier: 'pre_long_run',
      event: keyOrLong.w,
      daysUntil: keyOrLong.daysUntil,
      reason: `Upcoming: "${keyOrLong.w.title}" ${formatCountdownPhrase(keyOrLong.daysUntil)}`,
    };
  }

  return {
    mode: 'none',
    recommendedModifier: null,
    event: null,
    daysUntil: null,
    reason: null,
  };
}

const LEG_IMPACT_MUSCLES = new Set<MuscleGroup>([
  'quads',
  'hamstrings',
  'glutes',
  'calves',
]);

/**
 * Returns true if the planned strength workout includes any leg-targeting exercise
 * that could fatigue muscles needed for a long run or key session.
 */
export function workoutHasLegExercises(
  exercises: WorkoutExercise[],
  exerciseMap: Record<string, ExerciseDef>
): boolean {
  return exercises.some((ex) => {
    const def = exerciseMap[ex.exerciseId];
    if (!def) return false;
    return (
      def.primaryMuscles.some((m) => LEG_IMPACT_MUSCLES.has(m)) ||
      def.secondaryMuscles.some((m) => LEG_IMPACT_MUSCLES.has(m))
    );
  });
}

export interface PreLongRunBannerState {
  showTaperBanner: boolean;
  showPreLongRunBanner: boolean;
  combinedReason: string | null;
  showPassiveStravaSummary: boolean;
  passiveStravaText: string | null;
}

/**
 * Combines Hybrid Plan lookahead & Strava running fatigue into a single deduplicated banner,
 * and suppresses Pre-Long-Run suggestions when today's workout has no leg exercises.
 */
export function buildPreLongRunBannerState(params: {
  hybridLookahead: HybridLookaheadAdvice;
  runningLoad: RunningLegFatigue;
  workoutHasLegs: boolean;
  effectiveModifier: TrainingModifier;
}): PreLongRunBannerState {
  const { hybridLookahead, runningLoad, workoutHasLegs, effectiveModifier } = params;

  if (hybridLookahead.mode === 'auto_deload') {
    return {
      showTaperBanner: true,
      showPreLongRunBanner: false,
      combinedReason: null,
      showPassiveStravaSummary: Boolean(runningLoad.summaryText),
      passiveStravaText: runningLoad.summaryText,
    };
  }

  const reasons: string[] = [];
  if (workoutHasLegs) {
    if (hybridLookahead.mode === 'suggest_pre_long_run' && hybridLookahead.reason) {
      reasons.push(hybridLookahead.reason);
    }
    if (runningLoad.suggestPreLongRun && runningLoad.summaryText) {
      reasons.push(`Strava 7d: ${runningLoad.summaryText}`);
    }
  }

  if (reasons.length > 0 && effectiveModifier === 'normal') {
    return {
      showTaperBanner: false,
      showPreLongRunBanner: true,
      combinedReason: reasons.join(' · '),
      showPassiveStravaSummary: false,
      passiveStravaText: null,
    };
  }

  return {
    showTaperBanner: false,
    showPreLongRunBanner: false,
    combinedReason: null,
    showPassiveStravaSummary: Boolean(runningLoad.summaryText),
    passiveStravaText: runningLoad.summaryText,
  };
}
