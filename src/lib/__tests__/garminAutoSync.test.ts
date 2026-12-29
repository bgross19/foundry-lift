import { describe, expect, it } from 'vitest';
import { compilePlannedRunToGarminTrainingJson } from '../../engine/garminTraining';
import type { PlannedWorkout } from '../../types/running';
import type { Workout } from '../../types/workout';
import {
  computeGarminWorkoutSyncHash,
  deduplicatePlannedStrengthWorkouts,
  getGarminWindowEndDate,
  planGarminWindowSync,
} from '../garminAutoSync';

function makeWorkout(overrides: Partial<PlannedWorkout>): PlannedWorkout {
  return {
    id: 'pw-1',
    scheduledDate: '2026-12-29',
    sport: 'run',
    title: 'Easy 4 Miles',
    notes: '',
    status: 'planned',
    estimatedDistanceMeters: 6437,
    steps: [],
    updatedAt: '2026-12-28T10:00:00Z',
    ...overrides,
  };
}

const SAMPLE_STRENGTH_SNAPSHOT: Workout = {
  id: 'snap-1',
  splitId: 'ppl',
  dayKey: 'push',
  title: 'Upper Push',
  gymProfile: 'commercial',
  startedAt: '2026-12-29T10:00:00Z',
  completedAt: null,
  durationSec: 0,
  totalVolume: 0,
  notes: '',
  cooldownCompleted: false,
  exercises: [
    {
      id: 'e1',
      exerciseId: 'bb_bench_press',
      orderIndex: 0,
      supersetGroup: null,
      targetRepMin: 5,
      targetRepMax: 5,
      restSec: 120,
      effortRating: null,
      updatedAt: '2026-12-28T10:00:00Z',
      sets: [
        {
          id: 's1',
          setIndex: 0,
          isWarmup: false,
          weight: 185,
          reps: 5,
          completed: false,
          isPr: false,
          completedAt: null,
          updatedAt: '',
        },
      ],
    },
  ],
  updatedAt: '2026-12-28T10:00:00Z',
};

describe('garminAutoSync planner', () => {
  it('computes rolling 4-day window end date accurately across year boundaries', () => {
    expect(getGarminWindowEndDate('2026-12-28', 4)).toBe('2026-12-31');
    expect(getGarminWindowEndDate('2026-12-30', 4)).toBe('2027-01-02');
    expect(getGarminWindowEndDate('2026-12-28', 1)).toBe('2026-12-28');
  });

  it('skips workouts already synced with a matching content hash', () => {
    const pw = makeWorkout({ id: 'pw-synced', scheduledDate: '2026-12-29' });
    const payload = compilePlannedRunToGarminTrainingJson(pw);
    const hash = computeGarminWorkoutSyncHash(pw.scheduledDate, payload);

    const plan = planGarminWindowSync({
      plannedWorkouts: [
        { ...pw, garminScheduleId: 'sched-1', garminSyncedHash: hash },
      ],
      todayStr: '2026-12-28',
    });

    expect(plan.toPush).toHaveLength(0);
    expect(plan.toUnschedule).toHaveLength(0);
    expect(plan.batchSignature).toBe('');
  });

  it('re-pushes edited runs, includes planned strength snapshots, skips empty strength rows, and unschedules skipped/out-of-window items', () => {
    const unchanged = makeWorkout({ id: 'pw-ok', scheduledDate: '2026-12-28' });
    const unchangedHash = computeGarminWorkoutSyncHash(
      unchanged.scheduledDate,
      compilePlannedRunToGarminTrainingJson(unchanged)
    );
    const edited = makeWorkout({
      id: 'pw-edited',
      scheduledDate: '2026-12-29',
      title: 'Tempo 20 min',
      garminScheduleId: 'sched-old',
      garminWorkoutId: 'wk-old',
      garminSyncedHash: 'g1_00000000',
    });
    const skipped = makeWorkout({
      id: 'pw-skipped',
      scheduledDate: '2026-12-30',
      status: 'skipped',
      garminScheduleId: 'sched-skip',
      garminWorkoutId: 'wk-skip',
    });
    const movedOut = makeWorkout({
      id: 'pw-far',
      scheduledDate: '2027-01-05',
      garminScheduleId: 'sched-far',
      garminWorkoutId: 'wk-far',
    });
    const pastCompleted = makeWorkout({
      id: 'pw-past',
      scheduledDate: '2026-12-27',
      status: 'completed',
      garminScheduleId: 'sched-past',
    });
    const strengthWithSnapshot = makeWorkout({
      id: 'pw-lift-snap',
      scheduledDate: '2026-12-29',
      sport: 'strength',
      title: 'Upper Push',
      strengthSnapshot: SAMPLE_STRENGTH_SNAPSHOT,
    });
    const strengthEmpty = makeWorkout({
      id: 'pw-lift-empty',
      scheduledDate: '2026-12-29',
      sport: 'strength',
      title: 'Unpopulated Lift',
      strengthSnapshot: null,
    });

    const plan = planGarminWindowSync({
      plannedWorkouts: [
        { ...unchanged, garminScheduleId: 'sched-ok', garminSyncedHash: unchangedHash },
        edited,
        skipped,
        movedOut,
        pastCompleted,
        strengthWithSnapshot,
        strengthEmpty,
      ],
      todayStr: '2026-12-28',
    });

    expect(plan.toPush.map((p) => p.plannedWorkoutId).sort()).toEqual([
      'pw-edited',
      'pw-lift-snap',
    ]);
    const liftPush = plan.toPush.find((p) => p.plannedWorkoutId === 'pw-lift-snap');
    expect(liftPush?.workoutPayload.sport).toBe('STRENGTH_TRAINING');
    expect(plan.toUnschedule.map((u) => u.plannedWorkoutId).sort()).toEqual([
      'pw-far',
      'pw-skipped',
    ]);
    expect(plan.batchSignature).not.toBe('');
  });

  it('treats garminWorkoutId alone as synced even when garminScheduleId is null', () => {
    const pw1 = makeWorkout({ id: 'pw-1', scheduledDate: '2026-12-28', title: 'Easy 4' });
    const h1 = computeGarminWorkoutSyncHash(
      pw1.scheduledDate,
      compilePlannedRunToGarminTrainingJson(pw1)
    );
    const pw2 = makeWorkout({ id: 'pw-2', scheduledDate: '2026-12-29', title: 'Tempo 20' });
    const h2 = computeGarminWorkoutSyncHash(
      pw2.scheduledDate,
      compilePlannedRunToGarminTrainingJson(pw2)
    );

    // Zero pushes when all synced workouts have garminWorkoutId + matching hash
    const idlePlan = planGarminWindowSync({
      plannedWorkouts: [
        { ...pw1, garminWorkoutId: '1808613710', garminScheduleId: null, garminSyncedHash: h1 },
        { ...pw2, garminWorkoutId: '1808613717', garminScheduleId: null, garminSyncedHash: h2 },
      ],
      todayStr: '2026-12-28',
    });
    expect(idlePlan.toPush).toHaveLength(0);
    expect(idlePlan.toUnschedule).toHaveLength(0);
    expect(idlePlan.batchSignature).toBe('');

    // Moving only pw2 pushes only pw2 (not pw1)
    const movedInWindow = planGarminWindowSync({
      plannedWorkouts: [
        { ...pw1, garminWorkoutId: '1808613710', garminScheduleId: null, garminSyncedHash: h1 },
        {
          ...pw2,
          scheduledDate: '2026-12-30',
          garminWorkoutId: '1808613717',
          garminScheduleId: null,
          garminSyncedHash: h2,
        },
      ],
      todayStr: '2026-12-28',
    });
    expect(movedInWindow.toPush.map((p) => p.plannedWorkoutId)).toEqual(['pw-2']);

    // Moving pw2 beyond window end unschedules it even with garminScheduleId: null
    const movedOut = planGarminWindowSync({
      plannedWorkouts: [
        { ...pw1, garminWorkoutId: '1808613710', garminScheduleId: null, garminSyncedHash: h1 },
        {
          ...pw2,
          scheduledDate: '2027-01-05',
          garminWorkoutId: '1808613717',
          garminScheduleId: null,
          garminSyncedHash: h2,
        },
      ],
      todayStr: '2026-12-28',
    });
    expect(movedOut.toPush).toHaveLength(0);
    expect(movedOut.toUnschedule.map((u) => u.plannedWorkoutId)).toEqual(['pw-2']);
  });

  it('excludes TempoHQ OFF / Rest Day placeholder runs with no steps, distance, or duration', () => {
    const offDay = makeWorkout({
      id: 'pw-off',
      scheduledDate: '2026-12-29',
      title: 'OFF',
      estimatedDistanceMeters: null,
      estimatedDurationSec: null,
      steps: [],
    });
    const restDay = makeWorkout({
      id: 'pw-rest',
      scheduledDate: '2026-12-30',
      title: 'Rest Day',
      estimatedDistanceMeters: 0,
      estimatedDurationSec: 0,
      steps: [],
    });
    const plan = planGarminWindowSync({
      plannedWorkouts: [offDay, restDay],
      todayStr: '2026-12-28',
    });
    expect(plan.toPush).toHaveLength(0);
    expect(plan.toUnschedule).toHaveLength(0);
  });

  it('produces identical sync hashes regardless of object key insertion order', () => {
    const payloadA = {
      workoutName: '35 min Easy Run',
      description: 'Easy',
      sport: 'RUNNING' as const,
      workoutProvider: 'Foundry' as const,
      workoutSourceId: 'Foundry' as const,
      segments: [
        {
          segmentOrder: 1 as const,
          sport: 'RUNNING' as const,
          steps: [
            {
              type: 'WorkoutStep' as const,
              stepOrder: 1,
              intensity: 'ACTIVE' as const,
              description: 'Easy run',
              durationType: 'TIME' as const,
              durationValue: 2100,
              targetType: 'PACE' as const,
              targetValueLow: 2.756,
              targetValueHigh: 3.095,
            },
          ],
        },
      ],
    };
    const payloadB = {
      workoutName: '35 min Easy Run',
      description: 'Easy',
      sport: 'RUNNING' as const,
      workoutProvider: 'Foundry' as const,
      workoutSourceId: 'Foundry' as const,
      segments: [
        {
          segmentOrder: 1 as const,
          sport: 'RUNNING' as const,
          steps: [
            {
              targetValueHigh: 3.095,
              targetValueLow: 2.756,
              targetType: 'PACE' as const,
              durationValue: 2100,
              durationType: 'TIME' as const,
              description: 'Easy run',
              intensity: 'ACTIVE' as const,
              stepOrder: 1,
              type: 'WorkoutStep' as const,
            },
          ],
        },
      ],
    };
    expect(computeGarminWorkoutSyncHash('2026-12-29', payloadA)).toBe(
      computeGarminWorkoutSyncHash('2026-12-29', payloadB)
    );
  });

  it('deduplicates same-day same-strengthDayKey planned rows while keeping distinct lifts', () => {
    const oldPush = makeWorkout({
      id: 'push-old',
      scheduledDate: '2026-12-29',
      sport: 'strength',
      title: 'Push',
      strengthDayKey: 'push',
      strengthSnapshot: { ...SAMPLE_STRENGTH_SNAPSHOT, updatedAt: '2026-12-28T22:37:00Z' },
      garminWorkoutId: 'gw-old',
      garminScheduleId: 'gs-old',
      updatedAt: '2026-12-28T22:37:00Z',
    });
    const newPush = makeWorkout({
      id: 'push-new',
      scheduledDate: '2026-12-29',
      sport: 'strength',
      title: 'Push',
      strengthDayKey: 'push',
      strengthSnapshot: { ...SAMPLE_STRENGTH_SNAPSHOT, updatedAt: '2026-12-28T23:20:00Z' },
      garminWorkoutId: 'gw-new',
      garminScheduleId: 'gs-new',
      updatedAt: '2026-12-28T23:20:00Z',
    });
    const legs = makeWorkout({
      id: 'legs-1',
      scheduledDate: '2026-12-29',
      sport: 'strength',
      title: 'Legs',
      strengthDayKey: 'legs',
      strengthSnapshot: { ...SAMPLE_STRENGTH_SNAPSHOT, dayKey: 'legs', title: 'Legs' },
      updatedAt: '2026-12-28T22:00:00Z',
    });

    const { kept, droppedDuplicates } = deduplicatePlannedStrengthWorkouts([
      oldPush,
      newPush,
      legs,
    ]);
    expect(kept.map((p) => p.id).sort()).toEqual(['legs-1', 'push-new']);
    expect(droppedDuplicates.map((p) => p.id)).toEqual(['push-old']);

    const plan = planGarminWindowSync({
      plannedWorkouts: [oldPush, newPush, legs],
      todayStr: '2026-12-29',
    });
    expect(plan.toUnschedule.map((u) => u.plannedWorkoutId)).toEqual(['push-old']);
    expect(plan.toPush.map((p) => p.plannedWorkoutId)).not.toContain('push-old');
  });
});
