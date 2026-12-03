import { describe, expect, it } from 'vitest';
import {
  computeAthleteCompliance,
  expandTemplateToPlannedWorkouts,
  generateInviteCode,
  STARTER_COACH_TEMPLATES,
} from '../coachPlan';
import type { PlannedWorkout } from '../../types/running';

describe('coachPlan engine (invites, templates & compliance)', () => {
  it('generates unambiguous FND-XXXX invite codes', () => {
    const code = generateInviteCode();
    expect(code).toMatch(/^FND-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('expands multi-week templates across multiple athletes cleanly', () => {
    const expanded = expandTemplateToPlannedWorkouts({
      template: {
        items: [
          {
            id: 'i1',
            weekOffset: 0,
            dayOfWeek: 0, // Mon
            sport: 'run',
            title: 'Easy Shakeout',
            notes: 'Relaxed',
            runCategory: 'easy',
            priority: 'easy',
            steps: STARTER_COACH_TEMPLATES[0].items[0].steps,
          },
          {
            id: 'i2',
            weekOffset: 1,
            dayOfWeek: 6, // Sun week 2 (+13 days)
            sport: 'strength',
            title: 'Lower Stability',
            notes: 'Low DOMS',
            strengthDayKey: 'runner_lower',
          },
        ],
      },
      startMondayDate: '2026-12-07',
      athleteIds: ['ath-1', 'ath-2'],
      coachId: 'coach-1',
      groupId: 'grp-1',
    });

    expect(expanded).toHaveLength(4);
    const ids = new Set(expanded.map((w) => w.id));
    expect(ids.size).toBe(4);

    const ath1Run = expanded.find((w) => w.userId === 'ath-1' && w.sport === 'run')!;
    expect(ath1Run.scheduledDate).toBe('2026-12-07');
    expect(ath1Run.estimatedDistanceMeters).toBeGreaterThan(6000);
    expect(ath1Run.coachId).toBe('coach-1');
    expect(ath1Run.groupId).toBe('grp-1');

    const ath2Lift = expanded.find((w) => w.userId === 'ath-2' && w.sport === 'strength')!;
    expect(ath2Lift.scheduledDate).toBe('2026-12-20');
    expect(ath2Lift.strengthDayKey).toBe('runner_lower');
  });

  it('computes 14d run adherence, skipped count, completed lifts & feedback count', () => {
    const planned: PlannedWorkout[] = [
      {
        id: 'r1',
        scheduledDate: '2026-12-01',
        sport: 'run',
        title: 'Tempo',
        notes: '',
        status: 'completed',
        athleteRpe: 7,
        athleteComment: 'Felt strong',
        updatedAt: '2026-12-01T12:00:00Z',
      },
      {
        id: 'r2',
        scheduledDate: '2026-12-02',
        sport: 'run',
        title: 'Easy',
        notes: '',
        status: 'skipped',
        updatedAt: '2026-12-02T12:00:00Z',
      },
      {
        id: 'r3',
        scheduledDate: '2026-12-03',
        sport: 'run',
        title: 'Long Run',
        notes: '',
        status: 'planned',
        updatedAt: '2026-12-03T12:00:00Z',
      },
      {
        id: 'r4-future',
        scheduledDate: '2026-12-10',
        sport: 'run',
        title: 'Future Run',
        notes: '',
        status: 'planned',
        updatedAt: '2026-12-03T12:00:00Z',
      },
    ];

    const lifts = [
      { completedAt: '2026-12-01T18:00:00Z' },
      { completedAt: '2026-12-03T08:00:00Z' },
      { completedAt: '2026-11-10T08:00:00Z' }, // outside 14d window
    ];

    const stats = computeAthleteCompliance(planned, lifts, '2026-11-20', '2026-12-03');
    expect(stats.plannedRuns).toBe(3);
    expect(stats.completedRuns).toBe(1);
    expect(stats.skippedRuns).toBe(1);
    expect(stats.adherencePct).toBe(33);
    expect(stats.completedLifts).toBe(2);
    expect(stats.recentFeedbackCount).toBe(1);
  });

  it('provides valid starter templates', () => {
    expect(STARTER_COACH_TEMPLATES.length).toBeGreaterThanOrEqual(2);
    for (const tpl of STARTER_COACH_TEMPLATES) {
      expect(tpl.items.length).toBeGreaterThanOrEqual(4);
    }
  });
});
