import { describe, expect, it } from 'vitest';
import {
  compilePlannedRunToGarminTrainingJson,
  compileStrengthWorkoutToGarminTrainingJson,
  resolveGarminStrengthExerciseStrings,
} from '../garminTraining';
import { buildPaceProfileFromThreshold, RUN_WORKOUT_TEMPLATES } from '../runningZones';
import { FOUNDRY_TO_FIT_EXERCISE } from '../stravaFitMapping';
import type { PlannedWorkout } from '../../types/running';
import type { Workout } from '../../types/workout';

describe('garminTraining API payload compiler', () => {
  it('builds official Partner Training API v2 RUNNING payload with WorkoutStep, WorkoutRepeatStep, PACE bounds & workoutSourceId', () => {
    const profile = buildPaceProfileFromThreshold(270);
    const cruise = RUN_WORKOUT_TEMPLATES.find((t) => t.id === 'cruise_1k')!;
    const workout: PlannedWorkout = {
      id: 'g-1',
      scheduledDate: '2026-12-08',
      sport: 'run',
      title: cruise.title,
      notes: 'Smooth threshold efforts',
      status: 'planned',
      steps: [
        ...cruise.buildSteps('mi'),
        {
          kind: 'step',
          id: 'hr-bpm',
          label: 'HR Cap',
          intensity: 'cooldown',
          durationType: 'open',
          target: { type: 'hr_range', hrLowBpm: 130, hrHighBpm: 145 },
        },
        {
          kind: 'step',
          id: 'hr-zone',
          label: 'Easy HR Zone',
          intensity: 'recovery',
          durationType: 'time',
          durationValue: 120,
          target: { type: 'hr_zone', hrZone: 2 },
        },
      ],
      updatedAt: '2026-12-03T12:00:00Z',
    };

    const payload = compilePlannedRunToGarminTrainingJson(workout, profile);
    expect(payload.sport).toBe('RUNNING');
    expect(payload.workoutProvider).toBe('Foundry');
    expect(payload.workoutSourceId).toBe('Foundry');
    expect(payload.workoutName).toBe('Foundry: Cruise Intervals (4 × 1K)');

    const steps = payload.segments[0].steps;
    expect(steps).toHaveLength(5);
    expect(steps[0]).toMatchObject({
      type: 'WorkoutStep',
      intensity: 'WARMUP',
      durationType: 'DISTANCE',
      targetType: 'PACE',
    });
    if (steps[0].type === 'WorkoutStep') {
      expect(steps[0].targetValueLow).toBeGreaterThan(2.5);
      expect(steps[0].targetValueHigh).toBeGreaterThan(steps[0].targetValueLow!);
    }

    const repeat = steps[1];
    expect(repeat.type).toBe('WorkoutRepeatStep');
    if (repeat.type === 'WorkoutRepeatStep') {
      expect(repeat.repeatType).toBe('REPEAT_UNTIL_STEPS_CMPLT');
      expect(repeat.repeatValue).toBe(4);
      expect(repeat.steps[0].durationType).toBe('DISTANCE');
      expect(repeat.steps[0].durationValue).toBe(1000);
      expect(repeat.steps[1].durationType).toBe('TIME');
      expect(repeat.steps[1].durationValue).toBe(90);
      expect(repeat.steps[1].targetType).toBe('OPEN');
    }

    const hrStep = steps[3];
    if (hrStep.type === 'WorkoutStep') {
      expect(hrStep.durationType).toBe('OPEN');
      expect(hrStep.targetType).toBe('HEART_RATE');
      expect(hrStep.targetValueLow).toBe(130);
      expect(hrStep.targetValueHigh).toBe(145);
    }

    const hrZoneStep = steps[4];
    if (hrZoneStep.type === 'WorkoutStep') {
      expect(hrZoneStep.durationType).toBe('TIME');
      expect(hrZoneStep.durationValue).toBe(120);
      expect(hrZoneStep.targetType).toBe('HEART_RATE');
      expect(hrZoneStep.targetValue).toBe(2);
    }
  });

  it('synthesizes a fallback WorkoutStep when an unstructured planned workout has no steps', () => {
    const workout: PlannedWorkout = {
      id: 'g-empty',
      scheduledDate: '2026-12-28',
      sport: 'run',
      title: 'Easy Shakeout',
      notes: '',
      status: 'planned',
      estimatedDurationSec: 1800,
      steps: [],
      updatedAt: '2026-12-28T14:00:00Z',
    };

    const payload = compilePlannedRunToGarminTrainingJson(workout);
    expect(payload.segments[0].steps).toEqual([
      {
        type: 'WorkoutStep',
        stepOrder: 1,
        intensity: 'ACTIVE',
        description: 'Easy Shakeout',
        durationType: 'TIME',
        durationValue: 1800,
        targetType: 'OPEN',
      },
    ]);
  });

  it('compiles STRENGTH_TRAINING workouts with exercise enums, repeat grouping, kg weights, POUND unit & timed planks', () => {
    const lift: Workout = {
      id: 'w-strength-1',
      splitId: 'ppl',
      dayKey: 'push',
      title: 'Upper Push',
      gymProfile: 'commercial',
      startedAt: '2026-12-28T12:00:00Z',
      completedAt: null,
      durationSec: 0,
      totalVolume: 0,
      notes: 'Pause bottom rep on bench',
      cooldownCompleted: false,
      exercises: [
        {
          id: 'ex-1',
          exerciseId: 'bb_bench_press',
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 5,
          targetRepMax: 5,
          restSec: 150,
          effortRating: null,
          updatedAt: '2026-12-28T12:00:00Z',
          sets: [
            { id: 's0', setIndex: 0, isWarmup: true, weight: 135, reps: 5, completed: false, isPr: false, completedAt: null, updatedAt: '' },
            { id: 's1', setIndex: 1, isWarmup: false, weight: 185, reps: 5, completed: false, isPr: false, completedAt: null, updatedAt: '' },
            { id: 's2', setIndex: 2, isWarmup: false, weight: 185, reps: 5, completed: false, isPr: false, completedAt: null, updatedAt: '' },
            { id: 's3', setIndex: 3, isWarmup: false, weight: 185, reps: 5, completed: false, isPr: false, completedAt: null, updatedAt: '' },
          ],
        },
        {
          id: 'ex-2',
          exerciseId: 'weighted_plank',
          orderIndex: 1,
          supersetGroup: null,
          targetRepMin: 45,
          targetRepMax: 45,
          restSec: 60,
          effortRating: null,
          updatedAt: '2026-12-28T12:00:00Z',
          sets: [
            { id: 'p1', setIndex: 0, isWarmup: false, weight: 25, reps: 45, completed: false, isPr: false, completedAt: null, updatedAt: '' },
          ],
        },
      ],
      updatedAt: '2026-12-28T12:00:00Z',
    };

    const payload = compileStrengthWorkoutToGarminTrainingJson(lift, { units: 'lbs' });
    expect(payload.sport).toBe('STRENGTH_TRAINING');
    expect(payload.workoutProvider).toBe('Foundry');
    expect(payload.workoutSourceId).toBe('Foundry');
    expect(payload.workoutName).toBe('Foundry: Upper Push');

    const steps = payload.segments[0].steps;
    // warmup + warmup rest + 3xrepeat + plank + plank rest = 5 top-level steps
    expect(steps).toHaveLength(5);

    const warmup = steps[0];
    expect(warmup.type).toBe('WorkoutStep');
    if (warmup.type === 'WorkoutStep') {
      expect(warmup.intensity).toBe('WARMUP');
      expect(warmup.durationType).toBe('REPS');
      expect(warmup.durationValue).toBe(5);
      expect(warmup.exerciseCategory).toBe('BENCH_PRESS');
      expect(warmup.exerciseName).toBe('BARBELL_BENCH_PRESS');
      expect(warmup.weightDisplayUnit).toBe('POUND');
      expect(warmup.weightValue).toBeCloseTo(61.23, 1);
    }

    const repeat = steps[2];
    expect(repeat.type).toBe('WorkoutRepeatStep');
    if (repeat.type === 'WorkoutRepeatStep') {
      expect(repeat.repeatType).toBe('REPEAT_UNTIL_STEPS_CMPLT');
      expect(repeat.repeatValue).toBe(3);
      expect(repeat.steps[0].exerciseCategory).toBe('BENCH_PRESS');
      expect(repeat.steps[0].exerciseName).toBe('BARBELL_BENCH_PRESS');
      expect(repeat.steps[0].weightValue).toBeCloseTo(83.91, 1);
      expect(repeat.steps[0].weightDisplayUnit).toBe('POUND');
      expect(repeat.steps[1].intensity).toBe('REST');
      expect(repeat.steps[1].durationType).toBe('TIME');
      expect(repeat.steps[1].durationValue).toBe(150);
    }

    const plank = steps[3];
    if (plank.type === 'WorkoutStep') {
      expect(plank.durationType).toBe('TIME');
      expect(plank.durationValue).toBe(45);
      expect(plank.exerciseCategory).toBe('PLANK');
    }
  });

  it('resolves valid uppercase Garmin exerciseCategory strings for all 123 mapped Foundry exercises', () => {
    const ids = Object.keys(FOUNDRY_TO_FIT_EXERCISE);
    expect(ids.length).toBeGreaterThanOrEqual(120);
    for (const id of ids) {
      const resolved = resolveGarminStrengthExerciseStrings(undefined, id);
      expect(resolved.exerciseCategory).toMatch(/^[A-Z0-9_]+$/);
      if (resolved.exerciseName) {
        expect(resolved.exerciseName).toMatch(/^[A-Z0-9_]+$/);
      }
    }
  });

  it('does not double-prefix Foundry titles and compiles contiguous supersets into WorkoutRepeatStep rounds', () => {
    const lift: Workout = {
      id: 'w-ss-1',
      splitId: 'ppl',
      dayKey: 'push',
      title: 'Foundry: Push',
      gymProfile: 'school',
      startedAt: '2026-12-29T12:00:00Z',
      completedAt: null,
      durationSec: 0,
      totalVolume: 0,
      notes: '',
      cooldownCompleted: false,
      exercises: [
        {
          id: 'ss-1',
          exerciseId: 'ez_skullcrusher',
          orderIndex: 0,
          supersetGroup: 'A',
          targetRepMin: 8,
          targetRepMax: 12,
          restSec: 75,
          effortRating: null,
          updatedAt: '2026-12-29T12:00:00Z',
          sets: [
            { id: 'a1', setIndex: 0, isWarmup: false, weight: 20, reps: 12, completed: false, isPr: false, completedAt: null, updatedAt: '' },
            { id: 'a2', setIndex: 1, isWarmup: false, weight: 20, reps: 12, completed: false, isPr: false, completedAt: null, updatedAt: '' },
          ],
        },
        {
          id: 'ss-2',
          exerciseId: 'db_lateral_raise',
          orderIndex: 1,
          supersetGroup: 'A',
          targetRepMin: 8,
          targetRepMax: 12,
          restSec: 90,
          effortRating: null,
          updatedAt: '2026-12-29T12:00:00Z',
          sets: [
            { id: 'b1', setIndex: 0, isWarmup: false, weight: 15, reps: 12, completed: false, isPr: false, completedAt: null, updatedAt: '' },
            { id: 'b2', setIndex: 1, isWarmup: false, weight: 15, reps: 12, completed: false, isPr: false, completedAt: null, updatedAt: '' },
          ],
        },
        {
          id: 'ss-3',
          exerciseId: 'db_incline_fly',
          orderIndex: 2,
          supersetGroup: 'B',
          targetRepMin: 8,
          targetRepMax: 12,
          restSec: 60,
          effortRating: null,
          updatedAt: '2026-12-29T12:00:00Z',
          sets: [
            { id: 'c1', setIndex: 0, isWarmup: false, weight: 20, reps: 10, completed: false, isPr: false, completedAt: null, updatedAt: '' },
            { id: 'c2', setIndex: 1, isWarmup: false, weight: 25, reps: 8, completed: false, isPr: false, completedAt: null, updatedAt: '' },
          ],
        },
        {
          id: 'ss-4',
          exerciseId: 'db_overhead_tricep_ext',
          orderIndex: 3,
          supersetGroup: 'B',
          targetRepMin: 8,
          targetRepMax: 12,
          restSec: 75,
          effortRating: null,
          updatedAt: '2026-12-29T12:00:00Z',
          sets: [
            { id: 'd1', setIndex: 0, isWarmup: false, weight: 30, reps: 12, completed: false, isPr: false, completedAt: null, updatedAt: '' },
          ],
        },
      ],
      updatedAt: '2026-12-29T12:00:00Z',
    };

    const payload = compileStrengthWorkoutToGarminTrainingJson(lift, { units: 'lbs' });
    expect(payload.workoutName).toBe('Foundry: Push');
    const steps = payload.segments[0].steps;
    // Uniform Superset A -> 1 WorkoutRepeatStep (2 rounds)
    const repeatA = steps[0];
    expect(repeatA.type).toBe('WorkoutRepeatStep');
    if (repeatA.type === 'WorkoutRepeatStep') {
      expect(repeatA.repeatValue).toBe(2);
      expect(repeatA.steps).toHaveLength(4);
      expect(repeatA.steps[0].description).toContain('[SS A1]');
      expect(repeatA.steps[1].intensity).toBe('REST');
      expect(repeatA.steps[1].durationValue).toBe(15);
      expect(repeatA.steps[2].description).toContain('[SS A2]');
      expect(repeatA.steps[3].intensity).toBe('REST');
      expect(repeatA.steps[3].durationValue).toBe(90);
    }
    // Uneven Superset B -> unrolled into round 1 (B1, 15s switch, B2, 75s rest) + round 2 (B1, 75s rest)
    const restSteps = steps.slice(1);
    expect(restSteps.map((s) => s.type)).toEqual([
      'WorkoutStep',
      'WorkoutStep',
      'WorkoutStep',
      'WorkoutStep',
      'WorkoutStep',
      'WorkoutStep',
    ]);
    if (restSteps[0].type === 'WorkoutStep' && restSteps[2].type === 'WorkoutStep' && restSteps[4].type === 'WorkoutStep') {
      expect(restSteps[0].description).toContain('[SS B1]');
      expect(restSteps[2].description).toContain('[SS B2]');
      expect(restSteps[4].description).toContain('[SS B1]');
    }
  });
});
