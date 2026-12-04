import { describe, expect, it } from 'vitest';
import {
  findNextIncompleteExerciseId,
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
});
