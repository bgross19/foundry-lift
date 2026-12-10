import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, GYM_PROFILE_PRESETS, SPLITS } from '../../data/splits';
import {
  applyPendingOnboardingToSettings,
  consumePendingOnboarding,
  getGoogleOAuthRedirectUrl,
  handleNativeOAuthCallbackUrl,
  NATIVE_OAUTH_CALLBACK_URL,
  PENDING_ONBOARDING_TTL_MS,
  savePendingOnboarding,
} from '../googleAuth';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('googleAuth helpers', () => {
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('builds correct OAuth redirect URLs for web and native Capacitor platforms', () => {
    expect(
      getGoogleOAuthRedirectUrl(false, {
        origin: 'https://app.foundrylift.com',
        pathname: '/',
      })
    ).toBe('https://app.foundrylift.com/');
    expect(getGoogleOAuthRedirectUrl(true)).toBe(NATIVE_OAUTH_CALLBACK_URL);
  });

  it('round-trips pending onboarding state once and expires stale entries', () => {
    savePendingOnboarding({
      gymProfile: 'home',
      splitId: 'upper_lower',
      startingWeights: {
        barbellLower: 185,
        barbellUpperPush: 135,
        barbellUpperPull: 135,
        dumbbellCompound: 45,
        dumbbellIsolation: 25,
        machineBase: 120,
      },
      units: 'lbs',
      runnerEnabled: true,
    });

    const loaded = consumePendingOnboarding(Date.now());
    expect(loaded).not.toBeNull();
    expect(loaded?.gymProfile).toBe('home');
    expect(loaded?.splitId).toBe('upper_lower');
    expect(loaded?.runnerEnabled).toBe(true);
    expect(consumePendingOnboarding(Date.now())).toBeNull();

    savePendingOnboarding({
      gymProfile: 'school',
      splitId: 'ppl',
      startingWeights: null,
      units: 'kg',
      runnerEnabled: false,
    });
    const expired = consumePendingOnboarding(
      Date.now() + PENDING_ONBOARDING_TTL_MS + 1000
    );
    expect(expired).toBeNull();
  });

  it('applies pending onboarding choices and unit-scaled barbell defaults cleanly', () => {
    const kgResult = applyPendingOnboardingToSettings(
      { ...DEFAULT_SETTINGS, units: 'lbs' },
      {
        gymProfile: 'school',
        splitId: 'runner',
        startingWeights: {
          barbellLower: 100,
          barbellUpperPush: 70,
          barbellUpperPull: 70,
          dumbbellCompound: 22,
          dumbbellIsolation: 12,
          machineBase: 55,
        },
        units: 'kg',
        runnerEnabled: true,
        createdAt: Date.now(),
      }
    );
    expect(kgResult.activeGymProfile).toBe('school');
    expect(kgResult.equipment).toEqual(GYM_PROFILE_PRESETS.school.equipment);
    expect(kgResult.activeSplit).toBe('runner');
    expect(kgResult.liftsPerWorkout).toBe(SPLITS.runner.defaultLifts);
    expect(kgResult.units).toBe('kg');
    expect(kgResult.barbellWeight).toBe(20);
    expect(kgResult.maxDumbbellWeight).toBe(36);
    expect(kgResult.runnerFeaturesEnabled).toBe(true);
    expect(kgResult.startingWeights).toEqual({
      barbellLower: 100,
      barbellUpperPush: 70,
      barbellUpperPull: 70,
      dumbbellCompound: 22,
      dumbbellIsolation: 12,
      machineBase: 55,
    });

    const lbResult = applyPendingOnboardingToSettings(
      { ...DEFAULT_SETTINGS, units: 'kg' },
      {
        gymProfile: 'commercial',
        splitId: 'ppl',
        startingWeights: null,
        units: 'lbs',
        runnerEnabled: false,
        createdAt: Date.now(),
      }
    );
    expect(lbResult.units).toBe('lbs');
    expect(lbResult.barbellWeight).toBe(45);
    expect(lbResult.maxDumbbellWeight).toBe(80);
  });

  it('ignores external Strava and Garmin OAuth callbacks in native Google Auth deep-link handler', async () => {
    await expect(
      handleNativeOAuthCallbackUrl(
        'com.foundrylift.app://auth-callback?code=abc&state=foundry_strava'
      )
    ).resolves.toBe(false);
    await expect(
      handleNativeOAuthCallbackUrl(
        'com.foundrylift.app://auth-callback?code=xyz&state=foundry_garmin:token123'
      )
    ).resolves.toBe(false);
  });
});
