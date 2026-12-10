import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import type { PlannedWorkout } from '../../types/running';
import type { Workout } from '../../types/workout';
import {
  ACTIVE_WORKOUT_TAG,
  buildWorkoutNotificationPayload,
  checkDueInAppReminders,
  findNextPendingSet,
} from '../notifications';

describe('lock-screen workout notification builder', () => {
  const sampleWorkout: Workout = {
    id: 'w-1',
    splitId: 'ppl',
    dayKey: 'legs',
    title: 'Legs',
    gymProfile: 'school',
    startedAt: '2026-11-30T17:00:00.000Z',
    completedAt: null,
    durationSec: 0,
    totalVolume: 0,
    notes: '',
    cooldownCompleted: false,
    updatedAt: '2026-11-30T17:00:00.000Z',
    exercises: [
      {
        id: 'ex-1',
        exerciseId: 'bb_back_squat',
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: null,
        updatedAt: '2026-11-30T17:00:00.000Z',
        sets: [
          {
            id: 'wu-1',
            setIndex: 0,
            isWarmup: true,
            weight: 95,
            reps: 6,
            completed: false,
            isPr: false,
            completedAt: null,
            updatedAt: '2026-11-30T17:00:00.000Z',
          },
          {
            id: 's-1',
            setIndex: 1,
            isWarmup: false,
            weight: 185,
            reps: 6,
            completed: true,
            isPr: false,
            completedAt: '2026-11-30T17:05:00.000Z',
            updatedAt: '2026-11-30T17:05:00.000Z',
          },
          {
            id: 's-2',
            setIndex: 2,
            isWarmup: false,
            weight: 185,
            reps: 6,
            completed: false,
            isPr: false,
            completedAt: null,
            updatedAt: '2026-11-30T17:00:00.000Z',
          },
        ],
      },
      {
        id: 'ex-2',
        exerciseId: 'pull_up',
        orderIndex: 1,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: null,
        updatedAt: '2026-11-30T17:00:00.000Z',
        sets: [
          {
            id: 's-3',
            setIndex: 0,
            isWarmup: false,
            weight: 0,
            reps: 8,
            completed: false,
            isPr: false,
            completedAt: null,
            updatedAt: '2026-11-30T17:00:00.000Z',
          },
        ],
      },
    ],
  };

  it('skips warmups and completed sets when finding the next pending working set', () => {
    const next = findNextPendingSet(sampleWorkout, EXERCISE_MAP, 'lbs');
    expect(next).toEqual({
      exerciseName: 'Barbell Back Squat',
      setSummary: '185 lbs × 6',
    });

    const bwWorkout: Workout = {
      ...sampleWorkout,
      exercises: [sampleWorkout.exercises[1]],
    };
    expect(findNextPendingSet(bwWorkout, EXERCISE_MAP, 'lbs')).toEqual({
      exerciseName: 'Pull-Ups (Pronated)',
      setSummary: 'BW × 8',
    });
  });

  it('builds rest-timer lock-screen notification with +30s and Skip Rest actions', () => {
    const endsAt = Date.now() + 105_000;
    const payload = buildWorkoutNotificationPayload({
      workout: sampleWorkout,
      exerciseMap: EXERCISE_MAP,
      units: 'lbs',
      elapsedSec: 720,
      completedSets: 1,
      totalWorkingSets: 3,
      restRemainingSec: 105,
      restEndsAtMs: endsAt,
      restExerciseName: 'Barbell Back Squat',
    });

    expect(payload.tag).toBe(ACTIVE_WORKOUT_TAG);
    expect(payload.title).toContain('Rest 1:45 · Ends');
    expect(payload.body).toContain('Next: Barbell Back Squat (185 lbs × 6)');
    expect(payload.body).toContain('1/3 sets');
    expect(payload.actions.map((a) => a.action)).toEqual(['add_30s', 'skip_rest']);
  });

  it('builds active-lifting notification when not resting', () => {
    const payload = buildWorkoutNotificationPayload({
      workout: sampleWorkout,
      exerciseMap: EXERCISE_MAP,
      units: 'lbs',
      elapsedSec: 1450,
      completedSets: 1,
      totalWorkingSets: 3,
      restRemainingSec: null,
      restEndsAtMs: null,
      restExerciseName: null,
    });

    expect(payload.title).toBe('Legs · 24:10');
    expect(payload.actions.map((a) => a.action)).toEqual(['open']);
  });
});

describe('scheduled workout reminder checks', () => {
  it('returns only today planned workouts whose reminder time has arrived', () => {
    const now = new Date(2026, 11, 10, 9, 30, 0); // 2026-12-10 09:30 local
    const planned: PlannedWorkout[] = [
      {
        id: 'due-1',
        scheduledDate: '2026-12-10',
        sport: 'strength',
        title: 'Push Day',
        notes: '',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '08:00',
        updatedAt: now.toISOString(),
      },
      {
        id: 'future-time',
        scheduledDate: '2026-12-10',
        sport: 'strength',
        title: 'Pull Day',
        notes: '',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '17:00',
        updatedAt: now.toISOString(),
      },
      {
        id: 'completed-1',
        scheduledDate: '2026-12-10',
        sport: 'strength',
        title: 'Already Done',
        notes: '',
        status: 'completed',
        reminderEnabled: true,
        reminderTime: '07:00',
        updatedAt: now.toISOString(),
      },
      {
        id: 'tomorrow-1',
        scheduledDate: '2026-12-11',
        sport: 'strength',
        title: 'Legs Tomorrow',
        notes: '',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '07:00',
        updatedAt: now.toISOString(),
      },
    ];

    const due = checkDueInAppReminders(planned, now);
    expect(due.map((p) => p.id)).toEqual(['due-1']);
  });
});
