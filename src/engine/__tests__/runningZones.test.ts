import { describe, expect, it } from 'vitest';
import {
  buildPaceProfileFromThreshold,
  calculateThresholdPaceFromRace,
  createStridesRepeatBlock,
  estimateRunWorkoutTotals,
  formatPace,
  getEffectiveRunUnit,
  parseTimeToSec,
  RUN_WORKOUT_TEMPLATES,
  stepDistanceToMeters,
} from '../runningZones';
import { DEFAULT_SETTINGS } from '../../data/splits';

describe('runningZones & structured workout estimator', () => {
  it('computes sensible threshold and training pace zones from a 5K race time', () => {
    // 20:00 5K -> ~4:00/km -> 15K prediction ~4:16/km (256 sec/km)
    const threshold = calculateThresholdPaceFromRace('5k', 20 * 60);
    expect(threshold).toBeGreaterThanOrEqual(245);
    expect(threshold).toBeLessThanOrEqual(270);

    const profile = buildPaceProfileFromThreshold(threshold, {
      source: 'race',
      raceDistance: '5k',
      raceTimeSec: 20 * 60,
    });
    expect(profile.zones.interval.fastSecPerKm).toBeLessThan(profile.zones.threshold.fastSecPerKm);
    expect(profile.zones.threshold.slowSecPerKm).toBeLessThan(profile.zones.marathon.fastSecPerKm);
    expect(profile.zones.marathon.slowSecPerKm).toBeLessThan(profile.zones.easy.fastSecPerKm);
    expect(formatPace(profile.thresholdSecPerKm, 'km')).toContain('/km');
    expect(formatPace(profile.thresholdSecPerKm, 'mi')).toContain('/mi');
  });

  it('parses <number>s, MM:SS, and H:MM:SS clocks cleanly and rejects invalid inputs', () => {
    expect(parseTimeToSec('25s')).toBe(25);
    expect(parseTimeToSec('90S')).toBe(90);
    expect(parseTimeToSec('0s')).toBeNull();
    expect(parseTimeToSec('22:30')).toBe(1350);
    expect(parseTimeToSec('1:40:00')).toBe(6000);
    expect(parseTimeToSec('10:75')).toBeNull();
    expect(parseTimeToSec('abc')).toBeNull();
    expect(parseTimeToSec('')).toBeNull();
  });

  it('builds Strides repeat blocks with 25s stride + 1m recovery and supports distance switching', () => {
    const profile = buildPaceProfileFromThreshold(270);
    const strides = createStridesRepeatBlock();
    expect(strides.kind).toBe('repeat');
    expect(strides.repeatCount).toBe(4);
    expect(strides.steps).toHaveLength(2);
    expect(strides.steps[0]).toMatchObject({
      label: 'Stride',
      intensity: 'active',
      durationType: 'time',
      durationValue: 25,
      target: { type: 'pace_zone', paceZone: 'repetition' },
    });
    expect(strides.steps[1]).toMatchObject({
      label: 'Recovery',
      intensity: 'recovery',
      durationType: 'time',
      durationValue: 60,
      target: { type: 'open' },
    });

    expect(createStridesRepeatBlock(6).repeatCount).toBe(6);

    const timeEst = estimateRunWorkoutTotals([strides], profile);
    expect(timeEst.durationSec).toBe(340);

    const distanceStrides = {
      ...strides,
      steps: [
        {
          ...strides.steps[0],
          durationType: 'distance' as const,
          durationValue: 100,
          durationUnit: 'm' as const,
        },
        strides.steps[1],
      ],
    };
    const distEst = estimateRunWorkoutTotals([distanceStrides], profile);
    expect(distEst.distanceMeters).toBeGreaterThanOrEqual(400);
    expect(distEst.durationSec).toBeGreaterThan(240);
  });

  it('resolves run units from settings and estimates repeat-block distances & durations', () => {
    expect(getEffectiveRunUnit(DEFAULT_SETTINGS)).toBe('mi');
    expect(getEffectiveRunUnit({ units: 'kg' })).toBe('km');
    expect(getEffectiveRunUnit({ units: 'lbs', runDistanceUnit: 'km' })).toBe('km');

    expect(Math.round(stepDistanceToMeters(1, 'mi'))).toBe(1609);
    expect(stepDistanceToMeters(800, 'm')).toBe(800);

    const track800 = RUN_WORKOUT_TEMPLATES.find((t) => t.id === 'track_800s')!;
    const steps = track800.buildSteps('mi');
    const profile = buildPaceProfileFromThreshold(270);
    const est = estimateRunWorkoutTotals(steps, profile);

    // 1.5mi + 6 * 1200m (7200m) + 1mi (~2.5mi = 4023m + 7200m = 11223m)
    expect(est.distanceMeters).toBeGreaterThan(11000);
    expect(est.distanceMeters).toBeLessThan(11500);
    expect(est.durationSec).toBeGreaterThan(2000);
  });
});
