import { describe, expect, it } from 'vitest';
import type { PlannedWorkout } from '../../types/running';
import { buildPaceProfileFromThreshold } from '../runningZones';
import { compilePlannedRunToWahooPlanJson } from '../wahooPlans';

describe('Wahoo Plans API compiler', () => {
  const paceProfile = buildPaceProfileFromThreshold(240);

  it('compiles warmup, repeat intervals with speed/HR targets, and cooldown into Wahoo intervals', () => {
    const run: PlannedWorkout = {
      id: 'wahoo-run-1',
      scheduledDate: '2026-12-18',
      sport: 'run',
      title: '4 x 1000m Cruise',
      notes: 'Steady threshold repeats',
      status: 'planned',
      estimatedDurationSec: 3000,
      estimatedDistanceMeters: 8000,
      steps: [
        {
          kind: 'step',
          id: 'wu',
          intensity: 'warmup',
          durationType: 'time',
          durationValue: 600,
          target: { type: 'hr_zone', hrZone: 2 },
          label: 'Warmup',
        },
        {
          kind: 'repeat',
          id: 'rep',
          repeatCount: 4,
          steps: [
            {
              kind: 'step',
              id: 'w1',
              intensity: 'active',
              durationType: 'distance',
              durationValue: 1000,
              durationUnit: 'm',
              target: { type: 'pace_range', fastSecPerKm: 235, slowSecPerKm: 245 },
              label: '1K Work',
            },
            {
              kind: 'step',
              id: 'r1',
              intensity: 'recovery',
              durationType: 'time',
              durationValue: 90,
              target: { type: 'rpe', rpeMin: 3, rpeMax: 4 },
              label: 'Recovery',
            },
          ],
        },
        {
          kind: 'step',
          id: 'cd',
          intensity: 'cooldown',
          durationType: 'open',
          target: { type: 'hr_range', hrLowBpm: 120, hrHighBpm: 140 },
          label: 'Cooldown',
        },
      ],
      updatedAt: '2026-12-14T12:00:00.000Z',
    };

    const payload = compilePlannedRunToWahooPlanJson(run, paceProfile);

    expect(payload.name).toBe('4 x 1000m Cruise');
    expect(payload.workout_type_family).toBe('running');
    expect(payload.scheduled_date).toBe('2026-12-18');
    expect(payload.estimated_duration_sec).toBe(3000);
    expect(payload.estimated_distance_meters).toBe(8000);
    expect(payload.intervals).toHaveLength(3);

    expect(payload.intervals[0]).toMatchObject({
      name: 'Warmup',
      exit_trigger_type: 'time',
      exit_trigger_value: 600,
      intensity_type: 'warmup',
      target_type: 'heart_rate_zone',
      target_low: 2,
      target_high: 2,
    });

    const repeat = payload.intervals[1];
    expect(repeat.repeat_count).toBe(4);
    expect(repeat.children).toHaveLength(2);
    expect(repeat.children![0]).toMatchObject({
      exit_trigger_type: 'distance',
      exit_trigger_value: 1000,
      intensity_type: 'work',
      target_type: 'speed',
    });
    expect(repeat.children![0].target_low).toBeLessThan(repeat.children![0].target_high!);
    expect(repeat.children![1]).toMatchObject({
      intensity_type: 'recovery',
      target_type: 'rpe',
      target_low: 3,
      target_high: 4,
    });

    expect(payload.intervals[2]).toMatchObject({
      exit_trigger_type: 'lap',
      intensity_type: 'cooldown',
      target_type: 'heart_rate',
      target_low: 120,
      target_high: 140,
    });
  });
});
