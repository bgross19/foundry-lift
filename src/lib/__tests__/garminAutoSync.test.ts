import { describe, expect, it } from 'vitest';
import { compilePlannedRunToGarminTrainingJson } from '../../engine/garminTraining';
import type { PlannedWorkout } from '../../types/running';
import {
  computeGarminWorkoutSyncHash,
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

  it('re-pushes workouts when date, title, or duration changes and unschedules skipped or out-of-window items', () => {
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
    const strengthIgnored = makeWorkout({
      id: 'pw-lift',
      scheduledDate: '2026-12-29',
      sport: 'strength',
    });

    const plan = planGarminWindowSync({
      plannedWorkouts: [
        { ...unchanged, garminScheduleId: 'sched-ok', garminSyncedHash: unchangedHash },
        edited,
        skipped,
        movedOut,
        pastCompleted,
        strengthIgnored,
      ],
      todayStr: '2026-12-28',
    });

    expect(plan.toPush.map((p) => p.plannedWorkoutId)).toEqual(['pw-edited']);
    expect(plan.toPush[0].existingGarminScheduleId).toBe('sched-old');
    expect(plan.toUnschedule.map((u) => u.plannedWorkoutId).sort()).toEqual([
      'pw-far',
      'pw-skipped',
    ]);
    expect(plan.batchSignature).not.toBe('');
  });
});
