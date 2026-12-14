import { describe, expect, it } from 'vitest';
import type { PlannedWorkout } from '../../types/running';
import type { Workout } from '../../types/workout';
import {
  buildNativeHealthStrengthPayload,
  compilePlannedRunToAppleWorkoutKit,
} from '../appleWorkoutKit';
import { buildPaceProfileFromThreshold } from '../runningZones';

describe('Apple WorkoutKit & HealthKit / Health Connect payload compiler', () => {
  const paceProfile = buildPaceProfileFromThreshold(240); // 4:00/km

  it('compiles warmup, repeat intervals with speed bounds, HR zone targets, and cooldown', () => {
    const run: PlannedWorkout = {
      id: 'run-1',
      scheduledDate: '2026-12-16',
      sport: 'run',
      title: '5 x 800m Threshold Intervals',
      notes: 'Track workout',
      status: 'planned',
      steps: [
        {
          kind: 'step',
          id: 'w1',
          intensity: 'warmup',
          durationType: 'time',
          durationValue: 600,
          target: { type: 'hr_zone', hrZone: 2 },
          label: 'Easy Warmup',
        },
        {
          kind: 'repeat',
          id: 'r1',
          repeatCount: 5,
          steps: [
            {
              kind: 'step',
              id: 'i1',
              intensity: 'active',
              durationType: 'distance',
              durationValue: 800,
              durationUnit: 'm',
              target: { type: 'pace_range', fastSecPerKm: 230, slowSecPerKm: 245 },
              label: '800m On',
            },
            {
              kind: 'step',
              id: 'i2',
              intensity: 'recovery',
              durationType: 'time',
              durationValue: 90,
              target: { type: 'open' },
              label: 'Jog',
            },
          ],
        },
        {
          kind: 'step',
          id: 'c1',
          intensity: 'cooldown',
          durationType: 'distance',
          durationValue: 1,
          durationUnit: 'mi',
          target: { type: 'open' },
        },
      ],
      updatedAt: '2026-12-14T12:00:00.000Z',
    };

    const compiled = compilePlannedRunToAppleWorkoutKit(run, paceProfile);

    expect(compiled.activityType).toBe('running');
    expect(compiled.displayName).toBe('5 x 800m Threshold Intervals');
    expect(compiled.warmup).toMatchObject({
      role: 'work',
      goalType: 'time',
      goalValue: 600,
      goalUnit: 'seconds',
      alertType: 'heart_rate_zone',
      alertLow: 2,
      alertHigh: 2,
    });
    expect(compiled.blocks).toHaveLength(1);
    expect(compiled.blocks[0].iterations).toBe(5);
    expect(compiled.blocks[0].steps[0]).toMatchObject({
      role: 'work',
      goalType: 'distance',
      goalValue: 800,
      goalUnit: 'meters',
      alertType: 'speed_range',
    });
    expect(compiled.blocks[0].steps[0].alertLow).toBeLessThan(
      compiled.blocks[0].steps[0].alertHigh!
    );
    expect(compiled.blocks[0].steps[1]).toMatchObject({
      role: 'recovery',
      goalType: 'time',
      goalValue: 90,
      goalUnit: 'seconds',
    });
    expect(compiled.cooldown).toMatchObject({
      role: 'work',
      goalType: 'distance',
      goalValue: 1609,
      goalUnit: 'meters',
    });
  });

  it('builds normalized Apple HealthKit & Android Health Connect payloads for strength, mobility, and PT', () => {
    const base: Workout = {
      id: 'w-strength',
      splitId: 'ppl',
      dayKey: 'push',
      title: 'Push',
      gymProfile: 'school',
      startedAt: '2026-12-14T13:00:00.000Z',
      completedAt: '2026-12-14T13:45:00.000Z',
      durationSec: 2700,
      totalVolume: 9200,
      notes: 'Felt crisp',
      cooldownCompleted: true,
      exercises: [],
      updatedAt: '2026-12-14T13:45:00.000Z',
    };

    const strength = buildNativeHealthStrengthPayload(base);
    expect(strength.appleActivityType).toBe('traditionalStrengthTraining');
    expect(strength.androidExerciseType).toBe('EXERCISE_TYPE_WEIGHTLIFTING');
    expect(strength.estimatedActiveKcal).toBe(270);

    const mobility = buildNativeHealthStrengthPayload({ ...base, dayKey: 'mobility', durationSec: 1200 });
    expect(mobility.appleActivityType).toBe('flexibility');
    expect(mobility.androidExerciseType).toBe('EXERCISE_TYPE_STRETCHING');

    const pt = buildNativeHealthStrengthPayload({ ...base, dayKey: 'physical_therapy', durationSec: 900 });
    expect(pt.appleActivityType).toBe('functionalStrengthTraining');
    expect(pt.androidExerciseType).toBe('EXERCISE_TYPE_CALISTHENICS');
  });
});
