import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import { DEFAULT_SETTINGS } from '../../data/splits';
import type { Workout } from '../../types/workout';
import {
  detectSetPR,
  estimate1RM,
  generateWarmupSets,
  suggestExerciseTargets,
} from '../progression';

function makeCompletedWorkout(
  exerciseId: string,
  sets: Array<{ weight: number; reps: number }>,
  effortRating: 'easy' | 'target' | 'hard' = 'target',
  daysAgo = 3
): Workout {
  const completedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
  return {
    id: `w-${Math.random()}`,
    splitId: 'ppl',
    dayKey: 'legs',
    title: 'Legs',
    gymProfile: 'school',
    startedAt: completedAt,
    completedAt,
    durationSec: 3000,
    totalVolume: 5000,
    notes: '',
    cooldownCompleted: false,
    updatedAt: completedAt,
    exercises: [
      {
        id: 'ex-1',
        exerciseId,
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating,
        updatedAt: completedAt,
        sets: sets.map((s, idx) => ({
          id: `s-${idx}`,
          setIndex: idx,
          isWarmup: false,
          weight: s.weight,
          reps: s.reps,
          completed: true,
          isPr: false,
          completedAt,
          updatedAt: completedAt,
        })),
      },
    ],
  };
}

describe('progression engine', () => {
  it('applies compound 5-8 vs isolation 8-12 rep & rest rules', () => {
    const squat = EXERCISE_MAP['bb_back_squat'];
    const curl = EXERCISE_MAP['db_hammer_curl'];

    const squatTarget = suggestExerciseTargets(squat, [], DEFAULT_SETTINGS);
    expect(squatTarget.targetRepMin).toBe(5);
    expect(squatTarget.targetRepMax).toBe(8);
    expect(squatTarget.restSec).toBe(150);

    const curlTarget = suggestExerciseTargets(curl, [], DEFAULT_SETTINGS);
    expect(curlTarget.targetRepMin).toBe(8);
    expect(curlTarget.targetRepMax).toBe(12);
    expect(curlTarget.restSec).toBe(75);
  });

  it('bumps weight when all sets hit top of rep range and effort is not hard', () => {
    const squat = EXERCISE_MAP['bb_back_squat'];
    const history = [
      makeCompletedWorkout(
        'bb_back_squat',
        [
          { weight: 185, reps: 8 },
          { weight: 185, reps: 8 },
          { weight: 185, reps: 8 },
        ],
        'target'
      ),
    ];

    const suggestion = suggestExerciseTargets(squat, history, DEFAULT_SETTINGS);
    expect(suggestion.suggestedWeight).toBe(190);
    expect(suggestion.suggestedReps).toBe(5);
    expect(suggestion.progressionBadge).toBe('up_weight');
  });

  it('holds weight when previous session felt hard and below rep cap', () => {
    const squat = EXERCISE_MAP['bb_back_squat'];
    const history = [
      makeCompletedWorkout(
        'bb_back_squat',
        [
          { weight: 205, reps: 6 },
          { weight: 205, reps: 5 },
          { weight: 205, reps: 5 },
        ],
        'hard'
      ),
    ];

    const suggestion = suggestExerciseTargets(squat, history, DEFAULT_SETTINGS);
    expect(suggestion.suggestedWeight).toBe(205);
    expect(suggestion.progressionBadge).toBe('hold');
  });

  it('generates 2 ramping warmup sets for heavy barbell compound lifts', () => {
    const squat = EXERCISE_MAP['bb_back_squat'];
    const warmups = generateWarmupSets(200, squat, DEFAULT_SETTINGS);
    expect(warmups).toHaveLength(2);
    expect(warmups[0]).toEqual({ weight: 100, reps: 6 });
    expect(warmups[1]).toEqual({ weight: 150, reps: 3 });
  });

  it('computes Epley 1RM and detects PRs against historical sessions', () => {
    expect(estimate1RM(200, 1)).toBe(200);
    expect(estimate1RM(200, 5)).toBeCloseTo(233.3, 1);

    const history = [
      makeCompletedWorkout('bb_bench_press', [{ weight: 185, reps: 5 }], 'target'),
    ];
    expect(detectSetPR('bb_bench_press', 185, 6, history)).toBe(true);
    expect(detectSetPR('bb_bench_press', 185, 4, history)).toBe(false);
    // First-ever session has no prior history so returns false
    expect(detectSetPR('bb_bench_press', 185, 5, [])).toBe(false);
  });
});
