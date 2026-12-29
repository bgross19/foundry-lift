import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import type { StravaRunSummary, Workout } from '../../types/workout';
import { calculateMuscleFreshness } from '../freshness';
import {
  computeRunningLegFatigue,
  formatLocalIsoDateTime,
  formatWorkoutForStrava,
} from '../strava';

describe('Strava integration engine', () => {
  it('formats completed lifts with BW+, PR badges, volume, and notes for Strava', () => {
    const workout: Workout = {
      id: 'w-1',
      splitId: 'ppl',
      dayKey: 'pull',
      title: 'Pull',
      gymProfile: 'school',
      startedAt: '2026-11-30T17:00:00.000Z',
      completedAt: '2026-11-30T17:48:00.000Z',
      durationSec: 2880,
      totalVolume: 6420,
      notes: 'Great grip today',
      cooldownCompleted: true,
      updatedAt: '2026-11-30T17:48:00.000Z',
      exercises: [
        {
          id: 'e1',
          exerciseId: 'pull_up',
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 5,
          targetRepMax: 8,
          restSec: 150,
          effortRating: 'target',
          updatedAt: '2026-11-30T17:48:00.000Z',
          sets: [
            {
              id: 's1',
              setIndex: 0,
              isWarmup: false,
              weight: 0,
              reps: 8,
              completed: true,
              isPr: true,
              completedAt: '2026-11-30T17:10:00.000Z',
              updatedAt: '2026-11-30T17:10:00.000Z',
            },
          ],
        },
        {
          id: 'e2',
          exerciseId: 'bb_bent_row',
          orderIndex: 1,
          supersetGroup: null,
          targetRepMin: 5,
          targetRepMax: 8,
          restSec: 150,
          effortRating: 'easy',
          updatedAt: '2026-11-30T17:48:00.000Z',
          sets: [
            {
              id: 's2',
              setIndex: 0,
              isWarmup: false,
              weight: 155,
              reps: 6,
              completed: true,
              isPr: false,
              completedAt: '2026-11-30T17:20:00.000Z',
              updatedAt: '2026-11-30T17:20:00.000Z',
            },
          ],
        },
      ],
    };

    const formatted = formatWorkoutForStrava(workout, EXERCISE_MAP, 'lbs');
    expect(formatted.name).toBe('Foundry: Pull');
    expect(formatted.elapsedTimeSec).toBe(2880);
    expect(formatted.description).toContain('Duration: 48:00');
    expect(formatted.description).toContain('PRs: 1');
    expect(formatted.description).toContain('1. Pull-Ups (Pronated) [1–2 RIR]');
    expect(formatted.description).toContain('BW × 8 🏆');
    expect(formatted.description).toContain('155 lbs × 6');
    expect(formatted.description).toContain('Notes: Great grip today');
  });

  it('computes 7d mileage, suggests Pre-Long-Run after >=10 mi run, and reduces leg freshness', () => {
    const now = Date.now();
    const longRun: StravaRunSummary = {
      id: 999,
      name: 'Sunday Marathon Long Run',
      sportType: 'Run',
      startDate: new Date(now - 12 * 60 * 60 * 1000).toISOString(),
      distanceMeters: 22530, // ~14 miles
      movingTimeSec: 6300,
      elapsedTimeSec: 6400,
      elevationGainMeters: 150,
      sufferScore: 110,
      averageHeartrate: 152,
      workoutType: 2,
    };

    const fatigue = computeRunningLegFatigue([longRun], now);
    expect(fatigue.weeklyMiles).toBe(14);
    expect(fatigue.recentRunCount).toBe(1);
    expect(fatigue.suggestPreLongRun).toBe(true);
    expect(fatigue.penalties.calves).toBeGreaterThan(25);
    expect(fatigue.penalties.quads).toBeGreaterThan(20);

    const freshness = calculateMuscleFreshness([], now, [], [longRun]);
    expect(freshness.calves.freshnessPct).toBeLessThan(75);
    expect(freshness.quads.freshnessPct).toBeLessThan(80);
    expect(freshness.chest.freshnessPct).toBe(100);
  });

  it('formats Strava fallback start_date_local using local wall-clock getters without Z suffix', () => {
    const sampleIso = '2026-12-01T22:15:09.000Z';
    const d = new Date(sampleIso);
    const pad = (n: number) => String(n).padStart(2, '0');
    const expected = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

    const actual = formatLocalIsoDateTime(sampleIso);
    expect(actual).toBe(expected);
    expect(actual.endsWith('Z')).toBe(false);
  });

  it('includes overall session RPE and mobility feel labels in Strava descriptions', () => {
    const mobilityWorkout: Workout = {
      id: 'w-mob',
      splitId: 'ppl',
      dayKey: 'mobility',
      title: 'Mobility Flow',
      gymProfile: 'home',
      startedAt: '2026-12-13T10:00:00.000Z',
      completedAt: '2026-12-13T10:20:00.000Z',
      durationSec: 1200,
      totalVolume: 0,
      notes: '',
      cooldownCompleted: true,
      sessionRpe: 4,
      updatedAt: '2026-12-13T10:20:00.000Z',
      exercises: [
        {
          id: 'e-mob-1',
          exerciseId: 'world_greatest_stretch',
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 45,
          targetRepMax: 60,
          restSec: 30,
          effortRating: 'hard',
          updatedAt: '2026-12-13T10:10:00.000Z',
          sets: [
            {
              id: 's-mob-1',
              setIndex: 0,
              isWarmup: false,
              weight: 0,
              reps: 45,
              completed: true,
              isPr: false,
              completedAt: '2026-12-13T10:10:00.000Z',
              updatedAt: '2026-12-13T10:10:00.000Z',
            },
          ],
        },
      ],
    };

    const formatted = formatWorkoutForStrava(mobilityWorkout, EXERCISE_MAP, 'lbs');
    expect(formatted.description).toContain('RPE: 4/10');
    expect(formatted.description).toContain('[Very Tight]');
  });

  it('supports minimal Strava summaries and rich summaries with cumulative volume equivalency', () => {
    const sampleExId = Object.keys(EXERCISE_MAP)[0]!;
    const sampleExName = EXERCISE_MAP[sampleExId]!.name;
    const workout: Workout = {
      id: 'w-strava-opt',
      splitId: 'ppl',
      dayKey: 'push',
      title: 'Push',
      gymProfile: 'school',
      startedAt: '2026-12-02T17:00:00.000Z',
      completedAt: '2026-12-02T17:45:00.000Z',
      durationSec: 2700,
      totalVolume: 8500,
      notes: 'Clean lockout',
      cooldownCompleted: true,
      updatedAt: '2026-12-02T17:45:00.000Z',
      exercises: [
        {
          id: 'e1',
          exerciseId: sampleExId,
          orderIndex: 0,
          supersetGroup: null,
          targetRepMin: 5,
          targetRepMax: 8,
          restSec: 180,
          effortRating: 'target',
          updatedAt: '2026-12-02T17:45:00.000Z',
          sets: [
            {
              id: 's1',
              setIndex: 0,
              isWarmup: false,
              weight: 185,
              reps: 5,
              completed: true,
              isPr: true,
              completedAt: '2026-12-02T17:15:00.000Z',
              updatedAt: '2026-12-02T17:15:00.000Z',
            },
          ],
        },
      ],
    };

    const minimal = formatWorkoutForStrava(workout, EXERCISE_MAP, 'lbs', {
      richSummary: false,
      cumulativeLifetimeVolume: 66000,
    });
    expect(minimal.name).toBe('Foundry: Push');
    expect(minimal.description).not.toContain('Logged with Foundry');
    expect(minimal.description).not.toContain('Duration:');
    expect(minimal.description).not.toContain('Volkswagens');
    expect(minimal.description).toContain(sampleExName);
    expect(minimal.description).toContain('Notes: Clean lockout');

    const rich = formatWorkoutForStrava(workout, EXERCISE_MAP, 'lbs', {
      richSummary: true,
      cumulativeLifetimeVolume: 66000,
    });
    expect(rich.name).toBe('Foundry: Push');
    expect(rich.description).toContain('Duration: 45:00');
    expect(rich.description).toContain('22 Volkswagens');
    expect(rich.description).toContain('Logged with Foundry');
  });
});
