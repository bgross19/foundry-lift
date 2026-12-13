import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, HOME_GYM_EQUIPMENT } from '../../data/splits';
import type { UserSettings } from '../../types/workout';
import { extractExtendedSettings, mergeExtendedSettings } from '../sync';

describe('extended settings cloud sync helpers', () => {
  it('extracts cross-device preferences while excluding device-local notification state', () => {
    const settings: UserSettings = {
      ...DEFAULT_SETTINGS,
      soundEnabled: false,
      lockScreenNotifications: true,
      runnerFeaturesEnabled: true,
      coachModeEnabled: true,
      ptModeEnabled: true,
      runDistanceUnit: 'km',
      defaultLineupMode: 'repeat',
      isolationSetsPerLift: 3,
      weeklySessionGoal: 5,
      showExerciseImages: false,
      ptFullAppTrialStartedAt: '2026-12-13T16:00:00.000Z',
      gymProfileEquipment: {
        home: { ...HOME_GYM_EQUIPMENT, lat_pulldown: true },
      },
    };

    const extracted = extractExtendedSettings(settings);
    expect(extracted).not.toHaveProperty('lockScreenNotifications');
    expect(extracted.runnerFeaturesEnabled).toBe(true);
    expect(extracted.coachModeEnabled).toBe(true);
    expect(extracted.ptModeEnabled).toBe(true);
    expect(extracted.runDistanceUnit).toBe('km');
    expect(extracted.defaultLineupMode).toBe('repeat');
    expect(extracted.isolationSetsPerLift).toBe(3);
    expect(extracted.weeklySessionGoal).toBe(5);
    expect(extracted.showExerciseImages).toBe(false);
    expect(extracted.ptFullAppTrialStartedAt).toBe('2026-12-13T16:00:00.000Z');
    expect(extracted.soundEnabled).toBe(false);
    expect(
      (extracted.gymProfileEquipment as { home?: { lat_pulldown?: boolean } })?.home
        ?.lat_pulldown
    ).toBe(true);
  });

  it('prefers valid remote extended preferences and falls back cleanly to local values when missing', () => {
    const local: UserSettings = {
      ...DEFAULT_SETTINGS,
      runnerFeaturesEnabled: false,
      coachModeEnabled: true,
      ptModeEnabled: true,
      defaultLineupMode: 'shuffle',
      weeklySessionGoal: 4,
    };

    const mergedFromRemote = mergeExtendedSettings(
      {
        runnerFeaturesEnabled: true,
        defaultLineupMode: 'repeat',
        isolationSetsPerLift: 4,
        weeklySessionGoal: 6,
        showExerciseImages: false,
        ptFullAppTrialStartedAt: '2026-12-13T17:30:00.000Z',
        gymProfileEquipment: {
          home: { lat_pulldown: true },
        },
      },
      local,
      'ppl',
      'normal'
    );
    expect(mergedFromRemote.runnerFeaturesEnabled).toBe(true);
    expect(mergedFromRemote.defaultLineupMode).toBe('repeat');
    expect(mergedFromRemote.isolationSetsPerLift).toBe(4);
    expect(mergedFromRemote.weeklySessionGoal).toBe(6);
    expect(mergedFromRemote.showExerciseImages).toBe(false);
    expect(mergedFromRemote.coachModeEnabled).toBe(true);
    expect(mergedFromRemote.ptModeEnabled).toBe(true);
    expect(mergedFromRemote.ptFullAppTrialStartedAt).toBe('2026-12-13T17:30:00.000Z');
    expect(mergedFromRemote.gymProfileEquipment?.home?.lat_pulldown).toBe(true);
    expect(mergedFromRemote.gymProfileEquipment?.home?.leg_press).toBe(false);

    // Legacy remote rows without preferences_json safely keep local values and runner split fallback
    const mergedLegacy = mergeExtendedSettings(undefined, local, 'runner', 'normal');
    expect(mergedLegacy.runnerFeaturesEnabled).toBe(true);
    expect(mergedLegacy.coachModeEnabled).toBe(true);
    expect(mergedLegacy.weeklySessionGoal).toBe(4);
  });
});
