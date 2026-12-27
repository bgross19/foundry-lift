import { describe, expect, it, vi } from 'vitest';
import {
  buildGarminRedirectUri,
  DEFAULT_GARMIN_STATUS,
  fetchGarminStatus,
  GARMIN_OAUTH_STATE_PREFIX,
  isGarminOAuthState,
  normalizeGarminStatus,
} from '../garminClient';
import { GARMIN_BRIDGE_ENABLED } from '../featureFlags';
import { NATIVE_OAUTH_CALLBACK_URL } from '../googleAuth';
import * as supabaseModule from '../supabase';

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

  it('enables GARMIN_BRIDGE_ENABLED, invokes garmin-bridge when enabled, and still gates when disabled', async () => {
    expect(GARMIN_BRIDGE_ENABLED).toBe(true);

    const getClientSpy = vi.spyOn(supabaseModule, 'getSupabaseClient');
    const gatedStatus = await fetchGarminStatus(false);
    expect(gatedStatus).toEqual(DEFAULT_GARMIN_STATUS);
    expect(getClientSpy).not.toHaveBeenCalled();

    const invokeMock = vi.fn().mockResolvedValueOnce({
      data: {
        configured: true,
        connected: false,
        garminUserId: null,
        permissions: [],
        connectedAt: null,
      },
      error: null,
    });
    getClientSpy.mockReturnValueOnce({
      auth: {
        getSession: vi.fn().mockResolvedValueOnce({
          data: { session: { access_token: 'test-token' } },
        }),
      },
      functions: {
        invoke: invokeMock,
      },
    } as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>);

    const liveStatus = await fetchGarminStatus();
    expect(invokeMock).toHaveBeenCalledWith('garmin-bridge', {
      body: { action: 'get_status' },
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(liveStatus).toEqual({
      ...DEFAULT_GARMIN_STATUS,
      configured: true,
    });
    getClientSpy.mockRestore();
  });
});
