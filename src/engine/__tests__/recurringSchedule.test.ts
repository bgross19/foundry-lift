import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../data/exercises';
import { DEFAULT_SETTINGS, SPLITS } from '../../data/splits';
import { generateWorkout } from '../generator';
import { buildRecurringPlannedWorkouts, generateRecurringDates } from '../recurringSchedule';
import type { UserSettings } from '../../types/workout';

describe('Recurring Scheduled Workouts & Every-4-Week Auto-Deload', () => {
  it('generates accurate occurrences for Days of the Week across 4 weeks', () => {
    // 2026-12-14 is Monday; Mon/Wed/Fri = 3 days/week * 4 weeks = 12 sessions
    const slots = generateRecurringDates({
      startDateYmd: '2026-12-14',
      weeksCount: 4,
      pattern: 'days_of_week',
      daysOfWeek: [1, 3, 5],
    });
    expect(slots).toHaveLength(12);
    expect(slots[0]).toEqual({ dateYmd: '2026-12-14', weekIndex: 1, occurrenceIndex: 0 });
    expect(slots[1]).toEqual({ dateYmd: '2026-12-16', weekIndex: 1, occurrenceIndex: 1 });
    expect(slots[9].weekIndex).toBe(4);
    expect(slots[11].dateYmd).toBe('2027-01-08');
  });

  it('generates alternating +2 day slots for Every Other Day', () => {
    const slots = generateRecurringDates({
      startDateYmd: '2026-12-14',
      weeksCount: 4,
      pattern: 'every_other_day',
      daysOfWeek: [],
    });
    // 28 days / 2 = 14 occurrences
    expect(slots).toHaveLength(14);
    expect(slots[0].dateYmd).toBe('2026-12-14');
    expect(slots[1].dateYmd).toBe('2026-12-16');
    expect(slots[2].dateYmd).toBe('2026-12-18');
  });

  it('rotates all 3 PPL split lifts in order and applies auto-deload every 4th week', () => {
    const settings: UserSettings = {
      ...DEFAULT_SETTINGS,
      activeSplit: 'ppl',
      activeGymProfile: 'commercial',
      startingWeights: {
        barbellLower: 200,
        barbellUpperPush: 150,
        barbellUpperPull: 135,
        dumbbellCompound: 50,
        dumbbellIsolation: 25,
        machineBase: 100,
      },
      trainingModifier: 'normal',
    };

    const previewWorkout = generateWorkout({
      splitId: 'ppl',
      dayKey: SPLITS.ppl.days[0].key,
      settings,
      completedWorkouts: [],
      preferences: {},
      customExercises: EXERCISES.slice(0, 0),
    });

    const items = buildRecurringPlannedWorkouts({
      previewWorkout,
      isMobilityDay: false,
      settings,
      completedWorkouts: [],
      preferences: {},
      options: {
        startDateYmd: '2026-12-14',
        weeksCount: 4,
        pattern: 'days_of_week',
        daysOfWeek: [1, 3, 5],
        scope: 'split_cycle',
        autoDeloadEvery4Weeks: true,
        reminderEnabled: false,
        reminderTime: null,
        reminderTimezone: null,
        notes: 'Winter base block',
      },
    });

    expect(items).toHaveLength(12);
    // 3-lift PPL rotation: legs -> push -> pull -> legs...
    expect(items[0].strengthDayKey).toBe('legs');
    expect(items[1].strengthDayKey).toBe('push');
    expect(items[2].strengthDayKey).toBe('pull');
    expect(items[3].strengthDayKey).toBe('legs');

    // Weeks 1-3 normal, Week 4 (items 9..11) deloaded
    expect(items[0].title).not.toContain('(Deload)');
    expect(items[9].title).toContain('(Deload)');
    expect(items[9].notes).toContain('Auto-deload recovery week');

    const normalFirstEx = items[0].strengthSnapshot!.exercises[0];
    const deloadFirstEx = items[9].strengthSnapshot!.exercises[0];
    const normalWorkingSets = normalFirstEx.sets.filter((s) => !s.isWarmup);
    const deloadWorkingSets = deloadFirstEx.sets.filter((s) => !s.isWarmup);

    // Deload reduces working sets to <= 2 and reduces working weight by ~15%
    expect(deloadWorkingSets.length).toBeLessThanOrEqual(2);
    expect(deloadWorkingSets[0].weight).toBeLessThan(normalWorkingSets[0].weight);
  });
});
