import { describe, expect, it } from 'vitest';
import {
  computeHoldTimerSnapshot,
  findNextIncompleteExerciseId,
  findNextSupersetPartnerId,
  HOLD_COUNTDOWN_SEC,
  isExerciseCompleted,
  summarizeCompletedExercise,
} from '../workoutFocus';
import type { ExerciseDef, WorkoutExercise, WorkoutSet } from '../../types/workout';

function makeSet(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: overrides.id ?? 's-1',
    setIndex: overrides.setIndex ?? 0,
    isWarmup: overrides.isWarmup ?? false,
    weight: overrides.weight ?? 135,
    reps: overrides.reps ?? 8,
    completed: overrides.completed ?? false,
    isPr: overrides.isPr ?? false,
    completedAt: overrides.completedAt ?? null,
    updatedAt: overrides.updatedAt ?? '2026-12-04T12:00:00Z',
  };
}

function makeExercise(id: string, sets: WorkoutSet[]): WorkoutExercise {
  return {
    id,
    exerciseId: 'bench_press',
    orderIndex: 0,
    targetRepMin: 6,
    targetRepMax: 8,
    restSec: 150,
    supersetGroup: null,
    effortRating: null,
    sets,
    updatedAt: '2026-12-04T12:00:00Z',
  };
}

const BARBELL_DEF: ExerciseDef = {
  id: 'bench_press',
  name: 'Barbell Bench Press',
  category: 'compound',
  movementPattern: 'horizontal_push',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['triceps'],
  requiredEquipment: ['barbell', 'bench'],
  loadType: 'barbell',
  runnerFriendly: true,
  formCue: 'Keep shoulder blades retracted.',
};

const BW_DEF: ExerciseDef = {
  ...BARBELL_DEF,
  id: 'pullup',
  name: 'Weighted Pull-Up',
  movementPattern: 'vertical_pull',
  requiredEquipment: ['pullup_bar'],
  loadType: 'bodyweight_plus',
};

const DB_DEF: ExerciseDef = {
  ...BARBELL_DEF,
  id: 'db_row',
  name: 'Single-Arm Dumbbell Row',
  movementPattern: 'horizontal_pull',
  requiredEquipment: ['dumbbell', 'bench'],
  loadType: 'dumbbell',
  dumbbellMode: 'each',
};

const PLANK_DEF: ExerciseDef = {
  ...BARBELL_DEF,
  id: 'weighted_plank',
  name: 'Weighted Plank',
  category: 'isolation',
  movementPattern: 'core',
  requiredEquipment: ['bodyweight'],
  loadType: 'bodyweight_plus',
};

describe('workoutFocus helpers', () => {
  it('checks working-set completion while ignoring unchecked warmups and empty sets', () => {
    const doneWithWarmup = makeExercise('ex-1', [
      makeSet({ id: 'w1', isWarmup: true, completed: false }),
      makeSet({ id: 's1', completed: true }),
      makeSet({ id: 's2', completed: true }),
    ]);
    expect(isExerciseCompleted(doneWithWarmup)).toBe(true);

    const incomplete = makeExercise('ex-2', [
      makeSet({ id: 's1', completed: true }),
      makeSet({ id: 's2', completed: false }),
    ]);
    expect(isExerciseCompleted(incomplete)).toBe(false);

    const warmupOnlyDone = makeExercise('ex-3', [
      makeSet({ id: 'w1', isWarmup: true, completed: true }),
    ]);
    expect(isExerciseCompleted(warmupOnlyDone)).toBe(true);

    const empty = makeExercise('ex-4', []);
    expect(isExerciseCompleted(empty)).toBe(false);
  });

  it('finds the next incomplete lift in order and wraps around when needed', () => {
    const ex1 = makeExercise('ex-1', [makeSet({ id: '1', completed: true })]);
    const ex2 = makeExercise('ex-2', [makeSet({ id: '2', completed: false })]);
    const ex3 = makeExercise('ex-3', [makeSet({ id: '3', completed: true })]);
    const exercises = [ex1, ex2, ex3];

    expect(findNextIncompleteExerciseId(exercises, 'ex-1')).toBe('ex-2');
    expect(findNextIncompleteExerciseId(exercises, 'ex-3')).toBe('ex-2');
    expect(findNextIncompleteExerciseId(exercises)).toBe('ex-2');

    const allDone = [
      ex1,
      makeExercise('ex-2', [makeSet({ id: '2', completed: true })]),
      ex3,
    ];
    expect(findNextIncompleteExerciseId(allDone, 'ex-2')).toBeNull();
  });

  it('summarizes completed sets, PR counts, and best set labels across load types', () => {
    const weightedEx = makeExercise('w', [
      makeSet({ id: 'w1', isWarmup: true, weight: 95, reps: 10, completed: true }),
      makeSet({ id: 's1', weight: 185, reps: 6, completed: true }),
      makeSet({ id: 's2', weight: 185, reps: 8, completed: true, isPr: true }),
    ]);
    expect(summarizeCompletedExercise(weightedEx, BARBELL_DEF, 'lbs', false)).toEqual({
      completedSets: 2,
      totalSets: 2,
      bestSetLabel: '185 lbs × 8',
      prCount: 1,
    });

    const bwEx = makeExercise('bw', [
      makeSet({ id: 's1', weight: 25, reps: 8, completed: true }),
    ]);
    expect(summarizeCompletedExercise(bwEx, BW_DEF, 'lbs', false).bestSetLabel).toBe(
      'BW + 25 lbs × 8'
    );

    const dbEx = makeExercise('db', [
      makeSet({ id: 's1', weight: 60, reps: 10, completed: true }),
    ]);
    expect(summarizeCompletedExercise(dbEx, DB_DEF, 'lbs', false).bestSetLabel).toBe(
      '60 lbs ea × 10'
    );

    const timedWeighted = makeExercise('t1', [
      makeSet({ id: 's1', weight: 25, reps: 45, completed: true }),
    ]);
    expect(summarizeCompletedExercise(timedWeighted, PLANK_DEF, 'lbs', true).bestSetLabel).toBe(
      'BW + 25 lbs × 45s'
    );

    const timedBw = makeExercise('t2', [
      makeSet({ id: 's1', weight: 0, reps: 60, completed: true }),
    ]);
    expect(summarizeCompletedExercise(timedBw, PLANK_DEF, 'lbs', true).bestSetLabel).toBe(
      '60s'
    );
  });

  it('identifies the superset partner lift needing the next working set across rounds and tri-sets', () => {
    const makeSupersetEx = (
      id: string,
      supersetGroup: string | null,
      sets: WorkoutSet[]
    ): WorkoutExercise => ({
      ...makeExercise(id, sets),
      supersetGroup,
    });

    // Non-superset lift returns null
    const solo = makeSupersetEx('solo', null, [makeSet({ id: 's1', completed: true })]);
    expect(findNextSupersetPartnerId([solo], 'solo')).toBeNull();

    // 2-lift superset [A (with 1 warmup), B (no warmup)], 3 rounds
    const exA = makeSupersetEx('ex-a', 'A', [
      makeSet({ id: 'a-wu', isWarmup: true, completed: false }),
      makeSet({ id: 'a-1', completed: true }),
      makeSet({ id: 'a-2', completed: false }),
      makeSet({ id: 'a-3', completed: false }),
    ]);
    const exB = makeSupersetEx('ex-b', 'A', [
      makeSet({ id: 'b-1', completed: false }),
      makeSet({ id: 'b-2', completed: false }),
      makeSet({ id: 'b-3', completed: false }),
    ]);

    // Round 1: A set 1 done -> scroll to B; B set 1 done -> round complete (null)
    expect(findNextSupersetPartnerId([exA, exB], 'ex-a')).toBe('ex-b');
    const exBRound1 = makeSupersetEx('ex-b', 'A', [
      makeSet({ id: 'b-1', completed: true }),
      makeSet({ id: 'b-2', completed: false }),
      makeSet({ id: 'b-3', completed: false }),
    ]);
    expect(findNextSupersetPartnerId([exA, exBRound1], 'ex-b')).toBeNull();

    // If user checks off B first on round 2, wraps upward to A cleanly
    const exBRound2First = makeSupersetEx('ex-b', 'A', [
      makeSet({ id: 'b-1', completed: true }),
      makeSet({ id: 'b-2', completed: true }),
      makeSet({ id: 'b-3', completed: false }),
    ]);
    expect(findNextSupersetPartnerId([exA, exBRound2First], 'ex-b')).toBe('ex-a');

    // Tri-set [T1, T2, T3]: T1 -> T2 -> T3 -> null
    const t1 = makeSupersetEx('t1', 'B', [
      makeSet({ id: 't1-1', completed: true }),
      makeSet({ id: 't1-2', completed: false }),
    ]);
    const t2 = makeSupersetEx('t2', 'B', [
      makeSet({ id: 't2-1', completed: false }),
      makeSet({ id: 't2-2', completed: false }),
    ]);
    const t3 = makeSupersetEx('t3', 'B', [
      makeSet({ id: 't3-1', completed: false }),
      makeSet({ id: 't3-2', completed: false }),
    ]);
    expect(findNextSupersetPartnerId([t1, t2, t3], 't1')).toBe('t2');

    const t2Done1 = makeSupersetEx('t2', 'B', [
      makeSet({ id: 't2-1', completed: true }),
      makeSet({ id: 't2-2', completed: false }),
    ]);
    expect(findNextSupersetPartnerId([t1, t2Done1, t3], 't2')).toBe('t3');

    // Uneven set counts: completed partner is skipped rather than scrolled back to
    const unevenShortDone = makeSupersetEx('u-done', 'C', [
      makeSet({ id: 'u-1', completed: true }),
    ]);
    const unevenLong = makeSupersetEx('u-long', 'C', [
      makeSet({ id: 'ul-1', completed: true }),
      makeSet({ id: 'ul-2', completed: true }),
      makeSet({ id: 'ul-3', completed: false }),
    ]);
    expect(findNextSupersetPartnerId([unevenShortDone, unevenLong], 'u-long')).toBeNull();
  });

  it('tracks 3-second get-ready countdown, holding count-up, and target completion', () => {
    const startAt = 10_000 + HOLD_COUNTDOWN_SEC * 1000;
    const targetSec = 45;

    // 3s -> 2s -> 1s countdown phase
    expect(computeHoldTimerSnapshot(startAt, targetSec, 10_000)).toEqual({
      phase: 'countdown',
      countdownRemainingSec: 3,
      elapsedSec: 0,
    });
    expect(computeHoldTimerSnapshot(startAt, targetSec, 10_900)).toEqual({
      phase: 'countdown',
      countdownRemainingSec: 3,
      elapsedSec: 0,
    });
    expect(computeHoldTimerSnapshot(startAt, targetSec, 11_000)).toEqual({
      phase: 'countdown',
      countdownRemainingSec: 2,
      elapsedSec: 0,
    });
    expect(computeHoldTimerSnapshot(startAt, targetSec, 12_200)).toEqual({
      phase: 'countdown',
      countdownRemainingSec: 1,
      elapsedSec: 0,
    });

    // Holding phase begins right at startedAtMs
    expect(computeHoldTimerSnapshot(startAt, targetSec, startAt)).toEqual({
      phase: 'holding',
      countdownRemainingSec: 0,
      elapsedSec: 0,
    });
    expect(computeHoldTimerSnapshot(startAt, targetSec, startAt + 12_400)).toEqual({
      phase: 'holding',
      countdownRemainingSec: 0,
      elapsedSec: 12,
    });

    // Target reached once elapsed >= targetSec
    expect(computeHoldTimerSnapshot(startAt, targetSec, startAt + 45_000)).toEqual({
      phase: 'target_reached',
      countdownRemainingSec: 0,
      elapsedSec: 45,
    });
  });
});
