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
  applyWorkoutExerciseTargetOverride,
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

  it('supports defaultLineupMode repeat vs shuffle including Shuffle override and equipment fallback', () => {
    const baseWorkout = generateWorkout({
      splitId: 'ppl',
      dayKey: 'push',
      settings: {
        ...DEFAULT_SETTINGS,
        activeGymProfile: 'commercial',
        equipment: { ...COMMERCIAL_GYM_EQUIPMENT },
        liftsPerWorkout: 5,
      },
      completedWorkouts: [],
      preferences: {},
    });

    const prevExerciseIds = [
      'db_incline_press',
      'bb_ohp',
      'cable_chest_fly',
      'cable_lateral_raise',
      'cable_tricep_pushdown',
    ];
    const completedPush = {
      ...baseWorkout,
      id: 'prev-push-1',
      completedAt: new Date(Date.now() - 4 * 86400_000).toISOString(),
      exercises: prevExerciseIds.map((exId, idx) => ({
        ...baseWorkout.exercises[idx],
        id: `prev-ex-${idx}`,
        exerciseId: exId,
        orderIndex: idx,
        supersetGroup: idx === 2 || idx === 3 ? 'B' : null,
        sets: baseWorkout.exercises[idx].sets.map((s) => ({
          ...s,
          weight: s.isWarmup ? 65 : 115,
          reps: 8,
          completed: true,
          completedAt: new Date(Date.now() - 4 * 86400_000).toISOString(),
        })),
      })),
    };

    const repeatSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      activeGymProfile: 'commercial',
      equipment: { ...COMMERCIAL_GYM_EQUIPMENT },
      liftsPerWorkout: 5,
      defaultLineupMode: 'repeat',
    };

    // 1. Repeat mode with variationSeed=0 repeats exact order + superset pairing with fresh sets
    const repeated = generateWorkout({
      splitId: 'ppl',
      dayKey: 'push',
      settings: repeatSettings,
      completedWorkouts: [completedPush],
      preferences: {},
      variationSeed: 0,
    });
    expect(repeated.exercises.map((e) => e.exerciseId)).toEqual(prevExerciseIds);
    expect(repeated.exercises[2].supersetGroup).toBe('B');
    expect(repeated.exercises[3].supersetGroup).toBe('B');
    expect(repeated.exercises.every((e) => e.sets.every((s) => !s.completed))).toBe(true);

    // 2. Clicking Shuffle (variationSeed > 0) rotates away from last week even in Repeat mode
    const shuffledFromRepeat = generateWorkout({
      splitId: 'ppl',
      dayKey: 'push',
      settings: repeatSettings,
      completedWorkouts: [completedPush],
      preferences: {},
      variationSeed: 1,
    });
    expect(shuffledFromRepeat.exercises.map((e) => e.exerciseId)).not.toEqual(prevExerciseIds);

    // 3. Equipment drop in Repeat mode filters out unavailable lifts, clears orphaned supersets, and backfills
    const homeMixed = {
      ...completedPush,
      id: 'prev-push-mixed',
      exercises: [
        { ...completedPush.exercises[0], exerciseId: 'db_incline_press', supersetGroup: null },
        { ...completedPush.exercises[1], exerciseId: 'bb_ohp', supersetGroup: null },
        { ...completedPush.exercises[2], exerciseId: 'db_lateral_raise', supersetGroup: 'B' },
        { ...completedPush.exercises[3], exerciseId: 'cable_tricep_pushdown', supersetGroup: 'B' },
        { ...completedPush.exercises[4], exerciseId: 'weighted_pushup', supersetGroup: null },
      ],
    };
    const homeRepeat = generateWorkout({
      splitId: 'ppl',
      dayKey: 'push',
      settings: {
        ...repeatSettings,
        activeGymProfile: 'home',
        equipment: HOME_GYM_EQUIPMENT,
      },
      completedWorkouts: [homeMixed],
      preferences: {},
      variationSeed: 0,
    });
    expect(homeRepeat.exercises.length).toBe(5);
    expect(homeRepeat.exercises.some((ex) => ex.exerciseId === 'db_lateral_raise')).toBe(true);
    expect(homeRepeat.exercises.some((ex) => ex.exerciseId === 'bb_ohp')).toBe(false);
    expect(
      homeRepeat.exercises.find((ex) => ex.exerciseId === 'db_lateral_raise')?.supersetGroup
    ).toBeNull();

    // And full equipment drop to zero-equipment falls back cleanly to Body Weight Push lifts
    const travelRepeat = generateWorkout({
      splitId: 'ppl',
      dayKey: 'push',
      settings: {
        ...repeatSettings,
        activeGymProfile: 'bodyweight',
        equipment: BODYWEIGHT_GYM_EQUIPMENT,
      },
      completedWorkouts: [completedPush],
      preferences: {},
      variationSeed: 0,
    });
    expect(travelRepeat.exercises.length).toBe(5);
    for (const ex of travelRepeat.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      expect(def.requiredEquipment.every((eq) => eq === 'bodyweight')).toBe(true);
    }

    // 4. Default 'shuffle' mode avoids repeating exact prior lineup when unpinned
    const shuffleDefault = generateWorkout({
      splitId: 'ppl',
      dayKey: 'push',
      settings: {
        ...repeatSettings,
        defaultLineupMode: 'shuffle',
      },
      completedWorkouts: [completedPush],
      preferences: {},
      variationSeed: 0,
    });
    expect(shuffleDefault.exercises.map((e) => e.exerciseId)).not.toEqual(prevExerciseIds);
  });

  it('defaults isolation lifts to 2 sets while keeping compound lifts configurable and supporting isolationSetsPerLift', () => {
    const defaultLegs = generateWorkout({
      splitId: 'ppl',
      dayKey: 'legs',
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [],
      preferences: {},
    });

    const compounds = defaultLegs.exercises.filter(
      (ex) => EXERCISE_MAP[ex.exerciseId]?.category === 'compound'
    );
    const isolations = defaultLegs.exercises.filter(
      (ex) => EXERCISE_MAP[ex.exerciseId]?.category === 'isolation'
    );
    expect(compounds.length).toBeGreaterThan(0);
    expect(isolations.length).toBeGreaterThan(0);
    for (const ex of compounds) {
      expect(ex.sets.filter((s) => !s.isWarmup)).toHaveLength(3);
    }
    for (const ex of isolations) {
      expect(ex.sets.filter((s) => !s.isWarmup)).toHaveLength(2);
    }

    const customLegs = generateWorkout({
      splitId: 'ppl',
      dayKey: 'legs',
      settings: {
        ...DEFAULT_SETTINGS,
        setsPerLift: 4,
        isolationSetsPerLift: 3,
      },
      completedWorkouts: [],
      preferences: {},
    });
    for (const ex of customLegs.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      const workingCount = ex.sets.filter((s) => !s.isWarmup).length;
      expect(workingCount).toBe(def.category === 'isolation' ? 3 : 4);
    }
  });

  it('targets least-ready muscles dynamically for Stretching & Mobility based on recent workouts and runs', () => {
    const fixedNow = Date.parse('2026-12-08T16:00:00Z');
    const twoHoursAgo = new Date(fixedNow - 2 * 3600_000).toISOString();

    const makeCompletedSession = (
      id: string,
      dayKey: string,
      exerciseSets: Array<{ exerciseId: string; setCount: number }>
    ) => ({
      id,
      splitId: 'ppl' as const,
      dayKey,
      title: dayKey,
      gymProfile: 'school' as const,
      startedAt: twoHoursAgo,
      completedAt: twoHoursAgo,
      durationSec: 2400,
      totalVolume: 5000,
      notes: '',
      cooldownCompleted: false,
      updatedAt: twoHoursAgo,
      exercises: exerciseSets.map((item, idx) => ({
        id: `${id}-ex-${idx}`,
        exerciseId: item.exerciseId,
        orderIndex: idx,
        supersetGroup: null,
        targetRepMin: 8,
        targetRepMax: 12,
        restSec: 90,
        effortRating: 'hard' as const,
        updatedAt: twoHoursAgo,
        sets: Array.from({ length: item.setCount }, (_, sIdx) => ({
          id: `${id}-s-${idx}-${sIdx}`,
          setIndex: sIdx,
          isWarmup: false,
          weight: 100,
          reps: 8,
          completed: true,
          isPr: false,
          completedAt: twoHoursAgo,
          updatedAt: twoHoursAgo,
        })),
      })),
    });

    // 1. Heavy lower-body session + Strava run focuses mobility on all 6 lower-body drills
    const legsWorkout = makeCompletedSession('w-legs-fatigue', 'legs', [
      { exerciseId: 'bb_back_squat', setCount: 4 },
      { exerciseId: 'bb_rdl', setCount: 3 },
      { exerciseId: 'standing_bb_calf_raise', setCount: 3 },
    ]);
    const recentRun = {
      id: 7701,
      name: 'Threshold 8K',
      sportType: 'Run',
      startDate: twoHoursAgo,
      distanceMeters: 8000,
      movingTimeSec: 2100,
      elapsedTimeSec: 2120,
      elevationGainMeters: 40,
      sufferScore: 105,
      averageHeartrate: 168,
      workoutType: null,
    };
    const lowerMobility = generateWorkout({
      splitId: 'ppl',
      dayKey: MOBILITY_DAY_KEY,
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [legsWorkout],
      preferences: {},
      stravaRuns: [recentRun],
      nowMs: fixedNow,
    });
    expect(lowerMobility.exercises).toHaveLength(6);
    const lowerIds = lowerMobility.exercises.map((e) => e.exerciseId);
    expect(lowerIds).toEqual(
      expect.arrayContaining([
        'mob_90_90_hip',
        'mob_worlds_greatest',
        'mob_couch_stretch',
        'mob_hamstring_floss',
        'mob_pigeon_pose',
        'mob_ankle_wall_mob',
      ])
    );
    expect(lowerMobility.exercises[0].progressionNote).toMatch(/Targets .*%/);

    // 2. Heavy push/upper session ranks upper-body drills ahead of lower-body drills
    const pushWorkout = makeCompletedSession('w-push-fatigue', 'push', [
      { exerciseId: 'bb_bench_press', setCount: 4 },
      { exerciseId: 'bb_ohp', setCount: 3 },
      { exerciseId: 'band_tricep_pushdown', setCount: 3 },
    ]);
    const upperMobility = generateWorkout({
      splitId: 'ppl',
      dayKey: MOBILITY_DAY_KEY,
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [pushWorkout],
      preferences: {},
      nowMs: fixedNow,
    });
    const upperTop4 = upperMobility.exercises.slice(0, 4).map((e) => e.exerciseId);
    expect(upperTop4).toEqual(
      expect.arrayContaining([
        'mob_doorway_pec_stretch',
        'mob_thoracic_open_book',
        'mob_dead_hang_decompress',
        'mob_cat_cow_child',
      ])
    );

    // 3. Repeat mode still adapts dynamically when muscles are fatigued
    const previousLowerMobility = makeCompletedSession('w-prev-mob', MOBILITY_DAY_KEY, [
      { exerciseId: 'mob_90_90_hip', setCount: 2 },
      { exerciseId: 'mob_couch_stretch', setCount: 2 },
    ]);
    const repeatAdaptive = generateWorkout({
      splitId: 'ppl',
      dayKey: MOBILITY_DAY_KEY,
      settings: { ...DEFAULT_SETTINGS, defaultLineupMode: 'repeat' },
      completedWorkouts: [previousLowerMobility, pushWorkout],
      preferences: {},
      nowMs: fixedNow,
    });
    expect(
      repeatAdaptive.exercises.some((e) => e.exerciseId === 'mob_doorway_pec_stretch')
    ).toBe(true);

    // 4. Pinned mobility drill stays included and shuffle keeps fatigued drills prioritized
    const withPin = generateWorkout({
      splitId: 'ppl',
      dayKey: MOBILITY_DAY_KEY,
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [pushWorkout],
      preferences: {
        mob_ankle_wall_mob: {
          exerciseId: 'mob_ankle_wall_mob',
          pinned: true,
          excluded: false,
          personalNote: '',
          updatedAt: twoHoursAgo,
        },
      },
      variationSeed: 1,
      nowMs: fixedNow,
    });
    expect(withPin.exercises[0].exerciseId).toBe('mob_ankle_wall_mob');
    expect(
      withPin.exercises.some((e) => e.exerciseId === 'mob_doorway_pec_stretch')
    ).toBe(true);

    // 5. Rested state uses balanced hold guidance
    const restedMobility = generateWorkout({
      splitId: 'ppl',
      dayKey: MOBILITY_DAY_KEY,
      settings: DEFAULT_SETTINGS,
      completedWorkouts: [],
      preferences: {},
      nowMs: fixedNow,
    });
    expect(restedMobility.exercises).toHaveLength(6);
    expect(restedMobility.exercises[0].progressionNote).toBe(
      'Hold 45–60s · slow nasal breathing'
    );
  });

  it('overrides target weight & reps on preview workouts and recalculates opener warmups', () => {
    const w = generateWorkout({
      splitId: 'ppl',
      dayKey: 'legs',
      settings: { ...DEFAULT_SETTINGS, autoWarmups: true },
      completedWorkouts: [],
      preferences: {},
    });
    const opener = w.exercises[0];
    expect(opener.sets.some((s) => s.isWarmup)).toBe(true);

    const updated = applyWorkoutExerciseTargetOverride({
      workout: w,
      exRowId: opener.id,
      weight: 240,
      reps: 10,
      exerciseMap: EXERCISE_MAP,
      settings: { ...DEFAULT_SETTINGS, autoWarmups: true },
    });
    const updatedOpener = updated.exercises[0];
    const working = updatedOpener.sets.filter((s) => !s.isWarmup);
    const warmups = updatedOpener.sets.filter((s) => s.isWarmup);

    expect(working.every((s) => s.weight === 240 && s.reps === 10)).toBe(true);
    expect(updatedOpener.targetRepMax).toBe(10);
    expect(warmups.length).toBeGreaterThanOrEqual(2);
    expect(warmups[0].weight).toBe(120);
    expect(warmups[1].weight).toBe(180);
    expect(updatedOpener.sets.map((s) => s.setIndex)).toEqual(
      updatedOpener.sets.map((_, i) => i)
    );
  });
});
