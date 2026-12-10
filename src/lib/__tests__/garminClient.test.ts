import { describe, expect, it } from 'vitest';
import {
  buildGarminRedirectUri,
  DEFAULT_GARMIN_STATUS,
  GARMIN_OAUTH_STATE_PREFIX,
  isGarminOAuthState,
  normalizeGarminStatus,
} from '../garminClient';
import { NATIVE_OAUTH_CALLBACK_URL } from '../googleAuth';

describe('garminClient helpers', () => {
  it('recognizes Garmin OAuth PKCE state values accurately', () => {
    expect(isGarminOAuthState(`${GARMIN_OAUTH_STATE_PREFIX}abc123`)).toBe(true);
    expect(isGarminOAuthState('foundry_strava')).toBe(false);
    expect(isGarminOAuthState(null)).toBe(false);
    expect(isGarminOAuthState('')).toBe(false);
  });

  it('builds web and native Capacitor redirect URIs consistently', () => {
    expect(buildGarminRedirectUri(false, 'https://app.foundrylift.com', '/')).toBe(
      'https://app.foundrylift.com/'
    );
    expect(buildGarminRedirectUri(true, 'https://app.foundrylift.com', '/')).toBe(
      NATIVE_OAUTH_CALLBACK_URL
    );
  });

  it('normalizes malformed and partial Garmin status payloads safely', () => {
    expect(normalizeGarminStatus(null)).toEqual(DEFAULT_GARMIN_STATUS);
    expect(normalizeGarminStatus(undefined)).toEqual(DEFAULT_GARMIN_STATUS);

    expect(
      normalizeGarminStatus({
        configured: true,
        connected: true,
        garminUserId: 12345,
        permissions: ['ACTIVITY_EXPORT', 'WORKOUT_IMPORT'],
        connectedAt: '2026-12-10T14:00:00Z',
      })
    ).toEqual({
      configured: true,
      connected: true,
      garminUserId: '12345',
      permissions: ['ACTIVITY_EXPORT', 'WORKOUT_IMPORT'],
      connectedAt: '2026-12-10T14:00:00Z',
    });
  });
});
