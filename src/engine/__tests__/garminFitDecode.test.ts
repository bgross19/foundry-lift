import { Encoder, Profile } from '@garmin/fitsdk';
import type { FileIdMesg, SessionMesg } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { buildExerciseMap } from '../../data/exercises';
import type { Workout } from '../../types/workout';
import {
  decodeGarminStrengthFitToWorkout,
  detectInterleavedSupersetGroups,
  deterministicUuid,
  inferStrengthWorkoutClassification,
  markLeadingWarmupSets,
  resolveFoundryExerciseIdFromFit,
} from '../garminFitDecode';
import { encodeWorkoutToFitBytes } from '../stravaFit';

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const SAMPLE_WORKOUT: Workout = {
  id: '00000000-0000-4000-8000-000000000001',
  splitId: 'ppl',
  dayKey: 'push',
  title: 'Garmin Upper Strength',
  gymProfile: 'commercial',
  startedAt: '2026-12-28T15:00:00Z',
  completedAt: '2026-12-28T15:45:00Z',
  durationSec: 2700,
  totalVolume: 0,
  notes: '',
  cooldownCompleted: false,
  exercises: [
    {
      id: 'ex-1',
      exerciseId: 'bb_bench_press',
      orderIndex: 0,
      supersetGroup: null,
      targetRepMin: 5,
      targetRepMax: 8,
      restSec: 150,
      effortRating: null,
      updatedAt: '2026-12-28T15:45:00Z',
      sets: [
        {
          id: 's-1',
          setIndex: 0,
          isWarmup: true,
          weight: 95,
          reps: 5,
          completed: true,
          isPr: false,
          completedAt: '2026-12-28T15:03:00Z',
          updatedAt: '2026-12-28T15:03:00Z',
        },
        {
          id: 's-2',
          setIndex: 1,
          isWarmup: false,
          weight: 185,
          reps: 8,
          completed: true,
          isPr: false,
          completedAt: '2026-12-28T15:08:00Z',
          updatedAt: '2026-12-28T15:08:00Z',
        },
        {
          id: 's-3',
          setIndex: 2,
          isWarmup: false,
          weight: 185,
          reps: 7,
          completed: true,
          isPr: false,
          completedAt: '2026-12-28T15:12:00Z',
          updatedAt: '2026-12-28T15:12:00Z',
        },
      ],
    },
    {
      id: 'ex-2',
      exerciseId: 'machine_row',
      orderIndex: 1,
      supersetGroup: null,
      targetRepMin: 8,
      targetRepMax: 12,
      restSec: 90,
      effortRating: null,
      updatedAt: '2026-12-28T15:45:00Z',
      sets: [
        {
          id: 's-4',
          setIndex: 0,
          isWarmup: false,
          weight: 120,
          reps: 10,
          completed: true,
          isPr: false,
          completedAt: '2026-12-28T15:20:00Z',
          updatedAt: '2026-12-28T15:20:00Z',
        },
      ],
    },
    {
      id: 'ex-3',
      exerciseId: 'weighted_plank',
      orderIndex: 2,
      supersetGroup: null,
      targetRepMin: 45,
      targetRepMax: 60,
      restSec: 60,
      effortRating: null,
      updatedAt: '2026-12-28T15:45:00Z',
      sets: [
        {
          id: 's-5',
          setIndex: 0,
          isWarmup: false,
          weight: 25,
          reps: 45,
          completed: true,
          isPr: false,
          completedAt: '2026-12-28T15:35:00Z',
          updatedAt: '2026-12-28T15:35:00Z',
        },
      ],
    },
  ],
  updatedAt: '2026-12-28T15:45:00Z',
};

describe('garminFitDecode', () => {
  it('generates stable valid RFC-4122 v4 deterministic UUIDs', () => {
    const a = deterministicUuid('foundry:garmin-workout:user-1:987654321');
    const b = deterministicUuid('foundry:garmin-workout:user-1:987654321');
    const c = deterministicUuid('foundry:garmin-workout:user-1:987654322');

    expect(a).toMatch(UUID_V4_RE);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('round-trips a Foundry strength workout through FIT encode -> decode in lbs and kg', () => {
    const exerciseMap = buildExerciseMap([]);
    const bytes = encodeWorkoutToFitBytes(SAMPLE_WORKOUT, exerciseMap, 'lbs');
    expect(bytes).not.toBeNull();

    // Without prescribed snapshot, shared FIT pair (row:18) resolves to canonical seated_cable_row
    const decodedLbs = decodeGarminStrengthFitToWorkout(bytes!, {
      userId: 'user-abc',
      garminActivityId: '123456789',
      units: 'lbs',
    });
    expect(decodedLbs).not.toBeNull();
    expect(decodedLbs!.id).toMatch(UUID_V4_RE);
    expect(decodedLbs!.exercises.map((e) => e.exerciseId)).toEqual([
      'bb_bench_press',
      'seated_cable_row',
      'weighted_plank',
    ]);
    expect(decodedLbs!.exercises[0].id).toMatch(UUID_V4_RE);
    expect(decodedLbs!.exercises[0].sets[0].id).toMatch(UUID_V4_RE);
    expect(decodedLbs!.exercises[0].sets).toHaveLength(2);
    expect(decodedLbs!.exercises[0].sets[0].weight).toBe(185);
    expect(decodedLbs!.exercises[0].sets[0].reps).toBe(8);
    expect(decodedLbs!.exercises[0].sets[1].weight).toBe(185);
    expect(decodedLbs!.exercises[0].sets[1].reps).toBe(7);
    expect(decodedLbs!.exercises[1].sets[0].weight).toBe(120);
    expect(decodedLbs!.exercises[1].sets[0].reps).toBe(10);
    expect(decodedLbs!.exercises[2].sets[0].weight).toBe(25);
    expect(decodedLbs!.exercises[2].sets[0].reps).toBe(45);
    expect(decodedLbs!.totalVolume).toBe(185 * 8 + 185 * 7 + 120 * 10 + 25 * 45);
    expect(decodedLbs!.notes).toContain('Synced from Garmin Watch');

    // With prescribed snapshot, machine_row disambiguates cleanly over seated_cable_row
    const decodedWithPlan = decodeGarminStrengthFitToWorkout(bytes!, {
      userId: 'user-abc',
      garminActivityId: '123456789',
      units: 'lbs',
      prescribedSnapshot: SAMPLE_WORKOUT,
    });
    expect(decodedWithPlan!.exercises.map((e) => e.exerciseId)).toEqual([
      'bb_bench_press',
      'machine_row',
      'weighted_plank',
    ]);
    expect(decodedWithPlan!.title).toBe('Garmin Upper Strength');

    // Decode same FIT bytes in kg
    const decodedKg = decodeGarminStrengthFitToWorkout(bytes!, {
      userId: 'user-abc',
      garminActivityId: '123456789',
      units: 'kg',
    });
    expect(decodedKg!.exercises[0].sets[0].weight).toBeCloseTo(84, 0);
  });

  it('resolves SCREAMING_SNAKE categories and returns fallback when unknown', () => {
    expect(
      resolveFoundryExerciseIdFromFit({
        category: 'BENCH_PRESS',
        categorySubtype: 1,
      })
    ).toBe('bb_bench_press');
    expect(
      resolveFoundryExerciseIdFromFit({
        category: 'UNKNOWN_CATEGORY',
      })
    ).toBe('bb_back_squat');
  });

  it('returns null for a non-strength FIT file with zero active sets', () => {
    const enc = new Encoder();
    const now = new Date('2026-12-28T14:00:00Z');
    const fileIdMesg: FileIdMesg = {
      type: 'activity',
      manufacturer: 'garmin',
      product: 1,
      serialNumber: 1,
      timeCreated: now,
    };
    enc.onMesg(Profile.MesgNum.FILE_ID, fileIdMesg);
    const sessionMesg: SessionMesg = {
      messageIndex: 0,
      timestamp: now,
      startTime: now,
      totalElapsedTime: 1800,
      totalTimerTime: 1750,
      sport: 'running',
      subSport: 'generic',
    };
    enc.onMesg(Profile.MesgNum.SESSION, sessionMesg);
    const runBytes = enc.close();

    expect(
      decodeGarminStrengthFitToWorkout(runBytes, {
        userId: 'user-abc',
        garminActivityId: 'run-1',
        units: 'lbs',
      })
    ).toBeNull();
  });

  it('marks leading monotonic warmup ramp sets and excludes them from volume', () => {
    const sets = [60, 95, 115, 115, 115].map((weight, i) => ({
      id: `s-${i}`,
      setIndex: i,
      isWarmup: false,
      weight,
      reps: i === 1 ? 3 : i === 4 ? 7 : 6,
      completed: true,
      isPr: false,
      completedAt: '2026-12-29T15:00:00Z',
      updatedAt: '2026-12-29T15:00:00Z',
    }));
    markLeadingWarmupSets(sets, []);
    expect(sets.map((s) => s.isWarmup)).toEqual([true, true, false, false, false]);
    const workingVol = sets
      .filter((s) => !s.isWarmup)
      .reduce((acc, s) => acc + s.weight * s.reps, 0);
    expect(workingVol).toBe(115 * 6 + 115 * 6 + 115 * 7);
  });

  it('infers Push day & muscle summary from decoded sets even without a planned snapshot', () => {
    const makeEx = (exerciseId: string, count: number, idx: number) => ({
      id: `ex-${idx}`,
      exerciseId,
      orderIndex: idx,
      supersetGroup: null,
      targetRepMin: 5,
      targetRepMax: 8,
      restSec: 120,
      effortRating: null,
      updatedAt: '2026-12-29T15:00:00Z',
      sets: Array.from({ length: count }, (_, sIdx) => ({
        id: `s-${idx}-${sIdx}`,
        setIndex: sIdx,
        isWarmup: false,
        weight: 100,
        reps: 8,
        completed: true,
        isPr: false,
        completedAt: '2026-12-29T15:00:00Z',
        updatedAt: '2026-12-29T15:00:00Z',
      })),
    });

    const result = inferStrengthWorkoutClassification({
      exercises: [
        makeEx('bb_bench_press', 3, 0),
        makeEx('bb_ohp', 3, 1),
        makeEx('db_incline_press', 3, 2),
        makeEx('cable_tricep_pushdown', 2, 3),
      ],
      splitId: 'ppl',
      preferredDayKey: 'legs',
      preferredTitle: 'Legs',
    });
    expect(result.dayKey).toBe('push');
    expect(result.title).toBe('Push');
    expect(result.muscleSummaryNote).toContain('Chest');
    expect(result.muscleSummaryNote).toContain('Shoulders');
  });

  it('detects interleaved X -> Y -> X -> Y watch sequences as superset group A', () => {
    const map = detectInterleavedSupersetGroups([
      'bb_bench_press',
      'ez_skullcrusher',
      'db_lateral_raise',
      'ez_skullcrusher',
      'db_lateral_raise',
    ]);
    expect(map.get('ez_skullcrusher')).toBe('A');
    expect(map.get('db_lateral_raise')).toBe('A');
    expect(map.get('bb_bench_press')).toBeUndefined();
  });
});
