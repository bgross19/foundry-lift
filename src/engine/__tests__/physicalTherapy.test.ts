import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP, EXERCISES } from '../../data/exercises';
import {
  BODYWEIGHT_GYM_EQUIPMENT,
  DEFAULT_SETTINGS,
  PT_DAY_KEY,
  SPLITS,
} from '../../data/splits';
import { classifyWorkoutKind, filterHistoryFeed } from '../../lib/historyFilter';
import type { Workout } from '../../types/workout';
import { calculateMuscleFreshness, recommendNextDay } from '../freshness';
import { generateWorkout, getSwapCandidates } from '../generator';
import {
  computePtProgress,
  createDefaultPhysicalTherapyConfig,
  PT_REGION_PRESETS,
  suggestWeekdaysForFrequency,
} from '../physicalTherapy';
import { buildRecurringPlannedWorkouts } from '../recurringSchedule';

function makeCompletedPtWorkout(id: string, completedIso: string): Workout {
  return {
    id,
    splitId: 'ppl',
    dayKey: PT_DAY_KEY,
    title: 'Knee Physical Therapy',
    gymProfile: 'home',
    startedAt: completedIso,
    completedAt: completedIso,
    durationSec: 900,
    totalVolume: 0,
    notes: '',
    cooldownCompleted: false,
    exercises: [
      {
        id: `${id}-ex-1`,
        exerciseId: 'pt_straight_leg_raise',
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 12,
        targetRepMax: 12,
        restSec: 30,
        effortRating: 'target',
        sets: [
          {
            id: `${id}-s1`,
            setIndex: 0,
            isWarmup: false,
            weight: 0,
            reps: 12,
            completed: true,
            isPr: false,
            completedAt: completedIso,
            updatedAt: completedIso,
          },
        ],
        updatedAt: completedIso,
      },
    ],
    updatedAt: completedIso,
  };
}

describe('Programmed Physical Therapy (PT) Mode', () => {
  it('provides 14 built-in PT exercises and regional presets', () => {
    const ptExercises = EXERCISES.filter(
      (ex) => ex.movementPattern === 'physical_therapy'
    );
    expect(ptExercises).toHaveLength(14);
    expect(PT_REGION_PRESETS.knee.defaultExercises.length).toBeGreaterThanOrEqual(4);
    expect(PT_REGION_PRESETS.shoulder.defaultExercises.length).toBeGreaterThanOrEqual(3);

    expect(suggestWeekdaysForFrequency(1)).toEqual([1]);
    expect(suggestWeekdaysForFrequency(3)).toEqual([1, 3, 5]);
    expect(suggestWeekdaysForFrequency(7)).toHaveLength(7);
  });

  it('tracks current week, weekly sessions, total completion, and start-date boundaries', () => {
    const cfg = {
      ...createDefaultPhysicalTherapyConfig('2026-12-07', 'knee'),
      sessionsPerWeek: 3,
      durationWeeks: 4,
    };

    const completed: Workout[] = [
      // Before start date — ignored
      makeCompletedPtWorkout('pt-old', '2026-12-05T14:00:00'),
      // Week 1 (2026-12-07..13)
      makeCompletedPtWorkout('pt-w1-a', '2026-12-07T14:00:00'),
      makeCompletedPtWorkout('pt-w1-b', '2026-12-09T14:00:00'),
      // Week 2 (2026-12-14..20)
      makeCompletedPtWorkout('pt-w2-a', '2026-12-14T14:00:00'),
    ];

    // Wednesday Dec 16, 2026 (Week 2 of 4)
    const progress = computePtProgress(cfg, completed, new Date(2026, 11, 16, 12, 0, 0));
    expect(progress.currentWeek).toBe(2);
    expect(progress.totalWeeks).toBe(4);
    expect(progress.totalTarget).toBe(12);
    expect(progress.totalCompleted).toBe(3);
    expect(progress.completedThisWeek).toBe(1);
    expect(progress.completionPct).toBe(25);
    expect(progress.isCompleted).toBe(false);
  });

  it('generates prescribed PT sessions regardless of band equipment and keeps strength sessions separate', () => {
    const ptCfg = createDefaultPhysicalTherapyConfig('2026-12-13', 'shoulder');
    const settings = {
      ...DEFAULT_SETTINGS,
      activeGymProfile: 'bodyweight' as const,
      equipment: { ...BODYWEIGHT_GYM_EQUIPMENT },
      physicalTherapy: ptCfg,
    };

    const ptWorkout = generateWorkout({
      splitId: 'ppl',
      dayKey: PT_DAY_KEY,
      settings,
      completedWorkouts: [],
      preferences: {},
    });

    expect(ptWorkout.dayKey).toBe(PT_DAY_KEY);
    expect(ptWorkout.title).toBe(ptCfg.programName);
    expect(ptWorkout.exercises.length).toBe(ptCfg.exercises.length);
    // Band external rotation is still included even though bodyweight profile has band=false
    expect(ptWorkout.exercises.some((e) => e.exerciseId === 'pt_shoulder_ext_rotation')).toBe(
      true
    );

    const strengthWorkout = generateWorkout({
      splitId: 'ppl',
      dayKey: SPLITS.ppl.days[0].key,
      settings: {
        ...DEFAULT_SETTINGS,
        activeGymProfile: 'commercial',
        physicalTherapy: ptCfg,
      },
      completedWorkouts: [],
      preferences: {},
    });
    for (const ex of strengthWorkout.exercises) {
      expect(EXERCISE_MAP[ex.exerciseId]?.movementPattern).not.toBe('physical_therapy');
    }
  });

  it('isolates PT exercises during swaps', () => {
    const ptSwaps = getSwapCandidates('pt_clamshell', [], DEFAULT_SETTINGS, {});
    expect(ptSwaps.length).toBeGreaterThan(0);
    expect(ptSwaps.every((ex) => ex.movementPattern === 'physical_therapy')).toBe(true);

    const benchSwaps = getSwapCandidates('bb_bench_press', [], DEFAULT_SETTINGS, {});
    expect(benchSwaps.every((ex) => ex.movementPattern !== 'physical_therapy')).toBe(true);
  });

  it('builds recurring PT schedules without split rotation or strength auto-deload', () => {
    const ptCfg = {
      ...createDefaultPhysicalTherapyConfig('2026-12-14', 'knee'),
      sessionsPerWeek: 3,
      durationWeeks: 6,
    };
    const settings = {
      ...DEFAULT_SETTINGS,
      physicalTherapy: ptCfg,
    };
    const previewWorkout = generateWorkout({
      splitId: 'ppl',
      dayKey: PT_DAY_KEY,
      settings,
      completedWorkouts: [],
      preferences: {},
    });

    const items = buildRecurringPlannedWorkouts({
      previewWorkout,
      isMobilityDay: false,
      isPtDay: true,
      settings,
      completedWorkouts: [],
      preferences: {},
      options: {
        startDateYmd: '2026-12-14',
        weeksCount: 6,
        pattern: 'days_of_week',
        daysOfWeek: [1, 3, 5],
        scope: 'split_cycle',
        autoDeloadEvery4Weeks: true,
        reminderEnabled: true,
        reminderTime: '08:00',
        reminderTimezone: 'America/Indiana/Indianapolis',
        notes: 'Keep pain < 2/10',
      },
    });

    expect(items).toHaveLength(18);
    expect(items.every((i) => i.sport === 'physical_therapy')).toBe(true);
    expect(items.every((i) => i.strengthDayKey === PT_DAY_KEY)).toBe(true);
    expect(items.every((i) => !i.title.includes('(Deload)'))).toBe(true);
  });

  it('does not penalize muscle readiness or disrupt lifting split rotation and classifies history cleanly', () => {
    const ptCompleted = makeCompletedPtWorkout('pt-1', '2026-12-13T09:00:00');
    const freshness = calculateMuscleFreshness([ptCompleted], Date.now());
    expect(freshness.quads.freshnessPct).toBe(100);
    expect(freshness.glutes.freshnessPct).toBe(100);

    const nextDay = recommendNextDay('ppl', [ptCompleted], Date.now());
    expect(nextDay.key).toBe('legs');

    expect(classifyWorkoutKind(ptCompleted, EXERCISE_MAP)).toBe('physical_therapy');
    const filtered = filterHistoryFeed(
      [
        {
          kind: 'physical_therapy',
          id: ptCompleted.id,
          dateKey: '2026-12-13',
          monthKey: '2026-12',
          timestampMs: Date.now(),
          workout: ptCompleted,
          prCount: 0,
        },
      ],
      EXERCISE_MAP,
      {
        query: 'rehab',
        monthKey: 'all',
        fromDate: '',
        toDate: '',
        activityTypes: ['physical_therapy'],
      }
    );
    expect(filtered).toHaveLength(1);
  });
});
