import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import {
  computeProgressMetrics,
  groupLoggedExercisesByMuscle,
  resolveProgressStatCards,
} from '../progressStats';
import type { Workout } from '../../types/workout';

function makeCompletedWorkout(
  id: string,
  daysAgo: number,
  nowMs: number,
  effort: 'easy' | 'target' | 'hard',
  isPr = false
): Workout {
  const iso = new Date(nowMs - daysAgo * 24 * 60 * 60 * 1000).toISOString();
  return {
    id,
    splitId: 'ppl',
    dayKey: 'legs',
    title: 'Legs',
    gymProfile: 'school',
    startedAt: iso,
    completedAt: iso,
    durationSec: 2400,
    totalVolume: 3000,
    notes: '',
    cooldownCompleted: false,
    exercises: [
      {
        id: `${id}-ex`,
        exerciseId: 'back_squat',
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: effort,
        sets: [
          {
            id: `${id}-s1`,
            setIndex: 0,
            isWarmup: false,
            weight: 225,
            reps: 5,
            completed: true,
            isPr,
            completedAt: iso,
            updatedAt: iso,
          },
        ],
        updatedAt: iso,
      },
    ],
    updatedAt: iso,
  };
}

describe('progressStats helpers', () => {
  it('resolves 3 unique valid stat card IDs with defaults filling gaps', () => {
    expect(resolveProgressStatCards(null)).toEqual([
      'sessions_7d',
      'volume_7d',
      'effort_80_20',
    ]);
    expect(resolveProgressStatCards(['prs_30d', 'prs_30d'])).toEqual([
      'prs_30d',
      'sessions_7d',
      'volume_7d',
    ]);
  });

  it('uses a 30-day rolling window for 80/20 Effort and PRs and 7-day window for weekly volume', () => {
    const nowMs = new Date('2026-12-04T18:00:00Z').getTime();
    const workouts: Workout[] = [
      makeCompletedWorkout('w1', 2, nowMs, 'target', true),
      makeCompletedWorkout('w2', 12, nowMs, 'easy', false),
      makeCompletedWorkout('w3', 20, nowMs, 'hard', true),
      // Older than 30d -> excluded from 80/20 effort and 30d PRs
      makeCompletedWorkout('w-old', 45, nowMs, 'hard', true),
    ];

    const summary = computeProgressMetrics({
      workouts,
      stravaRuns: [
        {
          id: 1,
          name: 'Run',
          sportType: 'Run',
          startDate: new Date(nowMs - 2 * 24 * 60 * 60 * 1000).toISOString(),
          distanceMeters: 8000,
          movingTimeSec: 2400,
          elapsedTimeSec: 2400,
          elevationGainMeters: 20,
          sufferScore: null,
          averageHeartrate: null,
          workoutType: 0,
        },
      ],
      currentWeeklyStreak: 4,
      units: 'lbs',
      runUnit: 'mi',
      weeklySessionGoal: 4,
      nowMs,
    });

    expect(summary.sessions7d).toBe(1);
    expect(summary.volume7d).toBe(3000);
    expect(summary.workingSets7d).toBe(1);
    expect(summary.prs30d).toBe(2);
    expect(summary.runDistance7dMeters).toBe(8000);
    expect(summary.weeklySessionGoal).toBe(4);
    expect(summary.effort30d).toEqual({
      pct: 67,
      controlled: 2,
      hard: 1,
      totalRated: 3,
    });
  });

  it('excludes mobility workouts and mobility drills from 80/20 strength effort tracking', () => {
    const nowMs = new Date('2026-12-04T18:00:00Z').getTime();
    const strengthWorkout = makeCompletedWorkout('strength-1', 1, nowMs, 'target', false);
    const mobilityWorkout: Workout = {
      ...makeCompletedWorkout('mobility-1', 1, nowMs, 'hard', false),
      dayKey: 'mobility',
      title: 'Mobility Flow',
      totalVolume: 0,
      exercises: [
        {
          id: 'mob-ex-1',
          exerciseId: 'world_greatest_stretch',
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 45,
          targetRepMax: 60,
          restSec: 30,
          effortRating: 'hard',
          sets: [
            {
              id: 'mob-s-1',
              setIndex: 0,
              isWarmup: false,
              weight: 0,
              reps: 45,
              completed: true,
              isPr: false,
              completedAt: new Date(nowMs).toISOString(),
              updatedAt: new Date(nowMs).toISOString(),
            },
          ],
          updatedAt: new Date(nowMs).toISOString(),
        },
      ],
    };

    const summary = computeProgressMetrics({
      workouts: [strengthWorkout, mobilityWorkout],
      stravaRuns: [],
      currentWeeklyStreak: 1,
      units: 'lbs',
      runUnit: 'mi',
      weeklySessionGoal: 4,
      nowMs,
    });

    expect(summary.sessions7d).toBe(2);
    expect(summary.effort30d).toEqual({
      pct: 100,
      controlled: 1,
      hard: 0,
      totalRated: 1,
    });
  });

  it('groups logged exercises by primary muscle group, sorts by sessions, and splits mobility/PT', () => {
    const groups = groupLoggedExercisesByMuscle([
      { ex: EXERCISE_MAP['db_hammer_curl'], history: [1] },
      { ex: EXERCISE_MAP['bb_back_squat'], history: [1, 2, 3] },
      { ex: EXERCISE_MAP['bb_bench_press'], history: [1, 2] },
      { ex: EXERCISE_MAP['bb_curl'], history: [1, 2, 3, 4] },
      { ex: EXERCISE_MAP['mob_ankle_wall_mob'], history: [1] },
    ]);

    expect(groups.map((g) => g.key)).toEqual(['chest', 'biceps', 'quads', 'mobility']);
    expect(groups.find((g) => g.key === 'biceps')?.items.map((i) => i.ex.id)).toEqual([
      'bb_curl',
      'db_hammer_curl',
    ]);
    expect(groups.find((g) => g.key === 'biceps')?.totalSessions).toBe(5);
    expect(groups.some((g) => g.key === 'neck')).toBe(false);
    expect(groups.find((g) => g.key === 'mobility')?.label).toBe('Mobility');
  });
});
