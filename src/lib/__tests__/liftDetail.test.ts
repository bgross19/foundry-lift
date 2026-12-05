import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP, EXERCISES } from '../../data/exercises';
import type { ExerciseDef, Workout, WorkoutSet } from '../../types/workout';
import {
  buildLiftHistorySnapshot,
  buildLiftHowToGuide,
  formatSetBreakdown,
  isTimedExercise,
} from '../liftDetail';

function makeSet(
  weight: number,
  reps: number,
  opts: Partial<WorkoutSet> = {}
): WorkoutSet {
  return {
    id: crypto.randomUUID(),
    setIndex: opts.setIndex ?? 0,
    isWarmup: opts.isWarmup ?? false,
    weight,
    reps,
    completed: opts.completed ?? true,
    isPr: opts.isPr ?? false,
    completedAt: opts.completedAt ?? '2026-12-01T12:00:00.000Z',
    updatedAt: opts.updatedAt ?? '2026-12-01T12:00:00.000Z',
  };
}

function makeWorkout(
  id: string,
  completedAt: string,
  exerciseId: string,
  sets: WorkoutSet[],
  effortRating: 'easy' | 'target' | 'hard' | null = 'target'
): Workout {
  return {
    id,
    splitId: 'ppl',
    dayKey: 'push',
    title: 'Push',
    gymProfile: 'school',
    startedAt: completedAt,
    completedAt,
    durationSec: 2700,
    totalVolume: 0,
    notes: '',
    cooldownCompleted: false,
    updatedAt: completedAt,
    exercises: [
      {
        id: `${id}_row`,
        exerciseId,
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 6,
        targetRepMax: 8,
        restSec: 150,
        effortRating,
        sets,
        updatedAt: completedAt,
      },
    ],
  };
}

describe('liftDetail helpers', () => {
  it('generates valid how-to guides across every built-in exercise', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(100);
    for (const ex of EXERCISES) {
      const guide = buildLiftHowToGuide(ex);
      expect(guide.patternLabel.trim().length).toBeGreaterThan(0);
      expect(guide.overview.trim().length).toBeGreaterThan(0);
      expect(guide.steps).toHaveLength(3);
      for (const step of guide.steps) {
        expect(step.trim().length).toBeGreaterThan(0);
      }
      expect(guide.keyCue).toBeTruthy();
    }
  });

  it('specializes guides for mobility, carries, isometric holds, hip thrusts, machine isolations, and empty custom cues', () => {
    const mobility = buildLiftHowToGuide(EXERCISE_MAP.mob_90_90_hip);
    expect(mobility.isTimed).toBe(true);
    expect(mobility.patternLabel).toBe('Mobility & Recovery');
    expect(mobility.overview.toLowerCase()).toContain('mobility');

    const carry = buildLiftHowToGuide(EXERCISE_MAP.trap_bar_farmers_carry);
    expect(carry.isTimed).toBe(true);
    expect(carry.overview.toLowerCase()).toContain('carry');

    const plank = buildLiftHowToGuide(EXERCISE_MAP.weighted_plank);
    expect(plank.isTimed).toBe(true);
    expect(plank.overview.toLowerCase()).toContain('isometric hold');

    const thrust = buildLiftHowToGuide(EXERCISE_MAP.bb_hip_thrust);
    expect(thrust.isTimed).toBe(false);
    expect(thrust.overview.toLowerCase()).toContain('glute');

    const legExt = buildLiftHowToGuide(EXERCISE_MAP.leg_extension);
    expect(legExt.overview.toLowerCase()).toContain('machine isolation');

    const customNoCue: ExerciseDef = {
      id: 'custom_test_row',
      name: 'Custom Band Row',
      category: 'compound',
      movementPattern: 'horizontal_pull',
      primaryMuscles: ['back'],
      secondaryMuscles: ['biceps'],
      requiredEquipment: ['band'],
      loadType: 'band',
      runnerFriendly: true,
      formCue: '   ',
      isCustom: true,
    };
    const customGuide = buildLiftHowToGuide(customNoCue);
    expect(customGuide.keyCue).toBeNull();
    expect(customGuide.steps[0].toLowerCase()).toContain('band');
  });

  it('returns an empty snapshot when no completed history exists', () => {
    const empty = buildLiftHistorySnapshot(EXERCISE_MAP.bb_back_squat, [], 'lbs');
    expect(empty).toEqual({
      totalSessions: 0,
      lastSession: null,
      recentSessions: [],
      allTimeBestSet: null,
      weightDeltaFromPrev: null,
      repDeltaFromPrev: null,
    });
  });

  it('builds newest-first barbell history, set breakdowns, deltas, PR flags, and all-time best Epley 1RM', () => {
    const squat = EXERCISE_MAP.bb_back_squat;

    // 5 workouts total to test cap at 4 AND an earlier all-time best Epley 1RM in w2
    const w5 = makeWorkout(
      'w5',
      '2026-12-04T12:00:00.000Z',
      squat.id,
      [makeSet(195, 6, { isPr: true }), makeSet(185, 6), makeSet(185, 6)],
      'target'
    );
    const w4 = makeWorkout(
      'w4',
      '2026-11-30T12:00:00.000Z',
      squat.id,
      [makeSet(185, 6), makeSet(185, 6), makeSet(185, 6)],
      'easy'
    );
    const w3 = makeWorkout(
      'w3',
      '2026-11-25T12:00:00.000Z',
      squat.id,
      [makeSet(180, 6), makeSet(180, 6)],
      'target'
    );
    const w2 = makeWorkout(
      'w2',
      '2026-11-20T12:00:00.000Z',
      squat.id,
      [makeSet(205, 8)], // e1RM = 205 * (1 + 8/30) = 259.7 (higher than w5's 195 * 1.2 = 234)
      'hard'
    );
    const w1 = makeWorkout(
      'w1',
      '2026-11-15T12:00:00.000Z',
      squat.id,
      [makeSet(175, 5)],
      'target'
    );

    const snapshot = buildLiftHistorySnapshot(squat, [w1, w3, w5, w2, w4], 'lbs', 4);
    expect(snapshot.totalSessions).toBe(5);
    expect(snapshot.recentSessions).toHaveLength(4);
    expect(snapshot.recentSessions.map((s) => s.workoutId)).toEqual(['w5', 'w4', 'w3', 'w2']);

    expect(snapshot.lastSession?.workoutId).toBe('w5');
    expect(snapshot.lastSession?.topSetDisplay).toBe('195 lbs × 6');
    expect(snapshot.lastSession?.setSummary).toBe('195 lbs × 6 · 185 lbs × 6 · 185 lbs × 6');
    expect(snapshot.lastSession?.hadPr).toBe(true);
    expect(snapshot.recentSessions[1].setSummary).toBe('185 lbs × 6, 6, 6');

    expect(snapshot.weightDeltaFromPrev).toBe(10);
    expect(snapshot.repDeltaFromPrev).toBeNull();

    expect(snapshot.allTimeBestSet?.display).toBe('205 lbs × 8');
    expect(snapshot.allTimeBestSet?.estimated1RM).toBe(259.7);

    // Same top weight compares rep delta
    const wSameWeight = makeWorkout(
      'w6',
      '2026-12-05T10:00:00.000Z',
      squat.id,
      [makeSet(195, 8)],
      'target'
    );
    const repSnap = buildLiftHistorySnapshot(squat, [w5, wSameWeight], 'lbs');
    expect(repSnap.weightDeltaFromPrev).toBe(0);
    expect(repSnap.repDeltaFromPrev).toBe(2);
  });

  it('formats bodyweight and timed exercise history cleanly', () => {
    const pullup = EXERCISE_MAP.pull_up;
    const pullupWorkout = makeWorkout('w_pu', '2026-12-03T12:00:00.000Z', pullup.id, [
      makeSet(0, 12),
      makeSet(0, 10),
      makeSet(0, 10),
    ]);
    const bwSnap = buildLiftHistorySnapshot(pullup, [pullupWorkout], 'lbs');
    expect(bwSnap.lastSession?.topSetDisplay).toBe('BW × 12');
    expect(bwSnap.lastSession?.setSummary).toBe('BW × 12, 10, 10');
    expect(bwSnap.allTimeBestSet?.display).toBe('BW × 12');
    expect(bwSnap.allTimeBestSet?.estimated1RM).toBe(0);

    const plank = EXERCISE_MAP.weighted_plank;
    expect(isTimedExercise(plank)).toBe(true);
    const plankWorkout = makeWorkout('w_pl', '2026-12-03T12:00:00.000Z', plank.id, [
      makeSet(0, 45),
      makeSet(0, 45),
      makeSet(0, 45),
    ]);
    const timedSnap = buildLiftHistorySnapshot(plank, [plankWorkout], 'lbs');
    expect(timedSnap.lastSession?.topSetDisplay).toBe('45s');
    expect(timedSnap.lastSession?.setSummary).toBe('45s, 45s, 45s');
    expect(timedSnap.lastSession?.totalReps).toBe(135);
    expect(timedSnap.allTimeBestSet?.display).toBe('45s');

    const weightedCarryBreakdown = formatSetBreakdown(
      [makeSet(60, 40), makeSet(60, 40)],
      EXERCISE_MAP.trap_bar_farmers_carry,
      'lbs',
      true
    );
    expect(weightedCarryBreakdown).toBe('60 lbs × 40s, 40s');
  });
});
