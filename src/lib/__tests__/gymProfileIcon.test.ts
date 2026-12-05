import { describe, expect, it } from 'vitest';
import { getGymProfileIcon, GYM_PROFILE_ICONS } from '../../components/GymProfileIcon';
import type { GymProfileId } from '../../types/workout';

const ALL_PROFILES: GymProfileId[] = [
  'school',
  'commercial',
  'home',
  'bodyweight',
  'custom',
];

describe('GymProfileIcon mapping', () => {
  it('assigns a defined, unique icon component to each gym profile', () => {
    const resolved = ALL_PROFILES.map((profile) => {
      const icon = getGymProfileIcon(profile);
      expect(icon).toBeDefined();
      expect(GYM_PROFILE_ICONS[profile]).toBe(icon);
      return icon;
    });

    expect(new Set(resolved).size).toBe(ALL_PROFILES.length);
  });
});
