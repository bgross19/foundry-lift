import { describe, expect, it } from 'vitest';
import { MOBILITY_DAY_KEY, PT_DAY_KEY } from '../../data/splits';
import type { PlannedWorkout } from '../../types/running';
import type { StravaRunSummary, Workout } from '../../types/workout';
import {
  calculateMuscleFreshness,
  calculateWorkoutMuscleImpact,
  computeConsistencyStats,
  getLeastReadyMuscles,
  recommendNextDay,
} from '../freshness';

describe('freshness & split rotation', () => {
  const now = Date.now();
  const recentLegsWorkout: Workout = {
    id: 'w-legs',
    splitId: 'ppl',
    dayKey: 'legs',
    title: 'Legs',
    gymProfile: 'school',
    startedAt: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
    completedAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
    durationSec: 3000,
    totalVolume: 8000,
    notes: '',
    cooldownCompleted: false,
    updatedAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
    exercises: [
      {
        id: 'e1',
        exerciseId: 'bb_back_squat',
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: 'hard',
        updatedAt: new Date(now).toISOString(),
        sets: [
          {
            id: 's1',
            setIndex: 0,
            isWarmup: false,
            weight: 185,
            reps: 6,
            completed: true,
            isPr: false,
            completedAt: new Date(now).toISOString(),
            updatedAt: new Date(now).toISOString(),
          },
          {
            id: 's2',
            setIndex: 1,
            isWarmup: false,
            weight: 185,
            reps: 6,
            completed: true,
            isPr: false,
            completedAt: new Date(now).toISOString(),
            updatedAt: new Date(now).toISOString(),
          },
          {
            id: 's3',
            setIndex: 2,
            isWarmup: false,
            weight: 185,
            reps: 6,
            completed: true,
            isPr: false,
            completedAt: new Date(now).toISOString(),
            updatedAt: new Date(now).toISOString(),
          },
        ],
      },
    ],
  };

  it('reduces freshness for recently trained muscles and counts weekly sets', () => {
    const f = calculateMuscleFreshness([recentLegsWorkout], now);
    expect(f.quads.freshnessPct).toBeLessThan(70);
    expect(f.quads.weeklyWorkingSets).toBe(3);
    expect(f.chest.freshnessPct).toBe(100);
    expect(f.chest.weeklyWorkingSets).toBe(0);
  });

  it('rotates PPL cleanly from Legs to Push', () => {
    const next = recommendNextDay('ppl', [recentLegsWorkout], now);
    expect(next.key).toBe('push');
  });

  it('computes 16-week consistency heatmap and weekly streaks', () => {
    const twoWeeksAgo: Workout = {
      ...recentLegsWorkout,
      id: 'w-prev-1',
      completedAt: new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
    const threeWeeksAgo: Workout = {
      ...recentLegsWorkout,
      id: 'w-prev-2',
      completedAt: new Date(now - 14 * 24 * 60 * 60 * 1000).toISOString(),
    };

    const stats = computeConsistencyStats(
      [recentLegsWorkout, twoWeeksAgo, threeWeeksAgo],
      now
    );
    expect(stats.weeks).toHaveLength(16);
    expect(stats.totalWorkouts).toBe(3);
    expect(stats.currentWeeklyStreak).toBe(3);
    expect(stats.longestWeeklyStreak).toBe(3);
  });

  it('ignores completed mobility sessions for muscle fatigue and split rotation', () => {
    const mobilityWorkout: Workout = {
      id: 'w-mobility',
      splitId: 'ppl',
      dayKey: MOBILITY_DAY_KEY,
      title: 'Stretching & Mobility',
      gymProfile: 'school',
      startedAt: new Date(now - 30 * 60 * 1000).toISOString(),
      completedAt: new Date(now - 5 * 60 * 1000).toISOString(),
      durationSec: 900,
      totalVolume: 0,
      notes: '',
      cooldownCompleted: false,
      updatedAt: new Date(now - 5 * 60 * 1000).toISOString(),
      exercises: [
        {
          id: 'm1',
          exerciseId: 'mob_couch_stretch',
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 45,
          targetRepMax: 60,
          restSec: 20,
          effortRating: 'easy',
          updatedAt: new Date(now).toISOString(),
          sets: [
            {
              id: 'ms1',
              setIndex: 0,
              isWarmup: false,
              weight: 0,
              reps: 45,
              completed: true,
              isPr: false,
              completedAt: new Date(now).toISOString(),
              updatedAt: new Date(now).toISOString(),
            },
          ],
        },
      ],
    };

    const freshnessOnlyMobility = calculateMuscleFreshness([mobilityWorkout], now);
    expect(freshnessOnlyMobility.quads.freshnessPct).toBe(100);
    expect(freshnessOnlyMobility.quads.weeklyWorkingSets).toBe(0);

    // Even right after Legs -> Mobility, next recommended day still advances to Push (never Mobility)
    const nextAfterLegsThenMobility = recommendNextDay(
      'ppl',
      [recentLegsWorkout, mobilityWorkout],
      now
    );
    expect(nextAfterLegsThenMobility.key).toBe('push');

    // Fresh user with only a mobility session also never defaults to mobility
    const freshNext = recommendNextDay('ppl', [mobilityWorkout], now);
    expect(freshNext.key).not.toBe(MOBILITY_DAY_KEY);
  });

  it('tracks multi-activity days (lifts, runs, mobility) and deduplicates Strava-linked planned runs', () => {
    const fixedNow = new Date(2026, 11, 5, 18, 0, 0).getTime(); // Dec 5, 2026 6pm local
    const isoDay = (day: number) => new Date(2026, 11, day, 12, 0, 0).toISOString();

    const liftOnly: Workout = {
      ...recentLegsWorkout,
      id: 'w-d1',
      title: 'Push Day',
      startedAt: isoDay(1),
      completedAt: isoDay(1),
      updatedAt: isoDay(1),
    };
    const dualLift: Workout = {
      ...recentLegsWorkout,
      id: 'w-d4-lift',
      title: 'Upper Body',
      startedAt: isoDay(4),
      completedAt: isoDay(4),
      updatedAt: isoDay(4),
    };
    const tripleLift: Workout = {
      ...recentLegsWorkout,
      id: 'w-d5-lift',
      title: 'Legs',
      startedAt: isoDay(5),
      completedAt: isoDay(5),
      updatedAt: isoDay(5),
    };
    const mobOnly: Workout = {
      ...recentLegsWorkout,
      id: 'w-d3-mob',
      dayKey: MOBILITY_DAY_KEY,
      title: 'Mobility Flow',
      startedAt: isoDay(3),
      completedAt: isoDay(3),
      updatedAt: isoDay(3),
    };
    const tripleMob: Workout = {
      ...recentLegsWorkout,
      id: 'w-d5-mob',
      dayKey: MOBILITY_DAY_KEY,
      title: 'Evening Stretch',
      startedAt: isoDay(5),
      completedAt: isoDay(5),
      updatedAt: isoDay(5),
    };

    const runs: StravaRunSummary[] = [
      {
        id: 101,
        name: 'Easy Miles',
        sportType: 'Run',
        startDate: isoDay(2),
        distanceMeters: 8047,
        movingTimeSec: 2400,
        elapsedTimeSec: 2450,
        elevationGainMeters: 40,
        sufferScore: null,
        averageHeartrate: 145,
        workoutType: null,
      },
      {
        id: 102,
        name: 'Morning Shakeout',
        sportType: 'Run',
        startDate: isoDay(4),
        distanceMeters: 4828,
        movingTimeSec: 1500,
        elapsedTimeSec: 1520,
        elevationGainMeters: 20,
        sufferScore: null,
        averageHeartrate: 140,
        workoutType: null,
      },
      {
        id: 103,
        name: 'Track Tempo',
        sportType: 'Run',
        startDate: isoDay(5),
        distanceMeters: 9656,
        movingTimeSec: 2700,
        elapsedTimeSec: 2750,
        elevationGainMeters: 30,
        sufferScore: null,
        averageHeartrate: 162,
        workoutType: null,
      },
    ];

    const planned: PlannedWorkout[] = [
      // Linked to Strava run 101 -> should NOT be double-counted on Dec 2
      {
        id: 'pw-linked',
        scheduledDate: '2026-12-02',
        sport: 'run',
        title: 'Easy Miles (Planned)',
        notes: '',
        status: 'completed',
        completedStravaActivityId: 101,
        stravaActual: runs[0],
        estimatedDistanceMeters: 8000,
        updatedAt: isoDay(2),
      },
      // Manual unlinked completed run on Nov 30 -> SHOULD be counted
      {
        id: 'pw-manual-run',
        scheduledDate: '2026-11-30',
        sport: 'run',
        title: 'Manual Treadmill Run',
        notes: '',
        status: 'completed',
        estimatedDistanceMeters: 5000,
        updatedAt: isoDay(1),
      },
    ];

    const stats = computeConsistencyStats(
      [liftOnly, mobOnly, dualLift, tripleLift, tripleMob],
      fixedNow,
      16,
      runs,
      planned
    );

    const flatDays = stats.weeks.flat();
    const byKey = new Map(flatDays.map((d) => [d.dateKey, d]));

    expect(byKey.get('2026-11-30')?.activities).toEqual(['run']);
    expect(byKey.get('2026-12-01')?.activities).toEqual(['lift']);
    expect(byKey.get('2026-12-02')?.activities).toEqual(['run']);
    expect(byKey.get('2026-12-02')?.runCount).toBe(1);
    expect(byKey.get('2026-12-03')?.activities).toEqual(['mobility']);
    expect(byKey.get('2026-12-04')?.activities).toEqual(['lift', 'run']);
    expect(byKey.get('2026-12-05')?.activities).toEqual(['lift', 'run', 'mobility']);

    expect(stats.totalLifts).toBe(3);
    expect(stats.totalRuns).toBe(4);
    expect(stats.totalMobility).toBe(2);
  });

  it('ranks least-ready muscles ascending by freshnessPct and includes Strava run leg fatigue', () => {
    const rested = calculateMuscleFreshness([], now);
    expect(getLeastReadyMuscles(rested, 4)).toEqual([]);

    const recentRun: StravaRunSummary = {
      id: 9001,
      name: 'Tempo 10K',
      sportType: 'Run',
      startDate: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
      distanceMeters: 10000,
      movingTimeSec: 2700,
      elapsedTimeSec: 2750,
      elevationGainMeters: 45,
      sufferScore: 110,
      averageHeartrate: 165,
      workoutType: null,
    };

    const withFatigue = calculateMuscleFreshness([recentLegsWorkout], now, [], [recentRun]);
    const leastReady = getLeastReadyMuscles(withFatigue, 4);
    expect(leastReady).toHaveLength(4);
    for (let i = 1; i < leastReady.length; i++) {
      expect(leastReady[i].freshnessPct).toBeGreaterThanOrEqual(
        leastReady[i - 1].freshnessPct
      );
    }
    expect(leastReady.every((m) => m.freshnessPct < 100)).toBe(true);
    expect(leastReady.some((m) => m.muscle === 'quads')).toBe(true);
  });

  it('computes before/after workout muscle readiness impact sorted by largest drop', () => {
    const impacts = calculateWorkoutMuscleImpact(recentLegsWorkout, [], [], [], now);
    expect(impacts.length).toBeGreaterThan(0);
    const quads = impacts.find((m) => m.muscle === 'quads');
    expect(quads).toBeDefined();
    expect(quads?.beforePct).toBe(100);
    expect(quads?.afterPct).toBeLessThan(100);
    expect(quads?.deltaPct).toBe(quads!.afterPct - quads!.beforePct);
    expect(quads!.deltaPct).toBeLessThan(0);
    for (let i = 1; i < impacts.length; i++) {
      expect(impacts[i].deltaPct).toBeGreaterThanOrEqual(impacts[i - 1].deltaPct);
    }
  });

  it('accounts for prior fatigue and excludes the target workout and future workouts from baseline', () => {
    const earlierWorkout: Workout = {
      ...recentLegsWorkout,
      id: 'w-earlier',
      completedAt: new Date(now - 10 * 60 * 60 * 1000).toISOString(),
    };
    const laterWorkout: Workout = {
      ...recentLegsWorkout,
      id: 'w-later',
      completedAt: new Date(now + 2 * 60 * 60 * 1000).toISOString(),
    };
    const impacts = calculateWorkoutMuscleImpact(
      recentLegsWorkout,
      [recentLegsWorkout, earlierWorkout, laterWorkout],
      [],
      [],
      new Date(recentLegsWorkout.completedAt!).getTime()
    );
    const quads = impacts.find((m) => m.muscle === 'quads');
    expect(quads).toBeDefined();
    expect(quads!.beforePct).toBeLessThan(100);
    expect(quads!.afterPct).toBeLessThan(quads!.beforePct);
    expect(quads!.deltaPct).toBe(quads!.afterPct - quads!.beforePct);

    // Passing the same target workout twice should never double-count it in baseline
    const singleImpacts = calculateWorkoutMuscleImpact(
      recentLegsWorkout,
      [earlierWorkout],
      [],
      [],
      new Date(recentLegsWorkout.completedAt!).getTime()
    );
    expect(impacts).toEqual(singleImpacts);
  });

  it('returns empty muscle impact for mobility and PT sessions', () => {
    const mobilityWorkout: Workout = {
      ...recentLegsWorkout,
      id: 'w-mob-impact',
      dayKey: MOBILITY_DAY_KEY,
    };
    const ptWorkout: Workout = {
      ...recentLegsWorkout,
      id: 'w-pt-impact',
      dayKey: PT_DAY_KEY,
    };
    expect(calculateWorkoutMuscleImpact(mobilityWorkout, [], [], [], now)).toEqual([]);
    expect(calculateWorkoutMuscleImpact(ptWorkout, [], [], [], now)).toEqual([]);
  });
});
