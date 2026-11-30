import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import { COMMERCIAL_GYM_EQUIPMENT, DEFAULT_SETTINGS } from '../../data/splits';
import type { SplitId, UserSettings } from '../../types/workout';
import { generateWorkout, getSwapCandidates } from '../generator';

describe('workout generator', () => {
  it('excludes machine and cable exercises in default School Gym profile', () => {
    const splits: SplitId[] = ['ppl', 'runner', 'huberman', 'upper_lower', 'full_body', 'custom'];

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
});
