import { describe, expect, it } from 'vitest';
import { NATIVE_OAUTH_CALLBACK_URL } from '../googleAuth';
import {
  buildWearableRedirectUri,
  computeWearableReadinessNote,
  formatRecoverySummaryBadge,
  isWearableOAuthState,
  parseWearableOAuthProvider,
  shouldSuggestWearableRecoveryAction,
} from '../wearablesClient';

describe('wearablesClient helpers', () => {
  it('detects and parses wearable OAuth state parameters for polar, oura, whoop, coros, wahoo, and fitbit', () => {
    expect(isWearableOAuthState('foundry_wearable:oura:abc123')).toBe(true);
    expect(isWearableOAuthState('foundry_garmin:xyz')).toBe(false);
    expect(isWearableOAuthState('foundry_strava')).toBe(false);
    expect(isWearableOAuthState(null)).toBe(false);

    expect(parseWearableOAuthProvider('foundry_wearable:polar:111')).toBe('polar');
    expect(parseWearableOAuthProvider('foundry_wearable:oura:222')).toBe('oura');
    expect(parseWearableOAuthProvider('foundry_wearable:whoop:333')).toBe('whoop');
    expect(parseWearableOAuthProvider('foundry_wearable:coros:444')).toBe('coros');
    expect(parseWearableOAuthProvider('foundry_wearable:wahoo:555')).toBe('wahoo');
    expect(parseWearableOAuthProvider('foundry_wearable:fitbit:666')).toBe('fitbit');
    expect(parseWearableOAuthProvider('foundry_wearable:unknown:555')).toBeNull();
  });

  it('builds web and native OAuth redirect URIs', () => {
    expect(buildWearableRedirectUri(false, 'https://app.foundrylift.com', '/')).toBe(
      'https://app.foundrylift.com/'
    );
    expect(buildWearableRedirectUri(true, 'https://localhost', '/')).toBe(
      NATIVE_OAUTH_CALLBACK_URL
    );
  });

  it('formats recovery summary badges and readiness guidance cues cleanly', () => {
    const highSnap = {
      provider: 'oura' as const,
      recordedDate: '2026-12-14',
      readinessScore: 86,
      sleepScore: 88,
      sleepDurationMin: 455,
      hrvMs: 64,
      restingHr: 51,
      strainScore: null,
    };
    expect(formatRecoverySummaryBadge(highSnap)).toBe(
      'Oura Ring Readiness 86 · HRV 64 ms · 7h 35m sleep'
    );
    expect(computeWearableReadinessNote(highSnap)?.level).toBe('high');
    expect(shouldSuggestWearableRecoveryAction(highSnap)).toBe(false);
    expect(shouldSuggestWearableRecoveryAction(null)).toBe(false);

    const lowSnap = {
      provider: 'whoop' as const,
      recordedDate: '2026-12-14',
      readinessScore: 42,
      sleepScore: 54,
      sleepDurationMin: 310,
      hrvMs: 31,
      restingHr: 64,
      strainScore: 16.5,
    };
    expect(computeWearableReadinessNote(lowSnap)?.level).toBe('low');
    expect(shouldSuggestWearableRecoveryAction(lowSnap)).toBe(true);

    const shortSleepFitbit = {
      provider: 'fitbit' as const,
      recordedDate: '2026-12-14',
      readinessScore: null,
      sleepScore: 62,
      sleepDurationMin: 320,
      hrvMs: 38,
      restingHr: 61,
      strainScore: null,
    };
    expect(shouldSuggestWearableRecoveryAction(shortSleepFitbit)).toBe(true);

    const sleepOnlyHealthConnect = {
      provider: 'health_connect' as const,
      recordedDate: '2026-12-23',
      readinessScore: null,
      sleepScore: null,
      sleepDurationMin: 315,
      hrvMs: null,
      restingHr: null,
      strainScore: null,
    };
    expect(formatRecoverySummaryBadge(sleepOnlyHealthConnect)).toBe(
      'Health Connect · 5h 15m sleep'
    );
    expect(computeWearableReadinessNote(sleepOnlyHealthConnect)?.level).toBe('low');
    expect(computeWearableReadinessNote(sleepOnlyHealthConnect)?.message).toContain('Deload or Mobility');
    expect(shouldSuggestWearableRecoveryAction(sleepOnlyHealthConnect)).toBe(true);

    const sevenPlusSleepHealthConnect = {
      ...sleepOnlyHealthConnect,
      sleepDurationMin: 440,
    };
    expect(computeWearableReadinessNote(sevenPlusSleepHealthConnect)?.level).toBe('high');
    expect(shouldSuggestWearableRecoveryAction(sevenPlusSleepHealthConnect)).toBe(false);

    const sixHourSleepHealthConnect = {
      ...sleepOnlyHealthConnect,
      sleepDurationMin: 380,
    };
    expect(computeWearableReadinessNote(sixHourSleepHealthConnect)?.level).toBe('moderate');
    expect(shouldSuggestWearableRecoveryAction(sixHourSleepHealthConnect)).toBe(false);
  });
});
