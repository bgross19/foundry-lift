import { describe, expect, it } from 'vitest';
import { computeConsistencyStats } from '../../engine/freshness';
import { computeHybridLookahead, toLocalDateString } from '../../engine/hybridPlan';
import { buildInvestorDemoDataset } from '../demoData';

describe('buildInvestorDemoDataset', () => {
  const fixedNow = new Date(2026, 11, 5, 10, 0, 0).getTime();

  it('produces valid settings, newest-first workouts with PRs, runs, plans, and 3-athlete coach data', () => {
    const demo = buildInvestorDemoDataset(fixedNow);

    expect(demo.settings.activeSplit).toBe('ppl');
    expect(demo.settings.runnerFeaturesEnabled).toBe(true);
    expect(demo.settings.coachModeEnabled).toBe(true);

    expect(demo.workouts.length).toBeGreaterThanOrEqual(20);
    // Confirm descending chronological order
    for (let i = 1; i < demo.workouts.length; i++) {
      const prevTime = new Date(
        demo.workouts[i - 1].completedAt ?? demo.workouts[i - 1].startedAt
      ).getTime();
      const currTime = new Date(
        demo.workouts[i].completedAt ?? demo.workouts[i].startedAt
      ).getTime();
      expect(prevTime).toBeGreaterThanOrEqual(currTime);
    }

    const prCount = demo.workouts.reduce(
      (sum, w) =>
        sum +
        w.exercises.reduce(
          (exSum, ex) => exSum + ex.sets.filter((s) => !s.isWarmup && s.isPr).length,
          0
        ),
      0
    );
    expect(prCount).toBeGreaterThan(0);

    expect(demo.stravaRuns.length).toBeGreaterThanOrEqual(8);
    expect(demo.plannedWorkouts.length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(demo.preferences).length).toBeGreaterThanOrEqual(2);
    expect(demo.coachData.links).toHaveLength(3);
    expect(Object.keys(demo.coachData.rosterData)).toHaveLength(3);
  });

  it('creates 1-, 2-, and 3-activity cells in the consistency heatmap', () => {
    const demo = buildInvestorDemoDataset(fixedNow);
    const consistency = computeConsistencyStats(
      demo.workouts,
      fixedNow,
      16,
      demo.stravaRuns,
      demo.plannedWorkouts
    );

    const activeCounts = new Set(
      consistency.weeks
        .flat()
        .filter((d) => !d.isFuture && d.activities.length > 0)
        .map((d) => d.activities.length)
    );

    expect(activeCounts.has(1)).toBe(true);
    expect(activeCounts.has(2)).toBe(true);
    expect(activeCounts.has(3)).toBe(true);
  });

  it('triggers the Pre-Long-Run lookahead advice on Today', () => {
    const demo = buildInvestorDemoDataset(fixedNow);
    const todayDateStr = toLocalDateString(new Date(fixedNow));
    const lookahead = computeHybridLookahead(demo.plannedWorkouts, todayDateStr);

    expect(lookahead.mode).toBe('suggest_pre_long_run');
    expect(lookahead.recommendedModifier).toBe('pre_long_run');
  });
});
