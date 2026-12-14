import {
  addDaysToDateString,
  getWeekStartDateString,
  parseLocalDateNoon,
  toLocalDateString,
} from './hybridPlan';
import {
  estimateRunWorkoutTotals,
  METERS_PER_MILE,
  PACE_ZONE_META,
  PACE_ZONE_ORDER,
  stepDistanceToMeters,
} from './runningZones';
import { isEndurancePlannedSport } from '../lib/enduranceSports';
import { computeWorkoutVolume } from '../lib/format';
import type {
  PaceZoneId,
  PlannedWorkout,
  RunDistanceUnit,
  RunningPaceProfile,
  RunWorkoutNode,
} from '../types/running';
import type { StravaRunSummary, Units, Workout } from '../types/workout';

export interface RunningTrendPoint {
  weekStart: string;
  label: string;
  plannedMeters: number;
  actualMeters: number;
  rolling4WkMeters: number;
}

export interface StrengthTrendPoint {
  weekStart: string;
  label: string;
  tonnage: number;
  workingSets: number;
  sessions: number;
}

export interface ZoneDistributionItem {
  zone: PaceZoneId;
  label: string;
  meters: number;
  pct: number;
}

export interface ZoneDistributionSummary {
  totalMeters: number;
  zones: ZoneDistributionItem[];
}

function build12WeekWindow(todayDateStr: string): string[] {
  const currentWeekStart = getWeekStartDateString(todayDateStr);
  const weeks: string[] = [];
  for (let i = 11; i >= 0; i--) {
    weeks.push(addDaysToDateString(currentWeekStart, -i * 7));
  }
  return weeks;
}

function formatShortWeekLabel(weekStart: string): string {
  const dt = parseLocalDateNoon(weekStart);
  return `${dt.getMonth() + 1}/${dt.getDate()}`;
}

/**
 * Returns 12 weekly buckets ending with the current week, comparing planned running
 * distance against synced Strava actual distance plus a 4-week rolling average.
 */
export function compute12WeekRunningTrend(params: {
  plannedWorkouts: PlannedWorkout[];
  stravaRuns: StravaRunSummary[];
  paceProfile?: RunningPaceProfile | null;
  todayDateStr?: string;
}): RunningTrendPoint[] {
  const {
    plannedWorkouts,
    stravaRuns,
    paceProfile = null,
    todayDateStr = toLocalDateString(),
  } = params;

  const weekStarts = build12WeekWindow(todayDateStr);
  const plannedByWeek = new Map<string, number>();
  const actualByWeek = new Map<string, number>();

  for (const pw of plannedWorkouts) {
    if (!isEndurancePlannedSport(pw.sport)) continue;
    const ws = getWeekStartDateString(pw.scheduledDate);
    const est = pw.steps?.length
      ? estimateRunWorkoutTotals(pw.steps, paceProfile, pw.sport).distanceMeters
      : pw.estimatedDistanceMeters ?? 0;
    plannedByWeek.set(ws, (plannedByWeek.get(ws) ?? 0) + (est || 0));
  }

  for (const run of stravaRuns) {
    const localDate = toLocalDateString(new Date(run.startDate));
    const ws = getWeekStartDateString(localDate);
    actualByWeek.set(ws, (actualByWeek.get(ws) ?? 0) + (Number(run.distanceMeters) || 0));
  }

  const rawPoints = weekStarts.map((ws) => ({
    weekStart: ws,
    label: formatShortWeekLabel(ws),
    plannedMeters: plannedByWeek.get(ws) ?? 0,
    actualMeters: actualByWeek.get(ws) ?? 0,
  }));

  return rawPoints.map((pt, idx) => {
    const startIdx = Math.max(0, idx - 3);
    const slice = rawPoints.slice(startIdx, idx + 1);
    const avg =
      slice.reduce(
        (sum, item) => sum + (item.actualMeters > 0 ? item.actualMeters : item.plannedMeters),
        0
      ) / slice.length;

    return {
      ...pt,
      rolling4WkMeters: Math.round(avg),
    };
  });
}

/**
 * Returns 12 weekly buckets ending with the current week for strength tonnage,
 * completed working sets, and session counts.
 */
export function compute12WeekStrengthTrend(params: {
  workouts: Workout[];
  todayDateStr?: string;
}): StrengthTrendPoint[] {
  const { workouts, todayDateStr = toLocalDateString() } = params;
  const weekStarts = build12WeekWindow(todayDateStr);

  const buckets = new Map<
    string,
    { tonnage: number; workingSets: number; sessions: number }
  >();

  for (const w of workouts) {
    if (!w.completedAt) continue;
    const ws = getWeekStartDateString(toLocalDateString(new Date(w.completedAt)));
    const cur = buckets.get(ws) ?? { tonnage: 0, workingSets: 0, sessions: 0 };
    const workingSets = w.exercises.reduce(
      (sum, ex) => sum + ex.sets.filter((s) => !s.isWarmup && s.completed).length,
      0
    );
    cur.tonnage += computeWorkoutVolume(w);
    cur.workingSets += workingSets;
    cur.sessions += 1;
    buckets.set(ws, cur);
  }

  return weekStarts.map((ws) => {
    const stats = buckets.get(ws) ?? { tonnage: 0, workingSets: 0, sessions: 0 };
    return {
      weekStart: ws,
      label: formatShortWeekLabel(ws),
      tonnage: Math.round(stats.tonnage),
      workingSets: stats.workingSets,
      sessions: stats.sessions,
    };
  });
}

function accumulateZoneMeters(
  nodes: RunWorkoutNode[],
  paceProfile: RunningPaceProfile | null,
  totals: Record<PaceZoneId, number>
): void {
  for (const node of nodes) {
    if (node.kind === 'repeat') {
      const innerTotals: Record<PaceZoneId, number> = {
        easy: 0,
        marathon: 0,
        threshold: 0,
        interval: 0,
        repetition: 0,
      };
      accumulateZoneMeters(node.steps, paceProfile, innerTotals);
      for (const z of PACE_ZONE_ORDER) {
        totals[z] += innerTotals[z] * Math.max(1, node.repeatCount || 1);
      }
      continue;
    }

    let meters = 0;
    if (node.durationType === 'distance' && node.durationValue) {
      meters = stepDistanceToMeters(node.durationValue, node.durationUnit ?? 'mi');
    } else if (node.durationType === 'time' && node.durationValue && paceProfile) {
      const zoneId =
        node.target.type === 'pace_zone' && node.target.paceZone
          ? node.target.paceZone
          : 'easy';
      const bounds = paceProfile.zones[zoneId];
      const avgSecPerKm = (bounds.fastSecPerKm + bounds.slowSecPerKm) / 2;
      if (avgSecPerKm > 0) {
        meters = (node.durationValue / avgSecPerKm) * 1000;
      }
    }

    if (meters <= 0) continue;

    let zone: PaceZoneId = 'easy';
    if (node.target.type === 'pace_zone' && node.target.paceZone) {
      zone = node.target.paceZone;
    } else if (node.intensity === 'active') {
      zone = 'easy';
    }
    totals[zone] += meters;
  }
}

/**
 * Computes planned running intensity distribution across Foundry's 5 pace zones
 * over a trailing/upcoming window around today.
 */
export function computeRunningZoneDistribution(params: {
  plannedWorkouts: PlannedWorkout[];
  paceProfile?: RunningPaceProfile | null;
  todayDateStr?: string;
  days?: number;
}): ZoneDistributionSummary {
  const {
    plannedWorkouts,
    paceProfile = null,
    todayDateStr = toLocalDateString(),
    days = 28,
  } = params;

  const minDate = addDaysToDateString(todayDateStr, -days);
  const maxDate = addDaysToDateString(todayDateStr, days);

  const totals: Record<PaceZoneId, number> = {
    easy: 0,
    marathon: 0,
    threshold: 0,
    interval: 0,
    repetition: 0,
  };

  for (const pw of plannedWorkouts) {
    if (pw.sport !== 'run') continue;
    if (pw.scheduledDate < minDate || pw.scheduledDate > maxDate) continue;
    if (pw.steps && pw.steps.length > 0) {
      accumulateZoneMeters(pw.steps, paceProfile, totals);
    } else if (pw.estimatedDistanceMeters && pw.estimatedDistanceMeters > 0) {
      const z: PaceZoneId =
        pw.runCategory === 'tempo'
          ? 'threshold'
          : pw.runCategory === 'workout'
          ? 'interval'
          : 'easy';
      totals[z] += pw.estimatedDistanceMeters;
    }
  }

  const totalMeters = PACE_ZONE_ORDER.reduce((sum, z) => sum + totals[z], 0);

  return {
    totalMeters: Math.round(totalMeters),
    zones: PACE_ZONE_ORDER.map((zone) => ({
      zone,
      label: PACE_ZONE_META[zone].shortLabel,
      meters: Math.round(totals[zone]),
      pct: totalMeters > 0 ? Math.round((totals[zone] / totalMeters) * 100) : 0,
    })),
  };
}

export function buildHybridBlockSummaryCsv(params: {
  runningTrend: RunningTrendPoint[];
  strengthTrend: StrengthTrendPoint[];
  unit: RunDistanceUnit;
  weightUnits: Units;
}): string {
  const { runningTrend, strengthTrend, unit, weightUnits } = params;
  const distDivisor = unit === 'km' ? 1000 : METERS_PER_MILE;
  const distLabel = unit === 'km' ? 'km' : 'mi';
  const header = [
    'Week Start',
    `Planned Run (${distLabel})`,
    `Actual Run (${distLabel})`,
    `Rolling 4-Wk Run (${distLabel})`,
    'Strength Sessions',
    'Working Sets',
    `Strength Tonnage (${weightUnits})`,
  ].join(',');

  const rows = runningTrend.map((runPt, idx) => {
    const st = strengthTrend[idx] ?? {
      sessions: 0,
      workingSets: 0,
      tonnage: 0,
    };
    return [
      runPt.weekStart,
      (runPt.plannedMeters / distDivisor).toFixed(1),
      (runPt.actualMeters / distDivisor).toFixed(1),
      (runPt.rolling4WkMeters / distDivisor).toFixed(1),
      st.sessions,
      st.workingSets,
      st.tonnage,
    ].join(',');
  });

  return [header, ...rows].join('\n');
}
