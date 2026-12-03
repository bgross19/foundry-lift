import { describe, expect, it } from 'vitest';
import {
  addDaysToDateString,
  computeHybridLookahead,
  diffDaysDateString,
  getWeekStartDateString,
} from '../hybridPlan';
import type { PlannedWorkout } from '../../types/running';

function makeRun(
  overrides: Partial<PlannedWorkout> & { scheduledDate: string }
): PlannedWorkout {
  return {
    id: `run-${overrides.scheduledDate}`,
    sport: 'run',
    title: 'Test Run',
    notes: '',
    status: 'planned',
    runCategory: 'easy',
    priority: 'easy',
    updatedAt: '2026-12-03T12:00:00Z',
    ...overrides,
  };
}

describe('hybridPlan calendar & lookahead adaptation', () => {
  it('computes Monday week starts and calendar day differences safely', () => {
    // 2026-12-03 is a Thursday -> Monday is 2026-11-30
    expect(getWeekStartDateString('2026-12-03')).toBe('2026-11-30');
    expect(addDaysToDateString('2026-11-30', 6)).toBe('2026-12-06');
    expect(diffDaysDateString('2026-12-03', '2026-12-06')).toBe(3);
  });

  it('auto-recommends Taper Deload when a Race is within 7 days', () => {
    const advice = computeHybridLookahead(
      [
        makeRun({
          id: 'lr',
          scheduledDate: '2026-12-04',
          title: 'Shakeout Long',
          runCategory: 'long_run',
          priority: 'long_run',
        }),
        makeRun({
          id: 'race-1',
          scheduledDate: '2026-12-09',
          title: 'Half Marathon A-Race',
          runCategory: 'race',
          priority: 'race',
        }),
      ],
      '2026-12-03'
    );

    expect(advice.mode).toBe('auto_deload');
    expect(advice.recommendedModifier).toBe('deload');
    expect(advice.daysUntil).toBe(6);
    expect(advice.event?.id).toBe('race-1');
  });

  it('suggests Pre-Long-Run when a Long Run or Key workout is within 48h and ignores completed runs', () => {
    const doneLongRun = makeRun({
      id: 'done-lr',
      scheduledDate: '2026-12-04',
      title: 'Completed Long Run',
      priority: 'long_run',
      status: 'completed',
    });
    expect(computeHybridLookahead([doneLongRun], '2026-12-03').mode).toBe('none');

    const upcomingKey = makeRun({
      id: 'track',
      scheduledDate: '2026-12-05',
      title: '6 × 800m Intervals',
      runCategory: 'workout',
      priority: 'key',
    });
    const advice = computeHybridLookahead([doneLongRun, upcomingKey], '2026-12-03');
    expect(advice.mode).toBe('suggest_pre_long_run');
    expect(advice.recommendedModifier).toBe('pre_long_run');
    expect(advice.daysUntil).toBe(2);
    expect(advice.event?.id).toBe('track');
  });

  it('returns none for easy runs or events more than 2 days away without a race', () => {
    const advice = computeHybridLookahead(
      [
        makeRun({ scheduledDate: '2026-12-04', priority: 'easy', runCategory: 'easy' }),
        makeRun({ scheduledDate: '2026-12-07', priority: 'long_run', runCategory: 'long_run' }),
      ],
      '2026-12-03'
    );
    expect(advice.mode).toBe('none');
  });
});
