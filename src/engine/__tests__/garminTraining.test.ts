import { describe, expect, it } from 'vitest';
import { compilePlannedRunToGarminTrainingJson } from '../garminTraining';
import { buildPaceProfileFromThreshold, RUN_WORKOUT_TEMPLATES } from '../runningZones';
import type { PlannedWorkout } from '../../types/running';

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
    expect(payload.workoutName).toBe('Cruise Intervals (4 × 1K)');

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
});
