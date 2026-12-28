import { describe, expect, it, vi } from 'vitest';
import {
  buildGarminRedirectUri,
  DEFAULT_GARMIN_STATUS,
  fetchGarminStatus,
  FOUNDRY_GARMIN_WEB_REDIRECT_URL,
  GARMIN_OAUTH_STATE_PREFIX,
  isGarminOAuthState,
  normalizeGarminStatus,
} from '../garminClient';
import { GARMIN_BRIDGE_ENABLED } from '../featureFlags';
import * as supabaseModule from '../supabase';

describe('garminClient helpers', () => {
  it('recognizes Garmin OAuth PKCE state values accurately', () => {
    expect(isGarminOAuthState(`${GARMIN_OAUTH_STATE_PREFIX}abc123`)).toBe(true);
    expect(isGarminOAuthState('foundry_strava')).toBe(false);
    expect(isGarminOAuthState(null)).toBe(false);
    expect(isGarminOAuthState('')).toBe(false);
  });

  it('uses HTTPS web callback on web and falls back to hosted HTTPS URL on native/non-HTTP origins', () => {
    expect(buildGarminRedirectUri(false, 'https://app.foundrylift.com', '/')).toBe(
      'https://app.foundrylift.com/'
    );
    expect(buildGarminRedirectUri(true, 'capacitor://localhost', '/')).toBe(
      FOUNDRY_GARMIN_WEB_REDIRECT_URL
    );
    expect(buildGarminRedirectUri(false, 'com.foundrylift.app://auth-callback', '/')).toBe(
      FOUNDRY_GARMIN_WEB_REDIRECT_URL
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

  it('enables GARMIN_BRIDGE_ENABLED, invokes garmin-bridge when enabled, and extracts JSON error bodies', async () => {
    expect(GARMIN_BRIDGE_ENABLED).toBe(true);

    const getClientSpy = vi.spyOn(supabaseModule, 'getSupabaseClient');
    const gatedStatus = await fetchGarminStatus(false);
    expect(gatedStatus).toEqual(DEFAULT_GARMIN_STATUS);
    expect(getClientSpy).not.toHaveBeenCalled();

    const invokeMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          configured: true,
          connected: false,
          garminUserId: null,
          permissions: [],
          connectedAt: null,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          message: 'Edge Function returned a non-2xx status code',
          context: new Response(
            JSON.stringify({ error: 'Garmin workout upload failed (400): bad step' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          ),
        },
      });

    getClientSpy.mockReturnValue({
      auth: {
        getSession: vi.fn().mockResolvedValue({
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

    await expect(fetchGarminStatus()).rejects.toThrow(
      'Garmin workout upload failed (400): bad step'
    );
    getClientSpy.mockRestore();
  });
});
