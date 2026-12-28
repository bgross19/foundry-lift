import { toLocalDateString } from '../engine/hybridPlan';
import { formatDistanceMeters, formatPace } from '../engine/runningZones';
import { formatCyclingSpeed, getStravaActivitySport } from './enduranceSports';
import { formatDuration } from './format';
import type { PlannedWorkout, RunDistanceUnit } from '../types/running';
import type { StravaRunSummary } from '../types/workout';

/**
 * Matches newly synced Strava runs onto uncompleted planned runs on the same local date,
 * picking the closest distance when multiple runs occur on that date.
 * Returns only the newly matched PlannedWorkout objects so callers can persist them cleanly.
 */
export function matchStravaRunsToPlannedWorkouts(
  plannedWorkouts: PlannedWorkout[],
  stravaRuns: StravaRunSummary[],
  nowIso: string = new Date().toISOString()
): PlannedWorkout[] {
  if (plannedWorkouts.length === 0 || stravaRuns.length === 0) return [];

  const usedActivityIds = new Set<number>(
    plannedWorkouts
      .map((pw) => pw.completedStravaActivityId)
      .filter((id): id is number => typeof id === 'number' && Number.isFinite(id) && id !== 0)
  );

  const updates: PlannedWorkout[] = [];

  for (const pw of plannedWorkouts) {
    if (
      (pw.sport !== 'run' && pw.sport !== 'bike') ||
      pw.status !== 'planned' ||
      pw.completedStravaActivityId != null
    ) {
      continue;
    }

    const candidates = stravaRuns.filter(
      (run) =>
        !usedActivityIds.has(run.id) &&
        getStravaActivitySport(run) === pw.sport &&
        toLocalDateString(new Date(run.startDate)) === pw.scheduledDate
    );
    if (candidates.length === 0) continue;

    let best = candidates[0];
    if (candidates.length > 1) {
      const targetMeters = pw.estimatedDistanceMeters;
      best = [...candidates].sort((a, b) => {
        if (targetMeters != null && targetMeters > 0) {
          return (
            Math.abs(a.distanceMeters - targetMeters) - Math.abs(b.distanceMeters - targetMeters)
          );
        }
        return b.distanceMeters - a.distanceMeters;
      })[0];
    }

    usedActivityIds.add(best.id);
    updates.push({
      ...pw,
      status: 'completed',
      completedStravaActivityId: best.id,
      stravaActual: best,
      updatedAt: nowIso,
    });
  }

  return updates;
}

export interface StravaActualSummary {
  distanceLabel: string;
  durationLabel: string;
  paceLabel: string | null;
  hrLabel: string | null;
  elevationLabel: string | null;
  powerLabel: string | null;
}

/**
 * Formats actual distance, elapsed/moving duration, average pace/speed, HR, power, and elevation gain
 * from a linked Strava run or ride summary.
 */
export function formatStravaActualSummary(
  run: StravaRunSummary,
  unit: RunDistanceUnit
): StravaActualSummary {
  const distanceLabel = formatDistanceMeters(run.distanceMeters, unit);
  const durationSec = run.movingTimeSec || run.elapsedTimeSec || 0;
  const durationLabel = formatDuration(durationSec);
  const isBike = getStravaActivitySport(run) === 'bike';

  let paceLabel: string | null = null;
  if (isBike) {
    paceLabel = formatCyclingSpeed(run.distanceMeters, durationSec, unit);
  } else if (run.distanceMeters >= 100 && durationSec > 0) {
    const secPerKm = durationSec / (run.distanceMeters / 1000);
    paceLabel = formatPace(secPerKm, unit);
  }

  const hrLabel =
    run.averageHeartrate != null && run.averageHeartrate > 0
      ? `${Math.round(run.averageHeartrate)} bpm`
      : null;

  const powerLabel =
    isBike && run.averageWatts != null && run.averageWatts > 0
      ? `${Math.round(run.averageWatts)} W`
      : null;

  let elevationLabel: string | null = null;
  if (run.elevationGainMeters >= 5) {
    elevationLabel =
      unit === 'mi'
        ? `${Math.round(run.elevationGainMeters * 3.28084)} ft`
        : `${Math.round(run.elevationGainMeters)} m`;
  }

  return {
    distanceLabel,
    durationLabel,
    paceLabel,
    hrLabel,
    elevationLabel,
    powerLabel,
  };
}

export interface WeekStravaRunItem {
  run: StravaRunSummary;
  localDate: string;
}

/** Groups synced Strava runs by their local YYYY-MM-DD calendar date. */
export function getStravaRunsByDate(
  stravaRuns: StravaRunSummary[]
): Map<string, StravaRunSummary[]> {
  const map = new Map<string, StravaRunSummary[]>();
  for (const run of stravaRuns) {
    const localDate = toLocalDateString(new Date(run.startDate));
    const list = map.get(localDate) ?? [];
    list.push(run);
    map.set(localDate, list);
  }
  return map;
}

/** Sums total distance (in meters) across synced Strava runs within [weekStart, weekEnd]. */
export function getWeeklyStravaMeters(
  stravaRuns: StravaRunSummary[],
  weekStart: string,
  weekEnd: string
): number {
  let total = 0;
  for (const run of stravaRuns) {
    const localDate = toLocalDateString(new Date(run.startDate));
    if (localDate >= weekStart && localDate <= weekEnd) {
      total += run.distanceMeters;
    }
  }
  return total;
}

/**
 * Returns Strava runs inside [weekStart, weekEnd] that are not already linked
 * to a PlannedWorkout, sorted chronologically.
 */
export function getUnlinkedStravaRunsForWeek(
  stravaRuns: StravaRunSummary[],
  plannedWorkouts: PlannedWorkout[],
  weekStart: string,
  weekEnd: string
): WeekStravaRunItem[] {
  const linkedIds = new Set<number>(
    plannedWorkouts
      .map((pw) => pw.completedStravaActivityId)
      .filter((id): id is number => typeof id === 'number' && Number.isFinite(id) && id !== 0)
  );

  return stravaRuns
    .filter((run) => !linkedIds.has(run.id))
    .map((run) => ({
      run,
      localDate: toLocalDateString(new Date(run.startDate)),
    }))
    .filter(({ localDate }) => localDate >= weekStart && localDate <= weekEnd)
    .sort(
      (a, b) =>
        a.localDate.localeCompare(b.localDate) ||
        a.run.startDate.localeCompare(b.run.startDate)
    );
}

export function isGarminActivityId(id: number | null | undefined): boolean {
  return typeof id === 'number' && Number.isFinite(id) && id < 0;
}

export function isGarminRunSummary(
  run: Pick<StravaRunSummary, 'id' | 'source'>
): boolean {
  return run.source === 'garmin' || isGarminActivityId(run.id);
}

export function getEnduranceActivityExternalUrl(
  runOrId: Pick<StravaRunSummary, 'id' | 'source' | 'garminActivityId'> | number
): { provider: 'Garmin' | 'Strava'; url: string } {
  if (typeof runOrId === 'number') {
    if (isGarminActivityId(runOrId)) {
      return {
        provider: 'Garmin',
        url: `https://connect.garmin.com/modern/activity/${Math.abs(runOrId)}`,
      };
    }
    return {
      provider: 'Strava',
      url: `https://www.strava.com/activities/${runOrId}`,
    };
  }
  if (isGarminRunSummary(runOrId)) {
    const gId = runOrId.garminActivityId || String(Math.abs(runOrId.id));
    return {
      provider: 'Garmin',
      url: `https://connect.garmin.com/modern/activity/${gId}`,
    };
  }
  return {
    provider: 'Strava',
    url: `https://www.strava.com/activities/${runOrId.id}`,
  };
}
