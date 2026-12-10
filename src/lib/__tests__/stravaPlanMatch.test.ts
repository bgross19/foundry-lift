import { describe, expect, it } from 'vitest';
import {
  formatStravaActualSummary,
  getStravaRunsByDate,
  getUnlinkedStravaRunsForWeek,
  getWeeklyStravaMeters,
  matchStravaRunsToPlannedWorkouts,
} from '../stravaPlanMatch';
import type { PlannedWorkout } from '../../types/running';
import type { StravaRunSummary } from '../../types/workout';

function makePlannedRun(overrides: Partial<PlannedWorkout> = {}): PlannedWorkout {
  return {
    id: overrides.id ?? 'pw-1',
    scheduledDate: overrides.scheduledDate ?? '2026-12-04',
    sport: overrides.sport ?? 'run',
    title: overrides.title ?? 'Easy Aerobic Run',
    notes: '',
    status: overrides.status ?? 'planned',
    runCategory: 'easy',
    priority: 'easy',
    estimatedDistanceMeters: overrides.estimatedDistanceMeters ?? 8047, // ~5 mi
    completedStravaActivityId: overrides.completedStravaActivityId ?? null,
    updatedAt: '2026-12-04T08:00:00Z',
  };
}

function makeStravaRun(overrides: Partial<StravaRunSummary> = {}): StravaRunSummary {
  return {
    id: overrides.id ?? 1001,
    name: overrides.name ?? 'Morning Run',
    sportType: 'Run',
    startDate: overrides.startDate ?? '2026-12-04T13:00:00Z',
    distanceMeters: overrides.distanceMeters ?? 8100,
    movingTimeSec: overrides.movingTimeSec ?? 2400,
    elapsedTimeSec: overrides.elapsedTimeSec ?? 2420,
    elevationGainMeters: overrides.elevationGainMeters ?? 42,
    sufferScore: 45,
    averageHeartrate: overrides.averageHeartrate ?? 148,
    workoutType: 0,
  };
}

describe('stravaPlanMatch helpers', () => {
  it('matches same-day Strava runs, prefers closest distance, and avoids double-matching', () => {
    const planned1 = makePlannedRun({
      id: 'pw-1',
      scheduledDate: '2026-12-04',
      estimatedDistanceMeters: 8047,
    });
    const planned2 = makePlannedRun({
      id: 'pw-2',
      scheduledDate: '2026-12-04',
      title: 'Shakeout',
      estimatedDistanceMeters: 3218,
    });
    const strengthPlan = makePlannedRun({
      id: 'pw-str',
      sport: 'strength',
      scheduledDate: '2026-12-04',
    });
    const alreadyDone = makePlannedRun({
      id: 'pw-done',
      scheduledDate: '2026-12-03',
      status: 'completed',
      completedStravaActivityId: 999,
    });

    const runs = [
      makeStravaRun({ id: 101, distanceMeters: 3250, startDate: '2026-12-04T21:00:00Z' }),
      makeStravaRun({ id: 102, distanceMeters: 8080, startDate: '2026-12-04T13:00:00Z' }),
      makeStravaRun({ id: 999, distanceMeters: 5000, startDate: '2026-12-03T13:00:00Z' }),
    ];

    const matches = matchStravaRunsToPlannedWorkouts(
      [planned1, planned2, strengthPlan, alreadyDone],
      runs,
      '2026-12-04T22:00:00Z'
    );

    expect(matches).toHaveLength(2);
    expect(matches[0]).toMatchObject({
      id: 'pw-1',
      status: 'completed',
      completedStravaActivityId: 102,
      updatedAt: '2026-12-04T22:00:00Z',
    });
    expect(matches[0].stravaActual?.id).toBe(102);
    expect(matches[1]).toMatchObject({
      id: 'pw-2',
      status: 'completed',
      completedStravaActivityId: 101,
    });
  });

  it('formats actual distance, duration, pace, HR, and elevation cleanly', () => {
    const run = makeStravaRun({
      distanceMeters: 16093.44, // 10.0 mi
      movingTimeSec: 4500, // 75:00 -> 7:30/mi
      averageHeartrate: 154.6,
      elevationGainMeters: 100,
    });
    const sum = formatStravaActualSummary(run, 'mi');
    expect(sum.distanceLabel).toContain('10');
    expect(sum.durationLabel).toBe('1:15:00');
    expect(sum.paceLabel).toBe('7:30 /mi');
    expect(sum.hrLabel).toBe('155 bpm');
    expect(sum.elevationLabel).toBe('328 ft');

    const kmSum = formatStravaActualSummary(run, 'km');
    expect(kmSum.elevationLabel).toBe('100 m');
  });

  it('groups synced Strava runs by date, sums weekly distance, and returns unlinked runs in range', () => {
    const plannedLinked = makePlannedRun({
      id: 'pw-linked',
      scheduledDate: '2026-12-08',
      status: 'completed',
      completedStravaActivityId: 201,
    });
    const runs = [
      makeStravaRun({ id: 201, name: 'Tue Linked', distanceMeters: 8000, startDate: '2026-12-08T13:00:00Z' }),
      makeStravaRun({ id: 202, name: 'Thu Unplanned', distanceMeters: 6400, startDate: '2026-12-10T18:00:00Z' }),
      makeStravaRun({ id: 203, name: 'Mon Shakeout', distanceMeters: 4800, startDate: '2026-12-07T14:00:00Z' }),
      makeStravaRun({ id: 204, name: 'Prev Week', distanceMeters: 10000, startDate: '2026-12-05T15:00:00Z' }),
    ];

    const byDate = getStravaRunsByDate(runs);
    expect(byDate.get('2026-12-08')).toHaveLength(1);
    expect(byDate.get('2026-12-10')).toHaveLength(1);

    const weekMeters = getWeeklyStravaMeters(runs, '2026-12-07', '2026-12-13');
    expect(weekMeters).toBe(19200);

    const unlinked = getUnlinkedStravaRunsForWeek(
      runs,
      [plannedLinked],
      '2026-12-07',
      '2026-12-13'
    );
    expect(unlinked.map((item) => item.run.id)).toEqual([203, 202]);
  });
});
