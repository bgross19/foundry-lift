import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/splits';
import { compilePlannedRunToAppleWorkoutKit } from '../../engine/appleWorkoutKit';
import { compilePlannedRunToGarminTrainingJson } from '../../engine/garminTraining';
import { compilePlannedRunToIntervalsDsl } from '../../engine/intervalsDsl';
import { encodePlannedRunToFitBytes } from '../../engine/runFit';
import {
  BIKE_WORKOUT_TEMPLATES,
  estimateRunWorkoutTotals,
  formatStepSummary,
} from '../../engine/runningZones';
import { computeRunningLegFatigue } from '../../engine/strava';
import { compilePlannedRunToWahooPlanJson } from '../../engine/wahooPlans';
import type { PlannedWorkout } from '../../types/running';
import type { StravaRunSummary, UserSettings } from '../../types/workout';
import {
  filterStravaActivitiesBySettings,
  formatCyclingSpeed,
  getEnduranceTabLabel,
  getStravaActivitySport,
  isCyclingStravaSportType,
  resolvePowerZoneWatts,
} from '../enduranceSports';
import { buildUnifiedHistoryItems, filterHistoryFeed } from '../historyFilter';
import { loadSettings, saveSettings } from '../storage';
import {
  formatStravaActualSummary,
  matchStravaRunsToPlannedWorkouts,
} from '../stravaPlanMatch';
import { extractExtendedSettings, mergeExtendedSettings } from '../sync';

const sampleStravaRun: StravaRunSummary = {
  id: 101,
  name: 'Morning Tempo Run',
  sportType: 'Run',
  startDate: '2026-12-13T12:00:00Z',
  distanceMeters: 10000,
  movingTimeSec: 2700,
  elapsedTimeSec: 2750,
  elevationGainMeters: 45,
  sufferScore: 62,
  averageHeartrate: 162,
  workoutType: 3,
};

const sampleStravaRide: StravaRunSummary = {
  id: 202,
  name: 'Gravel Loops & Climbs',
  sportType: 'GravelRide',
  startDate: '2026-12-14T11:00:00Z',
  distanceMeters: 48280,
  movingTimeSec: 5700,
  elapsedTimeSec: 5900,
  elevationGainMeters: 650,
  sufferScore: 95,
  averageHeartrate: 151,
  averageWatts: 232,
  workoutType: 11,
};

const plannedBikeWorkout: PlannedWorkout = {
  id: 'pw-bike-1',
  scheduledDate: '2026-12-14',
  sport: 'bike',
  title: 'Threshold Intervals (3 × 10m)',
  notes: 'High cadence 90+ rpm',
  status: 'planned',
  runCategory: 'workout',
  priority: 'key',
  steps: [
    {
      kind: 'step',
      id: 'b-1',
      label: 'Warmup',
      intensity: 'warmup',
      durationType: 'time',
      durationValue: 600,
      target: { type: 'power_zone', powerZone: 2 },
    },
    {
      kind: 'repeat',
      id: 'b-rep',
      repeatCount: 3,
      steps: [
        {
          kind: 'step',
          id: 'b-2',
          label: 'FTP Block',
          intensity: 'active',
          durationType: 'time',
          durationValue: 600,
          target: { type: 'power_zone', powerZone: 4 },
        },
        {
          kind: 'step',
          id: 'b-3',
          label: 'Spin Easy',
          intensity: 'recovery',
          durationType: 'time',
          durationValue: 300,
          target: { type: 'power_range', powerLowWatts: 120, powerHighWatts: 150 },
        },
      ],
    },
    {
      kind: 'step',
      id: 'b-4',
      label: 'Cooldown',
      intensity: 'cooldown',
      durationType: 'time',
      durationValue: 600,
      target: { type: 'power_zone', powerZone: 1 },
    },
  ],
  updatedAt: '2026-12-14T10:00:00Z',
};

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('cycling & endurance multi-sport support', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('classifies cycling Strava types, filters by settings toggles & formats speed/watts', () => {
    expect(isCyclingStravaSportType('Ride')).toBe(true);
    expect(isCyclingStravaSportType('VirtualRide')).toBe(true);
    expect(isCyclingStravaSportType('GravelRide')).toBe(true);
    expect(isCyclingStravaSportType('Run')).toBe(false);
    expect(getStravaActivitySport(sampleStravaRide)).toBe('bike');
    expect(getStravaActivitySport(sampleStravaRun)).toBe('run');

    const both = [sampleStravaRun, sampleStravaRide];
    expect(
      filterStravaActivitiesBySettings(both, {
        runnerFeaturesEnabled: true,
        cyclingFeaturesEnabled: false,
      }).map((a) => a.id)
    ).toEqual([101]);
    expect(
      filterStravaActivitiesBySettings(both, {
        runnerFeaturesEnabled: false,
        cyclingFeaturesEnabled: true,
      }).map((a) => a.id)
    ).toEqual([202]);
    expect(
      filterStravaActivitiesBySettings(both, {
        runnerFeaturesEnabled: true,
        cyclingFeaturesEnabled: true,
      }).map((a) => a.id)
    ).toEqual([101, 202]);
    expect(
      filterStravaActivitiesBySettings(both, {
        runnerFeaturesEnabled: false,
        cyclingFeaturesEnabled: false,
      })
    ).toEqual([]);

    expect(
      getEnduranceTabLabel({ runnerFeaturesEnabled: true, cyclingFeaturesEnabled: false })
    ).toBe('Run');
    expect(
      getEnduranceTabLabel({ runnerFeaturesEnabled: false, cyclingFeaturesEnabled: true })
    ).toBe('Ride');
    expect(
      getEnduranceTabLabel({ runnerFeaturesEnabled: true, cyclingFeaturesEnabled: true })
    ).toBe('Plan');

    expect(formatCyclingSpeed(48280, 5400, 'mi')).toBe('20 mph');
    expect(formatCyclingSpeed(30000, 3600, 'km')).toBe('30 km/h');
    expect(resolvePowerZoneWatts(4, 250)).toEqual({ lowWatts: 228, highWatts: 263 });
  });

  it('computes leg fatigue & summaries for cycling and mixed run/ride schedules', () => {
    const now = new Date('2026-12-14T16:00:00Z').getTime();
    const bikeOnly = computeRunningLegFatigue([sampleStravaRide], now);
    expect(bikeOnly.recentBikeCount).toBe(1);
    expect(bikeOnly.recentRunCount).toBe(0);
    expect(bikeOnly.weeklyBikeMiles).toBe(30);
    expect(bikeOnly.suggestPreLongRun).toBe(true);
    expect(bikeOnly.penalties.quads).toBeGreaterThan(bikeOnly.penalties.calves);
    expect(bikeOnly.summaryText).toContain('30 mi across 1 ride');

    const mixed = computeRunningLegFatigue([sampleStravaRun, sampleStravaRide], now);
    expect(mixed.recentRunCount).toBe(1);
    expect(mixed.recentBikeCount).toBe(1);
    expect(mixed.summaryText).toContain('1 run');
    expect(mixed.summaryText).toContain('1 ride');
  });

  it('matches Strava runs and rides separately onto planned workouts of matching sport', () => {
    const plannedRun: PlannedWorkout = {
      id: 'pw-run-1',
      scheduledDate: '2026-12-14',
      sport: 'run',
      title: 'Easy Shakeout',
      notes: '',
      status: 'planned',
      estimatedDistanceMeters: 8000,
      updatedAt: '2026-12-14T08:00:00Z',
    };
    const rideOnSameDay: StravaRunSummary = {
      ...sampleStravaRide,
      startDate: '2026-12-14T12:00:00Z',
    };
    const matches = matchStravaRunsToPlannedWorkouts(
      [plannedRun, plannedBikeWorkout],
      [rideOnSameDay]
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe('pw-bike-1');
    expect(matches[0].status).toBe('completed');

    const rideSummary = formatStravaActualSummary(sampleStravaRide, 'mi');
    expect(rideSummary.paceLabel).toMatch(/mph$/);
    expect(rideSummary.powerLabel).toBe('232 W');
  });

  it('compiles planned cycling workouts across Garmin, Wahoo, Intervals, Apple Watch & FIT', () => {
    const garmin = compilePlannedRunToGarminTrainingJson(plannedBikeWorkout, null, 250);
    expect(garmin.sport).toBe('CYCLING');
    expect(garmin.segments[0].sport).toBe('CYCLING');
    expect(garmin.segments[0].steps).toHaveLength(3);
    const repeat = garmin.segments[0].steps[1];
    expect(repeat.type).toBe('WorkoutRepeatStep');
    if (repeat.type === 'WorkoutRepeatStep') {
      expect(repeat.steps[0].targetType).toBe('POWER');
      expect(repeat.steps[0].targetValueLow).toBe(228);
      expect(repeat.steps[0].targetValueHigh).toBe(263);
    }

    const wahoo = compilePlannedRunToWahooPlanJson(plannedBikeWorkout, null, 250);
    expect(wahoo.workout_type_family).toBe('cycling');
    expect(wahoo.intervals[1].children?.[0].target_type).toBe('power');
    expect(wahoo.intervals[1].children?.[0].target_low).toBe(228);

    const intervalsDsl = compilePlannedRunToIntervalsDsl(plannedBikeWorkout, 'mi', null, 250);
    expect(intervalsDsl).toContain('228-263w');
    expect(intervalsDsl).toContain('120-150w');

    const apple = compilePlannedRunToAppleWorkoutKit(plannedBikeWorkout, null, 250);
    expect(apple.activityType).toBe('cycling');
    expect(apple.blocks[0].steps[0].alertType).toBe('power_range');
    expect(apple.blocks[0].steps[0].alertLow).toBe(228);

    const fit = encodePlannedRunToFitBytes(plannedBikeWorkout, null, 250);
    expect(fit).toBeInstanceOf(Uint8Array);
    expect((fit?.byteLength ?? 0) > 100).toBe(true);

    const tplEst = estimateRunWorkoutTotals(
      BIKE_WORKOUT_TEMPLATES[0].buildSteps('mi'),
      null,
      'bike'
    );
    expect(tplEst.durationSec).toBe(3600);
    expect(tplEst.distanceMeters).toBeGreaterThan(25000);
    expect(formatStepSummary(plannedBikeWorkout.steps![0], 'mi', null, 250)).toContain('140–188 W');
  });

  it('classifies and filters bike activities separately in History and persists settings', () => {
    const items = buildUnifiedHistoryItems({
      workouts: [],
      exerciseMap: {},
      stravaRuns: [sampleStravaRun, sampleStravaRide],
      plannedWorkouts: [],
    });
    expect(items.map((i) => i.kind)).toEqual(['bike', 'run']);

    const onlyRides = filterHistoryFeed(items, {}, {
      query: '',
      monthKey: 'all',
      fromDate: '',
      toDate: '',
      activityTypes: ['bike'],
    });
    expect(onlyRides).toHaveLength(1);
    expect(onlyRides[0].id).toBe('strava:202');

    const customSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      runnerFeaturesEnabled: false,
      cyclingFeaturesEnabled: true,
      cyclingFtpWatts: 265,
    };
    saveSettings(customSettings);
    const loaded = loadSettings();
    expect(loaded.cyclingFeaturesEnabled).toBe(true);
    expect(loaded.cyclingFtpWatts).toBe(265);

    const ext = extractExtendedSettings(customSettings);
    const merged = mergeExtendedSettings(ext, DEFAULT_SETTINGS, 'ppl', 'normal');
    expect(merged.cyclingFeaturesEnabled).toBe(true);
    expect(merged.cyclingFtpWatts).toBe(265);
  });
});
