import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import type { AthleteRosterSummary } from '../../types/coach';
import {
  buildWorkoutSnapshotFromPrescription,
  expandCoachExerciseDates,
  summarizeAthleteExerciseProgress,
} from '../coachPrescription';

describe('coachPrescription engine', () => {
  it('builds a launchable Workout snapshot preserving weights, holds, supersets, and cues', () => {
    const workout = buildWorkoutSnapshotFromPrescription({
      title: 'Upper Strength + Core',
      notes: 'Focus on crisp bar speed',
      exerciseMap: EXERCISE_MAP,
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          sets: 3,
          targetRepMin: 5,
          targetRepMax: 6,
          targetWeight: 185,
          loadInstruction: 'RPE 7.5',
          restSec: 150,
          supersetGroup: null,
          coachCue: '2-sec pause off chest',
        },
        {
          exerciseId: 'weighted_plank',
          sets: 2,
          targetRepMin: 45,
          targetRepMax: 60,
          targetWeight: 25,
          restSec: 60,
          supersetGroup: 'A',
        },
      ],
    });

    expect(workout.title).toBe('Upper Strength + Core');
    expect(workout.notes).toBe('Focus on crisp bar speed');
    expect(workout.exercises).toHaveLength(2);

    const bench = workout.exercises[0];
    expect(bench.sets).toHaveLength(3);
    expect(bench.sets[0].weight).toBe(185);
    expect(bench.sets[0].reps).toBe(5);
    expect(bench.targetRepMax).toBe(6);
    expect(bench.progressionNote).toBe('Coach: RPE 7.5 · 2-sec pause off chest');

    const plank = workout.exercises[1];
    expect(plank.sets).toHaveLength(2);
    expect(plank.sets[0].reps).toBe(45);
    expect(plank.supersetGroup).toBe('A');
  });

  it('summarizes athlete set-level progress and average session RPE per exercise', () => {
    const completedLifts: AthleteRosterSummary['completedLifts'] = [
      {
        id: 'w1',
        title: 'Push A',
        dayKey: 'push',
        splitId: 'ppl',
        completedAt: '2026-12-01T16:00:00.000Z',
        durationSec: 2700,
        totalVolume: 8200,
        sessionRpe: 7,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'barbell_bench_press',
            orderIndex: 0,
            effortRating: 'target',
            sets: [
              { setIndex: 0, isWarmup: true, weight: 95, reps: 5, completed: true, isPr: false },
              { setIndex: 1, isWarmup: false, weight: 185, reps: 5, completed: true, isPr: false },
              { setIndex: 2, isWarmup: false, weight: 185, reps: 5, completed: true, isPr: false },
            ],
          },
        ],
      },
      {
        id: 'w2',
        title: 'Push B',
        dayKey: 'push',
        splitId: 'ppl',
        completedAt: '2026-12-08T16:00:00.000Z',
        durationSec: 2900,
        totalVolume: 9100,
        sessionRpe: 8,
        exercises: [
          {
            id: 'e2',
            exerciseId: 'barbell_bench_press',
            orderIndex: 0,
            effortRating: 'hard',
            sets: [
              { setIndex: 0, isWarmup: false, weight: 195, reps: 5, completed: true, isPr: true },
            ],
          },
        ],
      },
    ];

    const summary = summarizeAthleteExerciseProgress(completedLifts, 'barbell_bench_press');
    expect(summary.sessionCount).toBe(2);
    expect(summary.bestWeight).toBe(195);
    expect(summary.bestRepsAtBestWeight).toBe(5);
    expect(summary.latestTopSet).toEqual({ weight: 195, reps: 5, isPr: true });
    expect(summary.avgSessionRpe).toBe(7.5);
    expect(summary.sessions[0].workingSets).toHaveLength(1);
    expect(summary.sessions[1].workingSets).toHaveLength(2);
  });

  it('expands coach exercise schedules across selected weekdays and weeks cleanly', () => {
    expect(
      expandCoachExerciseDates({
        startDate: '2026-12-14', // Mon
        repeatWeekly: false,
        weekdays: [1, 3, 5],
        weeks: 4,
      })
    ).toEqual(['2026-12-14']);

    const repeated = expandCoachExerciseDates({
      startDate: '2026-12-14', // Mon
      repeatWeekly: true,
      weekdays: [1, 4], // Mon, Thu
      weeks: 2,
    });
    expect(repeated).toEqual([
      '2026-12-14',
      '2026-12-17',
      '2026-12-21',
      '2026-12-24',
    ]);
  });
});
