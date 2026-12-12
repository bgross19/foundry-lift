import { describe, expect, it } from 'vitest';
import { computeCumulativeVolume, getVolumeEquivalency } from '../volumeEquivalency';
import type { Workout } from '../../types/workout';

function makeWorkout(id: string, totalVolume: number, completedAt: string | null): Workout {
  return {
    id,
    splitId: 'ppl',
    dayKey: 'push',
    title: 'Push',
    gymProfile: 'commercial',
    startedAt: '2026-12-01T10:00:00Z',
    completedAt,
    durationSec: 2400,
    totalVolume,
    notes: '',
    cooldownCompleted: false,
    exercises: [],
    updatedAt: '2026-12-01T10:40:00Z',
  };
}

describe('volumeEquivalency', () => {
  it('sums completed workout volumes and excludes active drafts', () => {
    const total = computeCumulativeVolume([
      makeWorkout('w1', 12000, '2026-12-01T10:40:00Z'),
      makeWorkout('w2', 54000, '2026-12-05T10:40:00Z'),
      makeWorkout('draft', 9000, null),
    ]);
    expect(total).toBe(66000);
  });

  it('produces fun comparisons across small, Volkswagen, kg, and cycled tiers', () => {
    const empty = getVolumeEquivalency(0, 'lbs');
    expect(empty.count).toBe(0);
    expect(empty.headline).toContain('Volkswagens');

    const small = getVolumeEquivalency(160, 'lbs');
    expect(small.tierId).toBe('bowling_ball');
    expect(small.headline).toBe("So far, you've lifted about 10 bowling balls — solid start!");

    const vw = getVolumeEquivalency(66000, 'lbs');
    expect(vw.tierId).toBe('volkswagen');
    expect(vw.count).toBe(22);
    expect(vw.headline).toBe("So far, you've lifted about 22 Volkswagens — crushing it!");

    const alt = getVolumeEquivalency(66000, 'lbs', 1);
    expect(alt.tierId).not.toBe('volkswagen');
    expect(alt.headline).not.toContain('crushing it!');

    const metric = getVolumeEquivalency(30000, 'kg'); // ~66,139 lbs -> ~22 Volkswagens
    expect(metric.tierId).toBe('volkswagen');
    expect(metric.count).toBe(22);
  });
});
