import { toLocalDateString } from '../engine/hybridPlan';
import { formatDistanceMeters, formatPace } from '../engine/runningZones';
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
      .filter((id): id is number => typeof id === 'number' && id > 0)
  );

  const updates: PlannedWorkout[] = [];

  for (const pw of plannedWorkouts) {
    if (pw.sport !== 'run' || pw.status !== 'planned' || pw.completedStravaActivityId != null) {
      continue;
    }

    const candidates = stravaRuns.filter(
      (run) =>
        !usedActivityIds.has(run.id) &&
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
}

/**
 * Formats actual distance, elapsed/moving duration, average pace, HR, and elevation gain
 * from a linked Strava run summary.
 */
export function formatStravaActualSummary(
  run: StravaRunSummary,
  unit: RunDistanceUnit
): StravaActualSummary {
  const distanceLabel = formatDistanceMeters(run.distanceMeters, unit);
  const durationSec = run.movingTimeSec || run.elapsedTimeSec || 0;
  const durationLabel = formatDuration(durationSec);

  let paceLabel: string | null = null;
  if (run.distanceMeters >= 100 && durationSec > 0) {
    const secPerKm = durationSec / (run.distanceMeters / 1000);
    paceLabel = formatPace(secPerKm, unit);
  }

  const hrLabel =
    run.averageHeartrate != null && run.averageHeartrate > 0
      ? `${Math.round(run.averageHeartrate)} bpm`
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
  };
}
