import { Decoder, Stream } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { encodePlannedRunToFitBytes } from '../runFit';
import { buildPaceProfileFromThreshold, RUN_WORKOUT_TEMPLATES } from '../runningZones';
import type { PlannedWorkout } from '../../types/running';

describe('runFit binary FIT workout encoder', () => {
  it('encodes warmup, repeat block, HR/speed targets & cooldown with zero decoder errors', () => {
    const profile = buildPaceProfileFromThreshold(265);
    const trackTemplate = RUN_WORKOUT_TEMPLATES.find((t) => t.id === 'track_800s')!;
    const planned: PlannedWorkout = {
      id: 'plan-1',
      scheduledDate: '2026-12-05',
      sport: 'run',
      title: trackTemplate.title,
      notes: 'Evening track',
      status: 'planned',
      runCategory: 'workout',
      priority: 'key',
      steps: [
        ...trackTemplate.buildSteps('mi'),
        {
          kind: 'step',
          id: 'hr-cd',
          label: 'HR Cool',
          intensity: 'cooldown',
          durationType: 'time',
          durationValue: 300,
          target: { type: 'hr_zone', hrZone: 2 },
        },
      ],
      updatedAt: new Date().toISOString(),
    };

    const bytes = encodePlannedRunToFitBytes(planned, profile);
    expect(bytes).not.toBeNull();

    const decoder = new Decoder(Stream.fromByteArray(bytes!));
    expect(decoder.checkIntegrity()).toBe(true);
    const { messages, errors } = decoder.read();
    expect(errors).toEqual([]);

    expect(messages.fileIdMesgs?.[0]?.type).toBe('workout');
    expect(messages.workoutMesgs?.[0]?.sport).toBe('running');
    expect(messages.workoutMesgs?.[0]?.wktName).toBe('Track Intervals (6 × 800m)');

    const steps = messages.workoutStepMesgs ?? [];
    // Warmup + (800m + 400m + repeatUntilStepsCmplt) + Cooldown + HR Cool = 6 steps
    expect(steps.length).toBe(6);
    expect(steps[1].durationType).toBe('distance');
    expect(steps[1].durationDistance).toBe(800);
    expect(steps[1].targetType).toBe('speed');
    expect(steps[1].customTargetSpeedLow).toBeGreaterThan(2);
    expect(steps[1].customTargetSpeedHigh).toBeGreaterThan(steps[1].customTargetSpeedLow!);

    expect(steps[3].durationType).toBe('repeatUntilStepsCmplt');
    expect(steps[3].durationStep).toBe(1);
    expect(steps[3].repeatSteps).toBe(6);

    expect(steps[5].targetType).toBe('heartRate');
    expect(steps[5].targetHrZone).toBe(2);
  });

  it('returns null when workout has no steps', () => {
    const emptyPlan: PlannedWorkout = {
      id: 'plan-empty',
      scheduledDate: '2026-12-05',
      sport: 'run',
      title: 'Empty',
      notes: '',
      status: 'planned',
      steps: [],
      updatedAt: new Date().toISOString(),
    };
    expect(encodePlannedRunToFitBytes(emptyPlan)).toBeNull();
  });
});
