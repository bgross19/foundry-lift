import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/splits';
import { loadSettings } from '../storage';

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

describe('opt-in runner features settings & migration', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults runnerFeaturesEnabled to false for new users', () => {
    expect(DEFAULT_SETTINGS.runnerFeaturesEnabled).toBe(false);
    expect(loadSettings().runnerFeaturesEnabled).toBe(false);
  });

  it('keeps runnerFeaturesEnabled false for legacy standard lifting settings', () => {
    localStorage.setItem(
      'foundry_settings_v1',
      JSON.stringify({ activeSplit: 'ppl', trainingModifier: 'normal' })
    );
    expect(loadSettings().runnerFeaturesEnabled).toBe(false);
  });

  it('auto-enables runnerFeaturesEnabled for legacy users on runner split or pre_long_run mode', () => {
    localStorage.setItem(
      'foundry_settings_v1',
      JSON.stringify({ activeSplit: 'runner', trainingModifier: 'normal' })
    );
    expect(loadSettings().runnerFeaturesEnabled).toBe(true);

    localStorage.setItem(
      'foundry_settings_v1',
      JSON.stringify({ activeSplit: 'ppl', trainingModifier: 'pre_long_run' })
    );
    expect(loadSettings().runnerFeaturesEnabled).toBe(true);
  });

  it('respects explicit runnerFeaturesEnabled true or false values', () => {
    localStorage.setItem(
      'foundry_settings_v1',
      JSON.stringify({
        activeSplit: 'runner',
        trainingModifier: 'pre_long_run',
        runnerFeaturesEnabled: false,
      })
    );
    expect(loadSettings().runnerFeaturesEnabled).toBe(false);

    localStorage.setItem(
      'foundry_settings_v1',
      JSON.stringify({
        activeSplit: 'ppl',
        trainingModifier: 'normal',
        runnerFeaturesEnabled: true,
      })
    );
    expect(loadSettings().runnerFeaturesEnabled).toBe(true);
  });
});
