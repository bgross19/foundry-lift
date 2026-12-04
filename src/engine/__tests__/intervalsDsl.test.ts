import { describe, expect, it } from 'vitest';
import { compilePlannedRunToIntervalsDsl } from '../intervalsDsl';
import {
  buildPaceProfileFromThreshold,
  createStridesRepeatBlock,
  RUN_WORKOUT_TEMPLATES,
} from '../runningZones';
import type { PlannedWorkout } from '../../types/running';

describe('intervalsDsl workout compiler', () => {
  it('compiles warmup, repeat block with mtr units, resolved paces, HR zone & cooldown', () => {
    const profile = buildPaceProfileFromThreshold(265); // ~7:06/mi threshold
    const trackTpl = RUN_WORKOUT_TEMPLATES.find((t) => t.id === 'track_800s')!;
    const workout: PlannedWorkout = {
      id: 'w-1',
      scheduledDate: '2026-12-06',
      sport: 'run',
      title: 'Track 6x800m',
      notes: 'Focus on relaxed shoulders',
      status: 'planned',
      steps: [
        ...trackTpl.buildSteps('mi'),
        {
          kind: 'step',
          id: 'hr-step',
          label: 'HR Cool',
          intensity: 'cooldown',
          durationType: 'time',
          durationValue: 300,
          target: { type: 'hr_zone', hrZone: 2 },
        },
        {
          kind: 'step',
          id: 'rpe-step',
          label: 'Strides',
          intensity: 'active',
          durationType: 'time',
          durationValue: 90,
          target: { type: 'rpe', rpeMin: 8, rpeMax: 9 },
        },
      ],
      updatedAt: '2026-12-03T12:00:00Z',
    };

    const text = compilePlannedRunToIntervalsDsl(workout, 'mi', profile);

    expect(text).toContain('Warmup\n- Warmup 1.5mi');
    expect(text).toContain('/mi Pace');
    expect(text).toContain('Main Set 6x\n- 800m Fast 800mtr');
    expect(text).toContain('- 400m Jog 400mtr recovery');
    expect(text).toContain('Cooldown\n- HR Cool 5m Z2 HR');
    expect(text).toContain('- Strides 1m30s RPE 8-9');
    expect(text).toContain('Focus on relaxed shoulders');
  });

  it('uses fallback zone pace labels and km units when paceProfile is omitted', () => {
    const tempo = RUN_WORKOUT_TEMPLATES.find((t) => t.id === 'tempo')!;
    const workout: PlannedWorkout = {
      id: 'w-2',
      scheduledDate: '2026-12-07',
      sport: 'run',
      title: 'Tempo',
      notes: '',
      status: 'planned',
      steps: tempo.buildSteps('km'),
      updatedAt: '2026-12-03T12:00:00Z',
    };

    const text = compilePlannedRunToIntervalsDsl(workout, 'km', null);
    expect(text).toContain('2.5km Z2 Pace');
    expect(text).toContain('20m Z4 Pace');
    expect(text).toContain('1.5km Z2 Pace');
  });

  it('exports Strides repeat blocks with Strides Nx header, 25s rep, and 1m recovery', () => {
    const workout: PlannedWorkout = {
      id: 'w-strides',
      scheduledDate: '2026-12-08',
      sport: 'run',
      title: 'Easy + Strides',
      notes: '',
      status: 'planned',
      steps: [createStridesRepeatBlock(4)],
      updatedAt: '2026-12-03T12:00:00Z',
    };

    const text = compilePlannedRunToIntervalsDsl(workout, 'mi', null);
    expect(text).toContain('Strides 4x');
    expect(text).toContain('- Stride 25s');
    expect(text).toContain('- Recovery 1m recovery');
  });
});
