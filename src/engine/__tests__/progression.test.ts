import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import { DEFAULT_SETTINGS } from '../../data/splits';
import type { Workout } from '../../types/workout';
import {
  detectSetPR,
  estimate1RM,
  formatWeightDisplay,
  generateWarmupSets,
  getDumbbellMode,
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

  it('caps dumbbell suggestions at maxDumbbellWeight and pushes reps instead', () => {
    const dbPress = EXERCISE_MAP['db_bench_press'];
    const history = [
      makeCompletedWorkout(
        'db_bench_press',
        [
          { weight: 80, reps: 8 },
          { weight: 80, reps: 8 },
          { weight: 80, reps: 8 },
        ],
        'target'
      ),
    ];

    const suggestion = suggestExerciseTargets(dbPress, history, {
      ...DEFAULT_SETTINGS,
      maxDumbbellWeight: 80,
    });
    expect(suggestion.suggestedWeight).toBe(80);
    expect(suggestion.suggestedReps).toBe(9);
    expect(suggestion.progressionBadge).toBe('up_reps');
  });

  it('handles bodyweight_plus progression, formatting, and BW PR detection', () => {
    const pullUp = EXERCISE_MAP['pull_up'];
    const history = [
      makeCompletedWorkout(
        'pull_up',
        [
          { weight: 0, reps: 8 },
          { weight: 0, reps: 8 },
          { weight: 0, reps: 8 },
        ],
        'target'
      ),
    ];

    const suggestion = suggestExerciseTargets(pullUp, history, DEFAULT_SETTINGS);
    expect(suggestion.suggestedWeight).toBe(2.5);
    expect(suggestion.lastSessionSummary).toContain('BW ×');
    expect(formatWeightDisplay(0, 'bodyweight_plus', 'lbs')).toBe('BW');
    expect(formatWeightDisplay(25, 'bodyweight_plus', 'lbs')).toBe('BW + 25 lbs');
    expect(formatWeightDisplay(35, 'dumbbell', 'lbs', 'each')).toBe('35 lbs ea');
    expect(formatWeightDisplay(35, 'dumbbell', 'lbs', 'single')).toBe('35 lbs (1 DB)');
    expect(getDumbbellMode(EXERCISE_MAP['db_bench_press'])).toBe('each');
    expect(getDumbbellMode(EXERCISE_MAP['goblet_squat'])).toBe('single');
    expect(getDumbbellMode(EXERCISE_MAP['bb_bench_press'])).toBeNull();
    expect(DEFAULT_SETTINGS.theme).toBe('light');
    expect(detectSetPR('pull_up', 0, 9, history)).toBe(true);
    expect(detectSetPR('pull_up', 0, 7, history)).toBe(false);
  });

  it('applies deload (-15%) and pre_long_run lower-body load reductions', () => {
    const squat = EXERCISE_MAP['bb_back_squat'];
    const bench = EXERCISE_MAP['bb_bench_press'];
    const squatHistory = [
      makeCompletedWorkout(
        'bb_back_squat',
        [
          { weight: 200, reps: 6 },
          { weight: 200, reps: 6 },
        ],
        'target'
      ),
    ];

    const deloadSquat = suggestExerciseTargets(squat, squatHistory, {
      ...DEFAULT_SETTINGS,
      trainingModifier: 'deload',
    });
    expect(deloadSquat.suggestedWeight).toBe(170);
    expect(deloadSquat.progressionBadge).toBe('hold');

    const disabledPreLongRunSquat = suggestExerciseTargets(squat, squatHistory, {
      ...DEFAULT_SETTINGS,
      runnerFeaturesEnabled: false,
      trainingModifier: 'pre_long_run',
    });
    expect(disabledPreLongRunSquat.suggestedWeight).toBeGreaterThanOrEqual(200);
    expect(disabledPreLongRunSquat.progressionNote).not.toContain('Pre-long-run');

    const preLongRunSquat = suggestExerciseTargets(squat, squatHistory, {
      ...DEFAULT_SETTINGS,
      runnerFeaturesEnabled: true,
      trainingModifier: 'pre_long_run',
    });
    expect(preLongRunSquat.suggestedWeight).toBeLessThan(200);
    expect(preLongRunSquat.progressionNote).toContain('Pre-long-run');

    const benchHistory = [
      makeCompletedWorkout('bb_bench_press', [{ weight: 185, reps: 8 }], 'target'),
    ];
    const preLongRunBench = suggestExerciseTargets(bench, benchHistory, {
      ...DEFAULT_SETTINGS,
      runnerFeaturesEnabled: true,
      trainingModifier: 'pre_long_run',
    });
    expect(preLongRunBench.suggestedWeight).toBe(190);
  });

  it('bumps weight even when rated hard if the user exceeded the recommended rep ceiling', () => {
    const squat = EXERCISE_MAP['bb_back_squat'];
    const curl = EXERCISE_MAP['db_hammer_curl'];

    // 1. All sets hit or exceed rep ceiling (9/8/8 on 5-8 range) + rated hard -> bump +5 lbs
    const allAboveOrAtCap = suggestExerciseTargets(
      squat,
      [
        makeCompletedWorkout(
          'bb_back_squat',
          [
            { weight: 185, reps: 9 },
            { weight: 185, reps: 8 },
            { weight: 185, reps: 8 },
          ],
          'hard'
        ),
      ],
      DEFAULT_SETTINGS
    );
    expect(allAboveOrAtCap.suggestedWeight).toBe(190);
    expect(allAboveOrAtCap.suggestedReps).toBe(5);
    expect(allAboveOrAtCap.progressionBadge).toBe('up_weight');
    expect(allAboveOrAtCap.progressionNote).toContain('Exceeded 8-rep cap');

    // 2. Total reps exceed 3 * 8 (27 > 24) with min set >= 5 (11/9/7) + hard -> bump +5 lbs
    const totalVolumeExceeded = suggestExerciseTargets(
      squat,
      [
        makeCompletedWorkout(
          'bb_back_squat',
          [
            { weight: 185, reps: 11 },
            { weight: 185, reps: 9 },
            { weight: 185, reps: 7 },
          ],
          'hard'
        ),
      ],
      DEFAULT_SETTINGS
    );
    expect(totalVolumeExceeded.suggestedWeight).toBe(190);
    expect(totalVolumeExceeded.progressionBadge).toBe('up_weight');

    // 3. Isolation exercise exceeding 8-12 rep ceiling (14/13) + hard -> bump +5 lbs & reset to 8
    const isolationExceeded = suggestExerciseTargets(
      curl,
      [
        makeCompletedWorkout(
          'db_hammer_curl',
          [
            { weight: 30, reps: 14 },
            { weight: 30, reps: 13 },
          ],
          'hard'
        ),
      ],
      DEFAULT_SETTINGS
    );
    expect(isolationExceeded.suggestedWeight).toBe(35);
    expect(isolationExceeded.suggestedReps).toBe(8);
    expect(isolationExceeded.progressionBadge).toBe('up_weight');

    // 4. Early AMRAP followed by drop below rep floor (10/5/3, total 18 <= 24, min 3 < 5) + hard -> holds
    const earlyCollapse = suggestExerciseTargets(
      squat,
      [
        makeCompletedWorkout(
          'bb_back_squat',
          [
            { weight: 185, reps: 10 },
            { weight: 185, reps: 5 },
            { weight: 185, reps: 3 },
          ],
          'hard'
        ),
      ],
      DEFAULT_SETTINGS
    );
    expect(earlyCollapse.suggestedWeight).toBe(185);
    expect(earlyCollapse.progressionBadge).toBe('hold');

    // 5. Hitting exact rep ceiling (8/8/8 on 5-8) + hard -> clean hold at 8 reps
    const exactCapHard = suggestExerciseTargets(
      squat,
      [
        makeCompletedWorkout(
          'bb_back_squat',
          [
            { weight: 185, reps: 8 },
            { weight: 185, reps: 8 },
            { weight: 185, reps: 8 },
          ],
          'hard'
        ),
      ],
      DEFAULT_SETTINGS
    );
    expect(exactCapHard.suggestedWeight).toBe(185);
    expect(exactCapHard.suggestedReps).toBe(8);
    expect(exactCapHard.progressionBadge).toBe('hold');
  });
});
