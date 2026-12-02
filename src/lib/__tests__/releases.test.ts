import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LATEST_RELEASE, RELEASES, shouldShowWhatsNew } from '../../data/releases';
import {
  clearLocalUserData,
  loadLastSeenRelease,
  loadRestTimer,
  saveLastSeenRelease,
  saveRestTimer,
} from '../storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('release notes and persisted rest timer', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines valid release notes with LATEST_RELEASE first', () => {
    expect(RELEASES.length).toBeGreaterThan(0);
    expect(LATEST_RELEASE).toBe(RELEASES[0]);
    for (const rel of RELEASES) {
      expect(rel.version).toMatch(/^\d+\.\d+\.\d+/);
      expect(rel.title.trim().length).toBeGreaterThan(0);
      expect(rel.highlights.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('computes shouldShowWhatsNew accurately across returning and new users', () => {
    expect(shouldShowWhatsNew(null, '2.4.0', false)).toBe(true);
    expect(shouldShowWhatsNew('2.3.0', '2.4.0', false)).toBe(true);
    expect(shouldShowWhatsNew('2.4.0', '2.4.0', false)).toBe(false);
    expect(shouldShowWhatsNew(null, '2.4.0', true)).toBe(false);
  });

  it('persists active rest timers by workoutId, expires stale timers, and isolates release version on sign-out', () => {
    const now = 1_700_000_000_000;
    saveRestTimer({
      workoutId: 'w-1',
      exerciseName: 'Barbell Bench Press',
      totalSec: 150,
      endsAtMs: now + 90_000,
      pausedRemainingSec: 90,
    });

    expect(loadRestTimer('w-1', now)?.exerciseName).toBe('Barbell Bench Press');
    expect(loadRestTimer('w-other', now)).toBeNull();
    // Once past endsAtMs, stale timer returns null and clears itself
    expect(loadRestTimer('w-1', now + 100_000)).toBeNull();
    expect(loadRestTimer('w-1', now)).toBeNull();

    saveRestTimer({
      workoutId: 'w-1',
      exerciseName: 'Pull-Ups',
      totalSec: 150,
      endsAtMs: now + 60_000,
      pausedRemainingSec: 60,
    });
    saveLastSeenRelease('2.4.0');

    clearLocalUserData();
    expect(loadRestTimer('w-1', now)).toBeNull();
    expect(loadLastSeenRelease()).toBe('2.4.0');
  });
});
