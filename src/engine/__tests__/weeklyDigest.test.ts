import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/splits';
import {
  computeWeeklyDigestData,
  DEFAULT_WEEKLY_DIGEST_PREFS,
  escapeHtml,
  formatDigestScheduleLabel,
  renderWeeklyDigestHtml,
} from '../weeklyDigest';
import type { PlannedWorkout } from '../../types/running';
import type { Workout } from '../../types/workout';

const NOW = new Date('2026-12-10T18:00:00Z');

function makeWorkout(overrides: Partial<Workout>): Workout {
  return {
    id: 'w1',
    splitId: 'ppl',
    dayKey: 'push',
    title: 'Push Day',
    gymProfile: 'commercial',
    startedAt: '2026-12-08T17:00:00Z',
    completedAt: '2026-12-08T17:45:00Z',
    durationSec: 2700,
    totalVolume: 8500,
    notes: '',
    cooldownCompleted: true,
    exercises: [
      {
        id: 'ex1',
        exerciseId: 'bb_bench_press',
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: 'target',
        updatedAt: '2026-12-08T17:45:00Z',
        sets: [
          {
            id: 's1',
            setIndex: 0,
            isWarmup: false,
            weight: 225,
            reps: 5,
            completed: true,
            isPr: true,
            completedAt: '2026-12-08T17:20:00Z',
            updatedAt: '2026-12-08T17:20:00Z',
          },
        ],
      },
    ],
    updatedAt: '2026-12-08T17:45:00Z',
    ...overrides,
  };
}

describe('weeklyDigest', () => {
  it('computes 7d sessions, tonnage delta, PRs, upcoming items, and PR encouragement', () => {
    const workouts: Workout[] = [
      makeWorkout({
        id: 'w_cur_1',
        title: 'Push <Test>',
        completedAt: '2026-12-08T17:45:00Z',
        totalVolume: 10000,
      }),
      makeWorkout({
        id: 'w_prev_1',
        title: 'Push Last Week',
        completedAt: '2026-12-01T17:45:00Z',
        totalVolume: 8000,
        exercises: [],
      }),
    ];

    const planned: PlannedWorkout[] = [
      {
        id: 'p1',
        scheduledDate: '2026-12-12',
        sport: 'strength',
        title: 'Pull Day <Heavy>',
        notes: '',
        status: 'planned',
        strengthDayKey: 'pull',
        reminderEnabled: true,
        reminderTime: '06:30',
        updatedAt: '2026-12-10T12:00:00Z',
      },
    ];

    const data = computeWeeklyDigestData({
      workouts,
      plannedWorkouts: planned,
      stravaRuns: [],
      settings: { ...DEFAULT_SETTINGS, weeklySessionGoal: 4 },
      now: NOW,
    });

    expect(data.sessionsThisWeek).toBe(1);
    expect(data.sessionsPrevWeek).toBe(1);
    expect(data.tonnageThisWeek).toBe(10000);
    expect(data.tonnagePrevWeek).toBe(8000);
    expect(data.tonnageDeltaPct).toBe(25);
    expect(data.cumulativeVolume).toBe(18000);
    expect(data.volumeEquivalencyHeadline).toBe(
      "So far, you've lifted about 6 Volkswagens — crushing it!"
    );
    expect(data.prsThisWeek.length).toBe(1);
    expect(data.prsThisWeek[0].bestSetLabel).toContain('225 lbs');
    expect(data.upcomingScheduled.length).toBe(1);
    expect(data.upcomingScheduled[0].reminderTime).toBe('06:30');
    expect(data.encouragementTitle).toContain('PR');
  });

  it('escapes HTML safely and includes 1-click unsubscribe footer', () => {
    const data = computeWeeklyDigestData({
      workouts: [makeWorkout({ title: '<script>alert(1)</script>' })],
      plannedWorkouts: [],
      stravaRuns: [],
      settings: DEFAULT_SETTINGS,
      now: NOW,
    });

    const html = renderWeeklyDigestHtml(data, {
      appUrl: 'https://app.foundrylift.com/',
      unsubscribeUrl: 'https://app.foundrylift.com/?unsub=abc',
      includeLifts: true,
      includeRuns: false,
      includeUpcoming: true,
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Lifetime Tonnage Fun Fact');
    expect(html).toContain("So far, you&#39;ve lifted about");
    expect(html).toContain('https://app.foundrylift.com/?unsub=abc');
    expect(escapeHtml(`"a"&'b'`)).toBe('&quot;a&quot;&amp;&#39;b&#39;');
  });

  it('formats default schedule label and keeps email opt-in off by default', () => {
    const prefs = DEFAULT_WEEKLY_DIGEST_PREFS('America/Indiana/Indianapolis');
    expect(prefs.enabled).toBe(false);
    expect(formatDigestScheduleLabel(prefs)).toBe(
      'Sundays at 6:00 PM (America/Indiana/Indianapolis)'
    );
  });
});
