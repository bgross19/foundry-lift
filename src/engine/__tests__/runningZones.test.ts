import { describe, expect, it } from 'vitest';
import {
  buildPaceProfileFromThreshold,
  calculateThresholdPaceFromRace,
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

  it('parses MM:SS and H:MM:SS clocks cleanly and rejects invalid inputs', () => {
    expect(parseTimeToSec('22:30')).toBe(1350);
    expect(parseTimeToSec('1:40:00')).toBe(6000);
    expect(parseTimeToSec('10:75')).toBeNull();
    expect(parseTimeToSec('abc')).toBeNull();
    expect(parseTimeToSec('')).toBeNull();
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
