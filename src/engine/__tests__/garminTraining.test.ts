import { describe, expect, it } from 'vitest';
import { compilePlannedRunToGarminTrainingJson } from '../garminTraining';
import { buildPaceProfileFromThreshold, RUN_WORKOUT_TEMPLATES } from '../runningZones';
import type { PlannedWorkout } from '../../types/running';

describe('garminTraining API payload compiler', () => {
  it('builds RUNNING payload with RepeatGroupDTO, DISTANCE/TIME & PACE speed m/s targets', () => {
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
      ],
      updatedAt: '2026-12-03T12:00:00Z',
    };

    const payload = compilePlannedRunToGarminTrainingJson(workout, profile);
    expect(payload.sport).toBe('RUNNING');
    expect(payload.workoutName).toBe('Cruise Intervals (4 × 1K)');

    const steps = payload.segments[0].steps;
    expect(steps).toHaveLength(4);
    expect(steps[0]).toMatchObject({
      type: 'ExecutableStepDTO',
      intensity: 'WARMUP',
      endCondition: 'DISTANCE',
      targetType: 'PACE',
    });
    if (steps[0].type === 'ExecutableStepDTO') {
      expect(steps[0].targetValueOne).toBeGreaterThan(2.5);
      expect(steps[0].targetValueTwo).toBeGreaterThan(steps[0].targetValueOne!);
    }

    const repeat = steps[1];
    expect(repeat.type).toBe('RepeatGroupDTO');
    if (repeat.type === 'RepeatGroupDTO') {
      expect(repeat.numberOfIterations).toBe(4);
      expect(repeat.steps[0].endCondition).toBe('DISTANCE');
      expect(repeat.steps[0].endConditionValue).toBe(1000);
      expect(repeat.steps[1].endCondition).toBe('TIME');
      expect(repeat.steps[1].endConditionValue).toBe(90);
    }

    const hrStep = steps[3];
    if (hrStep.type === 'ExecutableStepDTO') {
      expect(hrStep.endCondition).toBe('LAP_BUTTON');
      expect(hrStep.targetType).toBe('HEART_RATE');
      expect(hrStep.targetValueOne).toBe(130);
      expect(hrStep.targetValueTwo).toBe(145);
    }
  });
});
