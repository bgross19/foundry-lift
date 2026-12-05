import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import {
  BODYWEIGHT_GYM_EQUIPMENT,
  COMMERCIAL_GYM_EQUIPMENT,
  DEFAULT_SETTINGS,
  HOME_GYM_EQUIPMENT,
  MOBILITY_DAY_KEY,
} from '../../data/splits';
import type { ExerciseDef, SplitId, UserSettings } from '../../types/workout';
import {
  buildRepeatWorkout,
  generateWorkout,
  getSwapCandidates,
  reorderWorkoutExercises,
} from '../generator';

describe('workout generator', () => {
  it('excludes machine and cable exercises in default School Gym profile', () => {
    const splits: SplitId[] = ['ppl', 'runner', 'torso_limbs', 'upper_lower', 'full_body', 'custom'];

    for (const splitId of splits) {
      const w = generateWorkout({
        splitId,
        customMuscles: ['quads', 'chest', 'back', 'core'],
        settings: DEFAULT_SETTINGS,
        completedWorkouts: [],
        preferences: {},
      });

      expect(w.exercises.length).toBe(DEFAULT_SETTINGS.liftsPerWorkout);
      for (const ex of w.exercises) {
        const def = EXERCISE_MAP[ex.exerciseId];
        expect(def).toBeDefined();
        expect(def.requiredEquipment).not.toContain('machine');
        expect(def.requiredEquipment).not.toContain('cable');
      }
    }
  });

  it('orders compounds before isolations and adds warmups only to compound opener', () => {
    const w = generateWorkout({
      splitId: 'ppl',
      dayKey: 'legs',
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [],
      preferences: {},
    });

    let seenIsolation = false;
    w.exercises.forEach((ex, idx) => {
      const def = EXERCISE_MAP[ex.exerciseId];
      if (def.category === 'isolation') seenIsolation = true;
      if (def.category === 'compound') expect(seenIsolation).toBe(false);

      const warmupCount = ex.sets.filter((s) => s.isWarmup).length;
      if (idx === 0 && def.category === 'compound') {
        expect(warmupCount).toBeGreaterThan(0);
      } else {
        expect(warmupCount).toBe(0);
      }
    });
  });

  it('honors pinned staple exercises and respects custom lift count', () => {
    const settings: UserSettings = { ...DEFAULT_SETTINGS, liftsPerWorkout: 6 };
    const w = generateWorkout({
      splitId: 'runner',
      dayKey: 'runner_lower',
      settings,
      completedWorkouts: [],
      preferences: {
        db_bulgarian_split_squat: {
          exerciseId: 'db_bulgarian_split_squat',
          pinned: true,
          excluded: false,
          personalNote: '',
          updatedAt: new Date().toISOString(),
        },
      },
    });

    expect(w.exercises).toHaveLength(6);
    expect(w.exercises.some((e) => e.exerciseId === 'db_bulgarian_split_squat')).toBe(true);
  });

  it('returns equipment-compatible swap candidates', () => {
    const schoolSwaps = getSwapCandidates(
      'bb_back_squat',
      ['bb_rdl'],
      DEFAULT_SETTINGS,
      {}
    );
    expect(schoolSwaps.length).toBeGreaterThan(0);
    expect(schoolSwaps.some((s) => s.id === 'leg_press')).toBe(false);

    const commercialSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      activeGymProfile: 'commercial',
      equipment: { ...COMMERCIAL_GYM_EQUIPMENT },
    };
    const commercialSwaps = getSwapCandidates(
      'bb_back_squat',
      ['bb_rdl'],
      commercialSettings,
      {}
    );
    expect(commercialSwaps.some((s) => s.id === 'leg_press')).toBe(true);
  });

  it('supports Trap Bar lifts, custom exercises, and deload/pre_long_run set reductions', () => {
    const customLift: ExerciseDef = {
      id: 'custom_zercher_squat',
      name: 'Zercher Squat',
      category: 'compound',
      movementPattern: 'squat',
      primaryMuscles: ['quads', 'glutes'],
      secondaryMuscles: ['core'],
      requiredEquipment: ['barbell', 'rack'],
      loadType: 'barbell',
      runnerFriendly: true,
      formCue: 'Elbows tight',
      isCustom: true,
    };

    const deloadWorkout = generateWorkout({
      splitId: 'ppl',
      dayKey: 'legs',
      settings: { ...DEFAULT_SETTINGS, trainingModifier: 'deload', setsPerLift: 3 },
      completedWorkouts: [],
      preferences: {},
      customExercises: [customLift],
    });
    for (const ex of deloadWorkout.exercises) {
      const workingCount = ex.sets.filter((s) => !s.isWarmup).length;
      expect(workingCount).toBe(2);
    }

    const preRunWorkout = generateWorkout({
      splitId: 'runner',
      dayKey: 'runner_lower',
      settings: {
        ...DEFAULT_SETTINGS,
        runnerFeaturesEnabled: true,
        trainingModifier: 'pre_long_run',
        setsPerLift: 3,
      },
      completedWorkouts: [],
      preferences: {},
    });
    // Should favor Trap Bar Deadlift over heavy axial squats/conventional deadlifts
    expect(preRunWorkout.exercises.some((e) => e.exerciseId === 'trap_bar_deadlift')).toBe(true);

    const swapsWithCustom = getSwapCandidates(
      'bb_back_squat',
      [],
      DEFAULT_SETTINGS,
      {},
      false,
      [customLift]
    );
    expect(swapsWithCustom.some((s) => s.id === 'custom_zercher_squat')).toBe(true);
  });

  it('excludes barbell, rack, cable, and machine lifts in Home Gym preset', () => {
    const homeSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      activeGymProfile: 'home',
      equipment: { ...HOME_GYM_EQUIPMENT },
    };
    const splits: SplitId[] = ['ppl', 'runner', 'upper_lower', 'full_body'];
    for (const splitId of splits) {
      const w = generateWorkout({
        splitId,
        settings: homeSettings,
        completedWorkouts: [],
        preferences: {},
      });
      expect(w.exercises.length).toBeGreaterThanOrEqual(4);
      for (const ex of w.exercises) {
        const def = EXERCISE_MAP[ex.exerciseId];
        expect(def.requiredEquipment).not.toContain('barbell');
        expect(def.requiredEquipment).not.toContain('machine');
        expect(def.requiredEquipment).not.toContain('cable');
      }
    }
  });

  it('repeats a past workout preserving exercise order, supersets, and double-progression targets', () => {
    const base = generateWorkout({
      splitId: 'ppl',
      dayKey: 'push',
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [],
      preferences: {},
    });

    base.exercises[0].supersetGroup = null;
    if (base.exercises[1]) base.exercises[1].supersetGroup = 'A';
    if (base.exercises[2]) base.exercises[2].supersetGroup = 'A';

    const completed = {
      ...base,
      completedAt: '2026-12-01T18:00:00.000Z',
      durationSec: 2700,
      exercises: base.exercises.map((ex) => ({
        ...ex,
        effortRating: 'easy' as const,
        sets: ex.sets.map((s) => ({
          ...s,
          weight: s.isWarmup ? 95 : 135,
          reps: ex.targetRepMax,
          completed: true,
        })),
      })),
    };

    const repeated = buildRepeatWorkout(completed, [completed], DEFAULT_SETTINGS);
    expect(repeated.id).not.toBe(completed.id);
    expect(repeated.completedAt).toBeNull();
    expect(repeated.title).toBe(completed.title);
    expect(repeated.splitId).toBe(completed.splitId);
    expect(repeated.exercises.map((e) => e.exerciseId)).toEqual(
      completed.exercises.map((e) => e.exerciseId)
    );
    expect(repeated.exercises[1]?.supersetGroup).toBe('A');
    expect(repeated.exercises[2]?.supersetGroup).toBe('A');

    // After hitting top reps with Easy effort, opener should progress up in weight
    const firstWorking = repeated.exercises[0].sets.find((s) => !s.isWarmup);
    expect(firstWorking?.weight).toBeGreaterThan(135);
    expect(firstWorking?.completed).toBe(false);
  });

  it('reorders exercises cleanly and normalizes orderIndex bounds-safely', () => {
    const base = generateWorkout({
      splitId: 'ppl',
      dayKey: 'legs',
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [],
      preferences: {},
    });
    const ids = base.exercises.map((e) => e.id);
    expect(ids.length).toBeGreaterThanOrEqual(4);

    // Move index 0 -> index 2
    const movedDown = reorderWorkoutExercises(base.exercises, 0, 2);
    expect(movedDown.map((e) => e.id)).toEqual([ids[1], ids[2], ids[0], ...ids.slice(3)]);
    expect(movedDown.map((e) => e.orderIndex)).toEqual(movedDown.map((_, i) => i));

    // Move index 3 -> index 1
    const movedUp = reorderWorkoutExercises(movedDown, 3, 1);
    expect(movedUp.map((e) => e.orderIndex)).toEqual(movedUp.map((_, i) => i));
    expect(movedUp[1].id).toBe(ids[3]);

    // No-op & out-of-bounds return same array reference
    expect(reorderWorkoutExercises(base.exercises, 1, 1)).toBe(base.exercises);
    expect(reorderWorkoutExercises(base.exercises, -1, 2)).toBe(base.exercises);
    expect(reorderWorkoutExercises(base.exercises, 0, base.exercises.length)).toBe(base.exercises);
  });

  it('builds a timed Stretching & Mobility routine only when explicitly selected and excludes mobility from lifting days', () => {
    const normalPpl = generateWorkout({
      splitId: 'ppl',
      dayKey: 'legs',
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [],
      preferences: {},
    });
    expect(
      normalPpl.exercises.some(
        (ex) => EXERCISE_MAP[ex.exerciseId]?.movementPattern === 'mobility'
      )
    ).toBe(false);

    const mobility = generateWorkout({
      splitId: 'ppl',
      dayKey: MOBILITY_DAY_KEY,
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [],
      preferences: {},
    });
    expect(mobility.dayKey).toBe(MOBILITY_DAY_KEY);
    expect(mobility.title).toBe('Stretching & Mobility');
    expect(mobility.exercises.length).toBeGreaterThanOrEqual(6);
    for (const ex of mobility.exercises) {
      expect(EXERCISE_MAP[ex.exerciseId]?.movementPattern).toBe('mobility');
      expect(ex.targetRepMin).toBe(45);
      expect(ex.targetRepMax).toBe(60);
      expect(ex.restSec).toBe(20);
      expect(ex.sets.every((s) => !s.isWarmup && s.weight === 0 && s.reps === 45)).toBe(true);
    }
  });

  it('generates full zero-equipment sessions across Legs, Push, and Pull in Body Weight Workout mode', () => {
    const bwSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      activeGymProfile: 'bodyweight',
      equipment: BODYWEIGHT_GYM_EQUIPMENT,
      liftsPerWorkout: 5,
    };

    for (const dayKey of ['legs', 'push', 'pull'] as const) {
      const w = generateWorkout({
        splitId: 'ppl',
        dayKey,
        settings: bwSettings,
        completedWorkouts: [],
        preferences: {},
      });
      expect(w.gymProfile).toBe('bodyweight');
      expect(w.exercises.length).toBeGreaterThanOrEqual(5);
      for (const ex of w.exercises) {
        const def = EXERCISE_MAP[ex.exerciseId];
        expect(def).toBeDefined();
        expect(def.requiredEquipment.every((eq) => eq === 'bodyweight')).toBe(true);
        expect(def.movementPattern).not.toBe('mobility');
      }
    }
  });
});
