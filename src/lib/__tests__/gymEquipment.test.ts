import { describe, expect, it } from 'vitest';
import { buildExerciseMap } from '../../data/exercises';
import {
  applyEquipmentMutation,
  COMMERCIAL_GYM_EQUIPMENT,
  countEnabledEquipment,
  DEFAULT_SETTINGS,
  EQUIPMENT_CATEGORIES,
  getGymProfileEquipment,
  GRANULAR_MACHINE_KEYS,
  HOME_GYM_EQUIPMENT,
  isGymProfileCustomized,
  normalizeEquipmentMap,
  resetGymProfileToDefault,
} from '../../data/splits';
import { isExerciseAvailable } from '../../engine/generator';
import type { UserSettings } from '../../types/workout';

describe('granular gym equipment & saved per-profile customization', () => {
  it('migrates legacy machine boolean cleanly while respecting explicit granular overrides', () => {
    const legacyOn = normalizeEquipmentMap({ machine: true });
    for (const key of GRANULAR_MACHINE_KEYS) {
      expect(legacyOn[key]).toBe(true);
    }
    expect(legacyOn.machine).toBe(true);

    const legacyOff = normalizeEquipmentMap(
      { machine: false },
      COMMERCIAL_GYM_EQUIPMENT
    );
    for (const key of GRANULAR_MACHINE_KEYS) {
      expect(legacyOff[key]).toBe(false);
    }
    expect(legacyOff.machine).toBe(false);

    const selectiveHome = normalizeEquipmentMap(
      { machine: false, lat_pulldown: true },
      HOME_GYM_EQUIPMENT
    );
    expect(selectiveHome.lat_pulldown).toBe(true);
    expect(selectiveHome.leg_press).toBe(false);
    // Legacy generic machine flag remains true if any granular machine is present
    expect(selectiveHome.machine).toBe(true);
  });

  it('auto-saves equipment customizations per gym profile and resets cleanly', () => {
    let settings: UserSettings = {
      ...DEFAULT_SETTINGS,
      activeGymProfile: 'home',
      equipment: { ...HOME_GYM_EQUIPMENT },
    };

    expect(isGymProfileCustomized(settings, 'home')).toBe(false);

    // Enable Lat Pulldown + Leg Curl under Home Gym
    settings = applyEquipmentMutation(settings, {
      lat_pulldown: true,
      leg_curl: true,
    });
    expect(settings.activeGymProfile).toBe('home');
    expect(isGymProfileCustomized(settings, 'home')).toBe(true);
    expect(settings.gymProfileEquipment?.home?.lat_pulldown).toBe(true);
    expect(settings.gymProfileEquipment?.home?.leg_curl).toBe(true);

    // Switching to Commercial Gym loads commercial defaults without losing Home customization
    settings = {
      ...settings,
      activeGymProfile: 'commercial',
      equipment: getGymProfileEquipment(settings, 'commercial'),
    };
    expect(isGymProfileCustomized(settings, 'commercial')).toBe(false);
    expect(settings.equipment.leg_press).toBe(true);

    // Disable Calf Machine under Commercial Gym and verify it stays under Commercial
    settings = applyEquipmentMutation(settings, { calf_machine: false });
    expect(settings.activeGymProfile).toBe('commercial');
    expect(isGymProfileCustomized(settings, 'commercial')).toBe(true);
    expect(settings.gymProfileEquipment?.commercial?.calf_machine).toBe(false);

    // Switching back to Home Gym restores Home's saved Lat Pulldown + Leg Curl
    settings = {
      ...settings,
      activeGymProfile: 'home',
      equipment: getGymProfileEquipment(settings, 'home'),
    };
    expect(settings.equipment.lat_pulldown).toBe(true);
    expect(settings.equipment.leg_curl).toBe(true);
    expect(settings.equipment.leg_press).toBe(false);

    // Resetting Home Gym returns to default preset and preserves Commercial customization
    settings = resetGymProfileToDefault(settings, 'home');
    expect(isGymProfileCustomized(settings, 'home')).toBe(false);
    expect(settings.equipment.lat_pulldown).toBe(false);
    expect(isGymProfileCustomized(settings, 'commercial')).toBe(true);
  });

  it('filters exercises using individual granular machines and counts enabled categories accurately', () => {
    const customHome = normalizeEquipmentMap(
      { ...HOME_GYM_EQUIPMENT, lat_pulldown: true },
      HOME_GYM_EQUIPMENT
    );

    const exMap = buildExerciseMap();
    const pulldown = exMap['lat_pulldown']!;
    const legPress = exMap['leg_press']!;
    const pecDeck = exMap['pec_deck']!;

    expect(isExerciseAvailable(pulldown, customHome)).toBe(true);
    expect(isExerciseAvailable(legPress, customHome)).toBe(false);
    expect(isExerciseAvailable(pecDeck, customHome)).toBe(false);

    expect(EQUIPMENT_CATEGORIES).toHaveLength(4);
    expect(countEnabledEquipment(COMMERCIAL_GYM_EQUIPMENT)).toBe(24);
  });
});
