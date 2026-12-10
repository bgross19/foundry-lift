import { describe, expect, it } from 'vitest';
import {
  buildHybridBlockSummaryCsv,
  compute12WeekRunningTrend,
  compute12WeekStrengthTrend,
  computeRunningZoneDistribution,
} from '../progressAnalytics';
import { getMonthCalendarWeeks } from '../runPlans';
import { buildPaceProfileFromThreshold } from '../runningZones';
import type { PlannedWorkout } from '../../types/running';
import type { StravaRunSummary, Workout } from '../../types/workout';

describe('desktop progress analytics & month calendar helpers', () => {
  const paceProfile = buildPaceProfileFromThreshold(270);
  const today = '2026-12-10';

  it('computes 12-week running trend with rolling 4-week averages and pace zone splits', () => {
    const planned: PlannedWorkout[] = [
      {
        id: 'p1',
        scheduledDate: '2026-12-08',
        sport: 'run',
        title: 'Easy 4 mi',
        notes: '',
        status: 'planned',
        steps: [
          {
            kind: 'step',
            id: 's1',
            intensity: 'active',
            durationType: 'distance',
            durationValue: 4,
            durationUnit: 'mi',
            target: { type: 'pace_zone', paceZone: 'easy' },
          },
        ],
        updatedAt: '2026-12-08T12:00:00Z',
      },
      {
        id: 'p2',
        scheduledDate: '2026-12-10',
        sport: 'run',
        title: 'Tempo 2 mi',
        notes: '',
        status: 'planned',
        steps: [
          {
            kind: 'step',
            id: 's2',
            intensity: 'active',
            durationType: 'distance',
            durationValue: 1,
            durationUnit: 'mi',
            target: { type: 'pace_zone', paceZone: 'threshold' },
          },
        ],
        updatedAt: '2026-12-10T12:00:00Z',
      },
    ];

    const stravaRuns: StravaRunSummary[] = [
      {
        id: 1,
        name: 'Morning Run',
        sportType: 'Run',
        startDate: '2026-12-08T12:00:00Z',
        distanceMeters: 6437,
        movingTimeSec: 1800,
        elapsedTimeSec: 1820,
        elevationGainMeters: 40,
        sufferScore: null,
        averageHeartrate: 145,
        workoutType: null,
      },
    ];

    const runTrend = compute12WeekRunningTrend({
      plannedWorkouts: planned,
      stravaRuns,
      paceProfile,
      todayDateStr: today,
    });
    expect(runTrend).toHaveLength(12);
    expect(runTrend[11].plannedMeters).toBeGreaterThan(8000);
    expect(runTrend[11].actualMeters).toBe(6437);
    expect(runTrend[11].rolling4WkMeters).toBeGreaterThan(0);

    const dist = computeRunningZoneDistribution({
      plannedWorkouts: planned,
      paceProfile,
      todayDateStr: today,
      days: 28,
    });
    expect(dist.totalMeters).toBeGreaterThan(8000);
    const easyItem = dist.zones.find((z) => z.zone === 'easy')!;
    const thresholdItem = dist.zones.find((z) => z.zone === 'threshold')!;
    expect(easyItem.pct).toBe(80);
    expect(thresholdItem.pct).toBe(20);
  });

  it('computes 12-week strength tonnage, working sets, CSV summary, and month calendar grids', () => {
    const workouts: Workout[] = [
      {
        id: 'w1',
        splitId: 'ppl',
        dayKey: 'push',
        title: 'Push',
        gymProfile: 'home',
        startedAt: '2026-12-08T17:00:00Z',
        completedAt: '2026-12-08T17:45:00Z',
        durationSec: 2700,
        totalVolume: 5000,
        notes: '',
        cooldownCompleted: true,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bb_bench_press',
            orderIndex: 0,
            supersetGroup: null,
            targetRepMin: 5,
            targetRepMax: 8,
            restSec: 150,
            effortRating: 'target',
            sets: [
              {
                id: 'st1',
                setIndex: 0,
                isWarmup: false,
                weight: 200,
                reps: 5,
                completed: true,
                isPr: false,
                completedAt: '2026-12-08T17:15:00Z',
                updatedAt: '2026-12-08T17:15:00Z',
              },
            ],
            updatedAt: '2026-12-08T17:45:00Z',
          },
        ],
        updatedAt: '2026-12-08T17:45:00Z',
      },
    ];

    const strengthTrend = compute12WeekStrengthTrend({
      workouts,
      todayDateStr: today,
    });
    expect(strengthTrend).toHaveLength(12);
    expect(strengthTrend[11].sessions).toBe(1);
    expect(strengthTrend[11].workingSets).toBe(1);
    expect(strengthTrend[11].tonnage).toBe(1000);

    const runTrend = compute12WeekRunningTrend({
      plannedWorkouts: [],
      stravaRuns: [],
      todayDateStr: today,
    });
    const csv = buildHybridBlockSummaryCsv({
      runningTrend: runTrend,
      strengthTrend,
      unit: 'mi',
      weightUnits: 'lbs',
    });
    expect(csv.split('\n')).toHaveLength(13);
    expect(csv).toContain('Week Start,Planned Run (mi)');

    const month = getMonthCalendarWeeks('2026-12-10');
    expect(month.monthKey).toBe('2026-12');
    expect(month.weeks).toHaveLength(5);
    expect(month.weeks[0][0]).toBe('2026-11-30');
    expect(month.weeks[4][6]).toBe('2027-01-03');
  });
});
