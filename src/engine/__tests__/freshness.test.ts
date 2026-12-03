import { describe, expect, it } from 'vitest';
import { MOBILITY_DAY_KEY } from '../../data/splits';
import type { Workout } from '../../types/workout';
import {
  calculateMuscleFreshness,
  computeConsistencyStats,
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
});
