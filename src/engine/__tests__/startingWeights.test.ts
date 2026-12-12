import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import { DEFAULT_SETTINGS } from '../../data/splits';
import { loadSettings, saveSettings } from '../../lib/storage';
import type { UserSettings, Workout } from '../../types/workout';
import { suggestExerciseTargets } from '../progression';
import {
  estimateStartingWeights,
  estimateStartingWeightsFromBigThree,
  getEstimatedStartingWeightForExercise,
  type ExperienceLevel,
} from '../startingWeights';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('privacy-first starting weight estimator', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('scales starting baselines monotonically by experience and respects gender factors in lbs and kg', () => {
    const levels: ExperienceLevel[] = ['beginner', 'novice', 'intermediate', 'advanced'];
    const maleResults = levels.map((experience) =>
      estimateStartingWeights({
        gender: 'male',
        heightInches: 70,
        bodyWeight: 175,
        units: 'lbs',
        experience,
      })
    );

    for (let i = 1; i < maleResults.length; i++) {
      expect(maleResults[i].barbellLower).toBeGreaterThan(maleResults[i - 1].barbellLower);
      expect(maleResults[i].barbellUpperPush).toBeGreaterThan(
        maleResults[i - 1].barbellUpperPush
      );
      expect(maleResults[i].dumbbellCompound).toBeGreaterThan(
        maleResults[i - 1].dumbbellCompound
      );
    }

    const femaleInt = estimateStartingWeights({
      gender: 'female',
      heightInches: 65,
      bodyWeight: 135,
      units: 'lbs',
      experience: 'intermediate',
    });
    const unspecInt = estimateStartingWeights({
      gender: 'unspecified',
      heightInches: 67,
      bodyWeight: 155,
      units: 'lbs',
      experience: 'intermediate',
    });
    expect(femaleInt.barbellLower).toBeGreaterThanOrEqual(45);
    expect(femaleInt.barbellUpperPush).toBeGreaterThanOrEqual(45);
    expect(unspecInt.barbellLower).toBeGreaterThan(femaleInt.barbellLower);

    // Light beginner in kg never dips below 20 kg empty bar or 2 kg dumbbells
    const lightKg = estimateStartingWeights({
      gender: 'female',
      heightInches: 62,
      bodyWeight: 52,
      units: 'kg',
      experience: 'beginner',
    });
    expect(lightKg.barbellLower).toBeGreaterThanOrEqual(20);
    expect(lightKg.barbellUpperPush).toBeGreaterThanOrEqual(20);
    expect(lightKg.dumbbellIsolation).toBeGreaterThanOrEqual(2);
  });

  it('applies BMI lean-mass safety taper for heavy bodyweights and respects maxDumbbellWeight cap', () => {
    const heavy = estimateStartingWeights({
      gender: 'male',
      heightInches: 69,
      bodyWeight: 320,
      units: 'lbs',
      experience: 'beginner',
    });
    // Taper prevents extreme barbell loads for heavy beginners
    expect(heavy.barbellLower).toBeLessThan(180);

    const cappedSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      maxDumbbellWeight: 40,
      startingWeights: {
        barbellLower: 225,
        barbellUpperPush: 165,
        barbellUpperPull: 155,
        dumbbellCompound: 65,
        dumbbellIsolation: 35,
        machineBase: 140,
      },
    };
    expect(
      getEstimatedStartingWeightForExercise(
        EXERCISE_MAP['db_bench_press'],
        cappedSettings.startingWeights!,
        cappedSettings
      )
    ).toBe(40);
  });

  it('uses startingWeights only for first-session defaults and lets logged history take over afterward', () => {
    const customSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      startingWeights: estimateStartingWeights({
        gender: 'male',
        heightInches: 70,
        bodyWeight: 180,
        units: 'lbs',
        experience: 'intermediate',
      }),
    };

    const benchSuggestion = suggestExerciseTargets(
      EXERCISE_MAP['bb_bench_press'],
      [],
      customSettings
    );
    const ohpSuggestion = suggestExerciseTargets(
      EXERCISE_MAP['bb_ohp'],
      [],
      customSettings
    );
    const pullUpSuggestion = suggestExerciseTargets(
      EXERCISE_MAP['pull_up'],
      [],
      customSettings
    );
    const curlSuggestion = suggestExerciseTargets(
      EXERCISE_MAP['bb_curl'],
      [],
      customSettings
    );

    expect(benchSuggestion.suggestedWeight).toBeGreaterThan(100);
    expect(ohpSuggestion.suggestedWeight).toBeLessThan(benchSuggestion.suggestedWeight);
    expect(curlSuggestion.suggestedWeight).toBeGreaterThanOrEqual(45);
    expect(pullUpSuggestion.suggestedWeight).toBe(0);

    // Once real workout history exists, progression uses logged weight instead of estimate
    const loggedHistory: Workout[] = [
      {
        id: 'w-logged',
        splitId: 'ppl',
        dayKey: 'push',
        title: 'Push',
        gymProfile: 'school',
        startedAt: '2026-12-01T17:00:00.000Z',
        completedAt: '2026-12-01T17:45:00.000Z',
        durationSec: 2700,
        totalVolume: 2000,
        notes: '',
        cooldownCompleted: false,
        updatedAt: '2026-12-01T17:45:00.000Z',
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bb_bench_press',
            orderIndex: 0,
            supersetGroup: null,
            targetRepMin: 5,
            targetRepMax: 8,
            restSec: 150,
            effortRating: 'target',
            updatedAt: '2026-12-01T17:45:00.000Z',
            sets: [
              {
                id: 's1',
                setIndex: 0,
                isWarmup: false,
                weight: 215,
                reps: 6,
                completed: true,
                isPr: false,
                completedAt: '2026-12-01T17:15:00.000Z',
                updatedAt: '2026-12-01T17:15:00.000Z',
              },
            ],
          },
        ],
      },
    ];

    const postLogBench = suggestExerciseTargets(
      EXERCISE_MAP['bb_bench_press'],
      loggedHistory,
      customSettings
    );
    expect(postLogBench.suggestedWeight).toBe(215);
  });

  it('persists only non-identifying weight baselines in settings without storing demographic fields', () => {
    const baselines = estimateStartingWeights({
      gender: 'female',
      heightInches: 66,
      bodyWeight: 140,
      units: 'lbs',
      experience: 'novice',
    });

    const settingsToSave: UserSettings = {
      ...DEFAULT_SETTINGS,
      startingWeights: baselines,
      updatedAt: new Date().toISOString(),
    };
    saveSettings(settingsToSave);

    const raw = localStorage.getItem('foundry_settings_v1') ?? '';
    expect(raw).not.toContain('gender');
    expect(raw).not.toContain('heightInches');
    expect(raw).not.toContain('bodyWeight');
    expect(raw).not.toContain('experience');

    const loaded = loadSettings();
    expect(loaded.startingWeights).toEqual(baselines);
  });

  it('estimates full baselines from Advanced Mode Big 3 weights and honors direct exerciseOverrides', () => {
    expect(
      estimateStartingWeightsFromBigThree({
        benchPress: null,
        backSquat: null,
        deadlift: null,
        units: 'lbs',
      })
    ).toBeNull();

    const fullLbs = estimateStartingWeightsFromBigThree({
      benchPress: 185,
      backSquat: 255,
      deadlift: 315,
      units: 'lbs',
    })!;
    expect(fullLbs.barbellUpperPush).toBe(185);
    expect(fullLbs.barbellLower).toBe(255);
    expect(fullLbs.exerciseOverrides).toEqual({
      bb_bench_press: 185,
      bb_back_squat: 255,
      bb_conventional_dl: 315,
    });

    // Partial entry (only bench press in kg) still infers squat/pull/DB/machine
    const benchOnlyKg = estimateStartingWeightsFromBigThree({
      benchPress: 80,
      backSquat: null,
      deadlift: null,
      units: 'kg',
    })!;
    expect(benchOnlyKg.barbellUpperPush).toBe(80);
    expect(benchOnlyKg.barbellLower).toBeGreaterThan(benchOnlyKg.barbellUpperPush);
    expect(benchOnlyKg.dumbbellCompound).toBeGreaterThanOrEqual(2);

    const advancedSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      units: 'lbs',
      startingWeights: {
        ...fullLbs,
        exerciseOverrides: {
          ...fullLbs.exerciseOverrides,
          bb_ohp: 115,
        },
      },
    };
    expect(
      getEstimatedStartingWeightForExercise(
        EXERCISE_MAP['bb_conventional_dl'],
        advancedSettings.startingWeights!,
        advancedSettings
      )
    ).toBe(315);
    expect(
      getEstimatedStartingWeightForExercise(
        EXERCISE_MAP['bb_ohp'],
        advancedSettings.startingWeights!,
        advancedSettings
      )
    ).toBe(115);
  });
});
