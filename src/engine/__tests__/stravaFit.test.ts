import { Decoder, Profile, Stream } from '@garmin/fitsdk';
import type { Types } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { EXERCISES, EXERCISE_MAP } from '../../data/exercises';
import type { ExerciseDef, Workout } from '../../types/workout';
import { encodeWorkoutToFitBase64, encodeWorkoutToFitBytes } from '../stravaFit';
import {
  CLASSIC_FIT_SUBTYPE_MAX,
  FIT_EXERCISE_CATEGORY,
  FOUNDRY_TO_FIT_EXERCISE,
  KEYWORD_RULES,
  PATTERN_FALLBACKS,
  resolveFitExercise,
} from '../stravaFitMapping';
import type { FitExerciseMapping } from '../stravaFitMapping';

function toEpochMs(dt: Types.DateTime | undefined): number {
  if (dt instanceof Date) return dt.getTime();
  if (typeof dt === 'number') return dt;
  throw new Error(`Expected Date or number DateTime, got ${String(dt)}`);
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

describe('Strava FIT strength encoding', () => {
  it('maps every built-in exercise, fallback, and keyword rule to classic FIT 20.x categories and subtypes', () => {
    const categories = Profile.types.exerciseCategory as Record<string, string>;

    const assertClassicFitMapping = (label: string, mapping: FitExerciseMapping) => {
      expect(
        mapping.category,
        `Non-classic FIT category ${mapping.category} for ${label}`
      ).toBeLessThanOrEqual(31);
      expect(mapping.category).not.toBe(FIT_EXERCISE_CATEGORY.unknown);

      const maxClassicSubtype = CLASSIC_FIT_SUBTYPE_MAX[mapping.category];
      expect(
        maxClassicSubtype,
        `Missing CLASSIC_FIT_SUBTYPE_MAX entry for category ${mapping.category} (${label})`
      ).toBeDefined();
      expect(
        mapping.categorySubtype,
        `Post-2021 subtype ${mapping.categorySubtype} > classic max ${maxClassicSubtype} for ${label}`
      ).toBeLessThanOrEqual(maxClassicSubtype);

      const categoryName = categories[String(mapping.category)];
      expect(categoryName, `Invalid FIT category ID ${mapping.category} for ${label}`).toBeDefined();

      const subtypeTable = (Profile.types as Record<string, Record<string, string>>)[
        `${categoryName}ExerciseName`
      ];
      expect(subtypeTable, `Missing subtype table for ${categoryName}`).toBeDefined();
      expect(
        subtypeTable[String(mapping.categorySubtype)],
        `Invalid subtype ${mapping.categorySubtype} in ${categoryName}ExerciseName for ${label}`
      ).toBeDefined();
    };

    for (const ex of EXERCISES) {
      const mapping = FOUNDRY_TO_FIT_EXERCISE[ex.id];
      expect(mapping, `Missing FOUNDRY_TO_FIT_EXERCISE entry for ${ex.id}`).toBeDefined();
      assertClassicFitMapping(`exercise:${ex.id}`, mapping);
    }

    for (const [pattern, mapping] of Object.entries(PATTERN_FALLBACKS)) {
      assertClassicFitMapping(`pattern:${pattern}`, mapping);
    }

    for (const rule of KEYWORD_RULES) {
      assertClassicFitMapping(`keyword:${rule.test.source}`, rule.mapping);
    }
  });

  it('resolves custom exercises via keyword heuristics, fallback IDs, and movementPattern fallbacks', () => {
    const customSquat: ExerciseDef = {
      id: 'custom_1',
      name: 'Safety Bar Box Squat',
      category: 'compound',
      movementPattern: 'squat',
      primaryMuscles: ['quads'],
      secondaryMuscles: ['glutes'],
      requiredEquipment: ['barbell'],
      loadType: 'barbell',
      runnerFriendly: true,
      formCue: 'Sit back',
    };
    const sqMap = resolveFitExercise(customSquat);
    expect(sqMap.category).toBe(28); // squat

    const customBackExt: ExerciseDef = {
      id: 'custom_back_extension_mxaj1pq0',
      name: 'Back Extension',
      category: 'isolation',
      movementPattern: 'squat',
      primaryMuscles: ['quads', 'back'],
      secondaryMuscles: [],
      requiredEquipment: ['machine'],
      loadType: 'bodyweight_plus',
      runnerFriendly: true,
      formCue: 'Hinge cleanly',
    };
    const backExtMap = resolveFitExercise(customBackExt);
    expect(backExtMap.category).toBe(13); // hyperextension
    expect(backExtMap.categorySubtype).toBe(28); // weightedStaticBackExtension

    const customStepUp: ExerciseDef = {
      id: 'custom_step_up_mx7ulhve',
      name: 'Step up',
      category: 'compound',
      movementPattern: 'squat',
      primaryMuscles: ['quads'],
      secondaryMuscles: [],
      requiredEquipment: ['dumbbell'],
      loadType: 'dumbbell',
      runnerFriendly: true,
      formCue: 'Drive through heel',
    };
    const stepUpMap = resolveFitExercise(customStepUp);
    expect(stepUpMap.category).toBe(28); // squat
    expect(stepUpMap.categorySubtype).toBe(66); // stepUp

    // Even if custom definition was deleted, normalized exerciseId resolves meaningfully
    const deletedCustomMap = resolveFitExercise(undefined, 'custom_back_extension_mxaj1pq0');
    expect(deletedCustomMap.category).toBe(13); // hyperextension
    expect(deletedCustomMap.categorySubtype).toBe(28);

    const customFallback: ExerciseDef = {
      id: 'custom_2',
      name: 'Mystery Posterior Maker',
      category: 'isolation',
      movementPattern: 'hinge',
      primaryMuscles: ['hamstrings'],
      secondaryMuscles: [],
      requiredEquipment: ['dumbbell'],
      loadType: 'dumbbell',
      runnerFriendly: true,
      formCue: 'Hinge cleanly',
    };
    const hingeMap = resolveFitExercise(customFallback);
    expect(hingeMap.category).toBe(8); // deadlift
    expect(hingeMap.categorySubtype).toBe(1); // barbellStraightLegDeadlift
  });

  it('returns null when workout has zero completed working sets', () => {
    const emptyWorkout: Workout = {
      id: 'w-empty',
      splitId: 'ppl',
      dayKey: 'push',
      title: 'Push',
      gymProfile: 'school',
      startedAt: '2026-12-01T17:00:00.000Z',
      completedAt: '2026-12-01T17:30:00.000Z',
      durationSec: 1800,
      totalVolume: 0,
      notes: '',
      cooldownCompleted: false,
      updatedAt: '2026-12-01T17:30:00.000Z',
      exercises: [
        {
          id: 'e1',
          exerciseId: 'bb_bench_press',
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 5,
          targetRepMax: 8,
          restSec: 150,
          effortRating: null,
          updatedAt: '2026-12-01T17:05:00.000Z',
          sets: [
            {
              id: 'w1',
              setIndex: 0,
              isWarmup: true,
              weight: 135,
              reps: 5,
              completed: true,
              isPr: false,
              completedAt: '2026-12-01T17:04:00.000Z',
              updatedAt: '2026-12-01T17:04:00.000Z',
            },
            {
              id: 's1',
              setIndex: 1,
              isWarmup: false,
              weight: 185,
              reps: 6,
              completed: false,
              isPr: false,
              completedAt: null,
              updatedAt: '2026-12-01T17:05:00.000Z',
            },
          ],
        },
      ],
    };

    expect(encodeWorkoutToFitBytes(emptyWorkout, EXERCISE_MAP, 'lbs')).toBeNull();
    expect(encodeWorkoutToFitBase64(emptyWorkout, EXERCISE_MAP, 'lbs')).toBeNull();
  });

  it('round-trips a lbs workout with warmups excluded, BW sets, weighted sets, and timed planks cleanly', () => {
    const workout: Workout = {
      id: 'w-lbs',
      splitId: 'runner',
      dayKey: 'full',
      title: 'Runner Strength',
      gymProfile: 'school',
      startedAt: '2026-12-01T17:00:00.000Z',
      completedAt: '2026-12-01T17:45:00.000Z',
      durationSec: 2700,
      totalVolume: 3330,
      notes: 'Solid lockout',
      cooldownCompleted: true,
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
          updatedAt: '2026-12-01T17:15:00.000Z',
          sets: [
            {
              id: 'wu1',
              setIndex: 0,
              isWarmup: true,
              weight: 95,
              reps: 8,
              completed: true,
              isPr: false,
              completedAt: '2026-12-01T17:04:00.000Z',
              updatedAt: '2026-12-01T17:04:00.000Z',
            },
            {
              id: 's1',
              setIndex: 1,
              isWarmup: false,
              weight: 185,
              reps: 6,
              completed: true,
              isPr: true,
              completedAt: '2026-12-01T17:09:00.000Z',
              updatedAt: '2026-12-01T17:09:00.000Z',
            },
            {
              id: 's2',
              setIndex: 2,
              isWarmup: false,
              weight: 185,
              reps: 6,
              completed: false,
              isPr: false,
              completedAt: null,
              updatedAt: '2026-12-01T17:12:00.000Z',
            },
          ],
        },
        {
          id: 'e2',
          exerciseId: 'pull_up',
          orderIndex: 1,
          supersetGroup: null,
          targetRepMin: 5,
          targetRepMax: 8,
          restSec: 150,
          effortRating: 'easy',
          updatedAt: '2026-12-01T17:25:00.000Z',
          sets: [
            {
              id: 's3',
              setIndex: 0,
              isWarmup: false,
              weight: 0,
              reps: 8,
              completed: true,
              isPr: false,
              completedAt: '2026-12-01T17:20:00.000Z',
              updatedAt: '2026-12-01T17:20:00.000Z',
            },
          ],
        },
        {
          id: 'e3',
          exerciseId: 'weighted_plank',
          orderIndex: 2,
          supersetGroup: null,
          targetRepMin: 45,
          targetRepMax: 60,
          restSec: 60,
          effortRating: 'target',
          updatedAt: '2026-12-01T17:40:00.000Z',
          sets: [
            {
              id: 's4',
              setIndex: 0,
              isWarmup: false,
              weight: 25,
              reps: 45,
              completed: true,
              isPr: false,
              completedAt: '2026-12-01T17:38:00.000Z',
              updatedAt: '2026-12-01T17:38:00.000Z',
            },
          ],
        },
      ],
    };

    const b64 = encodeWorkoutToFitBase64(workout, EXERCISE_MAP, 'lbs');
    expect(b64).toBeTruthy();

    const bytes = decodeBase64ToBytes(b64!);
    const decoder = new Decoder(Stream.fromByteArray(bytes));
    expect(decoder.isFIT()).toBe(true);
    expect(decoder.checkIntegrity()).toBe(true);

    const { messages, errors } = decoder.read();
    expect(errors).toEqual([]);
    expect(messages.fileIdMesgs?.[0]?.type).toBe('activity');
    expect(messages.sessionMesgs?.[0]?.sport).toBe('training');
    expect(messages.sessionMesgs?.[0]?.subSport).toBe('strengthTraining');
    expect(messages.lapMesgs).toHaveLength(1);
    expect(messages.activityMesgs).toHaveLength(1);
    expect(messages.eventMesgs?.length).toBeGreaterThanOrEqual(2);
    expect(messages.exerciseTitleMesgs).toHaveLength(3);

    // Warmup + incomplete set excluded -> 3 completed working sets
    expect(messages.setMesgs).toHaveLength(3);

    const [benchSet, pullUpSet, plankSet] = messages.setMesgs!;
    expect(benchSet.category).toEqual(['benchPress']);
    expect(benchSet.categorySubtype).toEqual([1]);
    expect(benchSet.repetitions).toBe(6);
    expect(benchSet.weightDisplayUnit).toBe('pound');
    // 185 lbs = 83.9146 kg -> rounded to nearest 1/16 kg = 83.9375
    expect(benchSet.weight).toBeCloseTo(83.9375, 3);

    // Bodyweight weight=0 should be omitted rather than encoded as 0
    expect(pullUpSet.category).toEqual(['pullUp']);
    expect(pullUpSet.repetitions).toBe(8);
    expect(pullUpSet.weight).toBeUndefined();

    // Timed plank: reps treated as hold duration in seconds
    expect(plankSet.category).toEqual(['plank']);
    expect(plankSet.repetitions).toBe(1);
    expect(plankSet.duration).toBe(45);
    expect(plankSet.weightDisplayUnit).toBe('pound');

    // Verify strictly monotonic timestamps across all sets
    for (let i = 0; i < messages.setMesgs!.length; i++) {
      const s = messages.setMesgs![i];
      const startMs = toEpochMs(s.startTime);
      const endMs = toEpochMs(s.timestamp);
      expect(startMs).toBeLessThan(endMs);
      if (i > 0) {
        const prevEndMs = toEpochMs(messages.setMesgs![i - 1].timestamp);
        expect(startMs).toBeGreaterThan(prevEndMs);
      }
    }
  });

  it('handles kg units and retroactive workouts without completedAt timestamps cleanly', () => {
    const workout: Workout = {
      id: 'w-kg-retro',
      splitId: 'upper_lower',
      dayKey: 'lower',
      title: 'Lower Day',
      gymProfile: 'commercial',
      startedAt: '2026-12-01T12:00:00.000Z',
      completedAt: null,
      durationSec: 2400,
      totalVolume: 2000,
      notes: '',
      cooldownCompleted: false,
      updatedAt: '2026-12-01T12:40:00.000Z',
      exercises: [
        {
          id: 'e1',
          exerciseId: 'bb_back_squat',
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 5,
          targetRepMax: 8,
          restSec: 150,
          effortRating: 'target',
          updatedAt: '2026-12-01T12:20:00.000Z',
          sets: [
            {
              id: 's1',
              setIndex: 0,
              isWarmup: false,
              weight: 100,
              reps: 5,
              completed: true,
              isPr: false,
              completedAt: null,
              updatedAt: '2026-12-01T12:20:00.000Z',
            },
            {
              id: 's2',
              setIndex: 1,
              isWarmup: false,
              weight: 100,
              reps: 5,
              completed: true,
              isPr: false,
              completedAt: null,
              updatedAt: '2026-12-01T12:20:00.000Z',
            },
          ],
        },
      ],
    };

    const bytes = encodeWorkoutToFitBytes(workout, EXERCISE_MAP, 'kg');
    expect(bytes).not.toBeNull();

    const decoder = new Decoder(Stream.fromByteArray(bytes!));
    expect(decoder.isFIT()).toBe(true);
    expect(decoder.checkIntegrity()).toBe(true);

    const { messages, errors } = decoder.read();
    expect(errors).toEqual([]);
    expect(messages.setMesgs).toHaveLength(2);
    expect(messages.setMesgs![0].weight).toBe(100);
    expect(messages.setMesgs![0].weightDisplayUnit).toBe('kilogram');
    expect(
      toEpochMs(messages.setMesgs![1].startTime)
    ).toBeGreaterThan(toEpochMs(messages.setMesgs![0].timestamp));
  });

  it('encodes Stretching & Mobility workouts using flexibilityTraining subSport and hold durations', () => {
    const workout: Workout = {
      id: 'w-mob-fit',
      splitId: 'ppl',
      dayKey: 'mobility',
      title: 'Stretching & Mobility',
      gymProfile: 'school',
      startedAt: '2026-12-03T07:00:00.000Z',
      completedAt: '2026-12-03T07:15:00.000Z',
      durationSec: 900,
      totalVolume: 0,
      notes: '',
      cooldownCompleted: false,
      updatedAt: '2026-12-03T07:15:00.000Z',
      exercises: [
        {
          id: 'm1',
          exerciseId: 'mob_couch_stretch',
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 45,
          targetRepMax: 60,
          restSec: 20,
          effortRating: 'easy',
          updatedAt: '2026-12-03T07:05:00.000Z',
          sets: [
            {
              id: 's1',
              setIndex: 0,
              isWarmup: false,
              weight: 0,
              reps: 45,
              completed: true,
              isPr: false,
              completedAt: '2026-12-03T07:02:00.000Z',
              updatedAt: '2026-12-03T07:02:00.000Z',
            },
          ],
        },
      ],
    };

    const bytes = encodeWorkoutToFitBytes(workout, EXERCISE_MAP, 'lbs');
    expect(bytes).not.toBeNull();

    const decoder = new Decoder(Stream.fromByteArray(bytes!));
    expect(decoder.isFIT()).toBe(true);
    expect(decoder.checkIntegrity()).toBe(true);
    const { messages, errors } = decoder.read();
    expect(errors).toEqual([]);
    expect(messages.sessionMesgs?.[0]?.subSport).toBe('flexibilityTraining');
    expect(messages.setMesgs?.[0]?.category).toEqual(['warmUp']);
    expect(messages.setMesgs?.[0]?.duration).toBe(45);
  });
});
