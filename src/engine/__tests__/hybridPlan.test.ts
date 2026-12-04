import { describe, expect, it } from 'vitest';
import {
  addDaysToDateString,
  buildPreLongRunBannerState,
  computeHybridLookahead,
  diffDaysDateString,
  getWeekStartDateString,
  workoutHasLegExercises,
} from '../hybridPlan';
import type { PlannedWorkout } from '../../types/running';
import type { ExerciseDef, WorkoutExercise } from '../../types/workout';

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

  it('combines Pre-Long-Run triggers into a single banner and suppresses it on non-leg days', () => {
    const exMap: Record<string, ExerciseDef> = {
      bench: {
        id: 'bench',
        name: 'Bench Press',
        category: 'compound',
        movementPattern: 'horizontal_push',
        primaryMuscles: ['chest'],
        secondaryMuscles: ['triceps'],
        requiredEquipment: ['barbell'],
        loadType: 'barbell',
        runnerFriendly: true,
        formCue: 'Tight upper back.',
      },
      squat: {
        id: 'squat',
        name: 'Back Squat',
        category: 'compound',
        movementPattern: 'squat',
        primaryMuscles: ['quads', 'glutes'],
        secondaryMuscles: ['core'],
        requiredEquipment: ['barbell', 'rack'],
        loadType: 'barbell',
        runnerFriendly: true,
        formCue: 'Brace core.',
      },
    };
    const makeRow = (exerciseId: string): WorkoutExercise => ({
      id: exerciseId,
      exerciseId,
      orderIndex: 0,
      supersetGroup: null,
      targetRepMin: 5,
      targetRepMax: 8,
      restSec: 150,
      effortRating: null,
      sets: [],
      updatedAt: '2026-12-04T12:00:00Z',
    });

    expect(workoutHasLegExercises([makeRow('bench')], exMap)).toBe(false);
    expect(workoutHasLegExercises([makeRow('bench'), makeRow('squat')], exMap)).toBe(true);

    const lookahead = {
      mode: 'suggest_pre_long_run' as const,
      recommendedModifier: 'pre_long_run' as const,
      event: makeRun({ scheduledDate: '2026-12-05', title: '14 mi Long Run' }),
      daysUntil: 1,
      reason: 'Upcoming: "14 mi Long Run" tomorrow',
    };
    const runningLoad = {
      penalties: { quads: 12, hamstrings: 10, glutes: 8, calves: 14 },
      weeklyMiles: 38.5,
      recentRunCount: 5,
      latestHardOrLongRun: null,
      suggestPreLongRun: true,
      summaryText: '38.5 mi across 5 runs (7d)',
    };

    const legState = buildPreLongRunBannerState({
      hybridLookahead: lookahead,
      runningLoad,
      workoutHasLegs: true,
      effectiveModifier: 'normal',
    });
    expect(legState.showPreLongRunBanner).toBe(true);
    expect(legState.showPassiveStravaSummary).toBe(false);
    expect(legState.combinedReason).toBe(
      'Upcoming: "14 mi Long Run" tomorrow · Strava 7d: 38.5 mi across 5 runs (7d)'
    );

    const upperState = buildPreLongRunBannerState({
      hybridLookahead: lookahead,
      runningLoad,
      workoutHasLegs: false,
      effectiveModifier: 'normal',
    });
    expect(upperState.showPreLongRunBanner).toBe(false);
    expect(upperState.showPassiveStravaSummary).toBe(true);
    expect(upperState.passiveStravaText).toBe('38.5 mi across 5 runs (7d)');
  });
});
