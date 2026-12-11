import { describe, expect, it } from 'vitest';
import {
  buildUnifiedHistoryItems,
  classifyWorkoutKind,
  extractHistoryMonths,
  filterHistoryFeed,
  filterHistoryWorkouts,
} from '../historyFilter';
import { MOBILITY_DAY_KEY } from '../../data/splits';
import type { PlannedWorkout } from '../../types/running';
import type { ExerciseDef, StravaRunSummary, Workout } from '../../types/workout';

const EX_MAP: Record<string, ExerciseDef> = {
  bench_press: {
    id: 'bench_press',
    name: 'Barbell Bench Press',
    category: 'compound',
    movementPattern: 'horizontal_push',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps'],
    requiredEquipment: ['barbell'],
    loadType: 'barbell',
    runnerFriendly: true,
    formCue: 'Pinch shoulder blades.',
  },
  back_squat: {
    id: 'back_squat',
    name: 'Back Squat',
    category: 'compound',
    movementPattern: 'squat',
    primaryMuscles: ['quads', 'glutes'],
    secondaryMuscles: ['core'],
    requiredEquipment: ['barbell', 'rack'],
    loadType: 'barbell',
    runnerFriendly: true,
    formCue: 'Brace core.',
  },
  pigeon_pose: {
    id: 'pigeon_pose',
    name: 'Pigeon Pose',
    category: 'isolation',
    movementPattern: 'mobility',
    primaryMuscles: ['glutes'],
    secondaryMuscles: [],
    requiredEquipment: ['bodyweight'],
    loadType: 'bodyweight_plus',
    runnerFriendly: true,
    formCue: 'Square hips.',
  },
};

function makeWorkout(id: string, iso: string, title: string, exerciseId: string, notes = ''): Workout {
  return {
    id,
    splitId: 'ppl',
    dayKey: 'push',
    title,
    gymProfile: 'school',
    startedAt: iso,
    completedAt: iso,
    durationSec: 2700,
    totalVolume: 5000,
    notes,
    cooldownCompleted: false,
    exercises: [
      {
        id: `${id}-ex`,
        exerciseId,
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: 'target',
        sets: [],
        updatedAt: iso,
      },
    ],
    updatedAt: iso,
  };
}

describe('historyFilter helpers', () => {
  const wDec = makeWorkout('1', '2026-12-03T15:00:00Z', 'Upper Push A', 'bench_press', 'Felt snappy');
  const wNov1 = makeWorkout('2', '2026-11-20T15:00:00Z', 'Leg Strength', 'back_squat', 'Heavy top set');
  const wNov2 = makeWorkout('3', '2026-11-05T15:00:00Z', 'Upper Push B', 'bench_press');
  const draftOnly: Workout = { ...wDec, id: 'draft', completedAt: null };
  const all = [wNov2, wDec, wNov1, draftOnly];

  it('extracts sorted month options excluding incomplete drafts', () => {
    const months = extractHistoryMonths(all);
    expect(months.map((m) => [m.key, m.count])).toEqual([
      ['2026-12', 1],
      ['2026-11', 2],
    ]);
  });

  it('filters by query (title, exercise, muscle, notes), monthKey, and date bounds', () => {
    expect(
      filterHistoryWorkouts(all, EX_MAP, {
        query: 'squat',
        monthKey: 'all',
        fromDate: '',
        toDate: '',
      }).map((w) => w.id)
    ).toEqual(['2']);

    expect(
      filterHistoryWorkouts(all, EX_MAP, {
        query: 'quads',
        monthKey: 'all',
        fromDate: '',
        toDate: '',
      }).map((w) => w.id)
    ).toEqual(['2']);

    expect(
      filterHistoryWorkouts(all, EX_MAP, {
        query: 'snappy',
        monthKey: 'all',
        fromDate: '',
        toDate: '',
      }).map((w) => w.id)
    ).toEqual(['1']);

    expect(
      filterHistoryWorkouts(all, EX_MAP, {
        query: '',
        monthKey: '2026-11',
        fromDate: '2026-11-10',
        toDate: '2026-11-30',
      }).map((w) => w.id)
    ).toEqual(['2']);
  });

  it('builds a unified Lifts/Runs/Mobility feed, deduplicates matched runs, and filters by activity toggles', () => {
    const mobilityW: Workout = {
      ...makeWorkout('mob1', '2026-12-04T15:00:00Z', 'Hip Mobility Reset', 'pigeon_pose'),
      dayKey: MOBILITY_DAY_KEY,
    };
    const prWorkout: Workout = {
      ...wDec,
      exercises: [
        {
          ...wDec.exercises[0],
          sets: [
            {
              id: 'pr1',
              setIndex: 0,
              isWarmup: false,
              weight: 225,
              reps: 5,
              completed: true,
              isPr: true,
              completedAt: '2026-12-03T15:00:00Z',
              updatedAt: '2026-12-03T15:00:00Z',
            },
          ],
        },
      ],
    };

    const stravaRuns: StravaRunSummary[] = [
      {
        id: 9001,
        name: 'Canal Tempo Run',
        sportType: 'Run',
        startDate: '2026-12-05T12:00:00Z',
        distanceMeters: 8047,
        movingTimeSec: 2400,
        elapsedTimeSec: 2420,
        elevationGainMeters: 35,
        sufferScore: null,
        averageHeartrate: 158,
        workoutType: null,
      },
    ];

    const plannedWorkouts: PlannedWorkout[] = [
      {
        id: 'matched-plan',
        scheduledDate: '2026-12-05',
        sport: 'run',
        title: 'Threshold 5 Miler',
        notes: 'Hit target splits',
        status: 'completed',
        completedStravaActivityId: 9001,
        updatedAt: '2026-12-05T13:00:00Z',
      },
      {
        id: 'standalone-plan',
        scheduledDate: '2026-12-02',
        sport: 'run',
        title: 'Easy Treadmill Shakeout',
        notes: '',
        status: 'completed',
        estimatedDistanceMeters: 4828,
        estimatedDurationSec: 1620,
        updatedAt: '2026-12-02T13:00:00Z',
      },
    ];

    expect(classifyWorkoutKind(wDec, EX_MAP)).toBe('lift');
    expect(classifyWorkoutKind(mobilityW, EX_MAP)).toBe('mobility');

    const unified = buildUnifiedHistoryItems({
      workouts: [prWorkout, wNov1, mobilityW],
      exerciseMap: EX_MAP,
      stravaRuns,
      plannedWorkouts,
    });

    // 2 lifts + 1 mobility + 2 runs (matched Strava + standalone planned, no duplicate)
    expect(unified.length).toBe(5);

    expect(
      filterHistoryFeed(unified, EX_MAP, {
        query: '',
        monthKey: 'all',
        fromDate: '',
        toDate: '',
        activityTypes: ['run'],
      }).map((i) => i.id)
    ).toEqual(['strava:9001', 'planned:standalone-plan']);

    expect(
      filterHistoryFeed(unified, EX_MAP, {
        query: '',
        monthKey: 'all',
        fromDate: '',
        toDate: '',
        activityTypes: ['mobility'],
      }).map((i) => i.id)
    ).toEqual(['mob1']);

    expect(
      filterHistoryFeed(unified, EX_MAP, {
        query: '',
        monthKey: 'all',
        fromDate: '',
        toDate: '',
        activityTypes: ['lift'],
        prsOnly: true,
      }).map((i) => i.id)
    ).toEqual(['1']);
  });
});
