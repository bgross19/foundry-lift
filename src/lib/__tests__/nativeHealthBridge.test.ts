import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockBridge, mockCapState } = vi.hoisted(() => ({
  mockBridge: {
    isAvailable: vi.fn(),
    requestAuthorization: vi.fn(),
    saveWorkout: vi.fn(),
    fetchLatestRecovery: vi.fn(),
  },
  mockCapState: {
    native: true,
    platform: 'android' as 'android' | 'ios' | 'web',
    pluginAvailable: true,
  },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockCapState.native,
    getPlatform: () => mockCapState.platform,
    isPluginAvailable: (name: string) =>
      mockCapState.pluginAvailable && name === 'FoundryHealthBridge',
  },
  registerPlugin: () => mockBridge,
}));

import {
  fetchNativeRecoverySnapshot,
  getNativeHealthPlatformInfo,
  getNativeHealthProvider,
  requestNativeHealthPermissions,
} from '../nativeHealthBridge';
import {
  computeWearableReadinessNote,
  formatRecoverySummaryBadge,
  shouldSuggestWearableRecoveryAction,
} from '../wearablesClient';

describe('nativeHealthBridge & Android Health Connect SleepSession wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCapState.native = true;
    mockCapState.platform = 'android';
    mockCapState.pluginAvailable = true;
  });

  it('resolves provider and platform info for Android Health Connect, iOS, and web', () => {
    expect(getNativeHealthProvider()).toBe('health_connect');
    expect(getNativeHealthPlatformInfo()).toMatchObject({
      isNative: true,
      platform: 'android',
      healthConnectSupported: true,
      appleWatchSupported: false,
    });

    mockCapState.platform = 'ios';
    expect(getNativeHealthProvider()).toBe('apple_health');

    mockCapState.native = false;
    mockCapState.platform = 'web';
    expect(getNativeHealthProvider()).toBeNull();
  });

  it('requests Health Connect permissions through FoundryHealthBridge', async () => {
    mockBridge.requestAuthorization.mockResolvedValueOnce({ granted: true });
    await expect(requestNativeHealthPermissions()).resolves.toEqual({ granted: true });
    expect(mockBridge.requestAuthorization).toHaveBeenCalledTimes(1);

    mockBridge.requestAuthorization.mockResolvedValueOnce({
      granted: false,
      error: 'Health Connect needs to be installed or updated on this device.',
    });
    await expect(requestNativeHealthPermissions()).resolves.toEqual({
      granted: false,
      error: 'Health Connect needs to be installed or updated on this device.',
    });
  });

  it('maps Health Connect SleepSession (<6h) into TrainView recovery guidance without HRV/RHR', async () => {
    mockBridge.fetchLatestRecovery.mockResolvedValueOnce({
      recordedDate: '2026-12-23',
      sleepDurationMin: 315,
    });

    const snapshot = await fetchNativeRecoverySnapshot();
    expect(snapshot).toEqual({
      provider: 'health_connect',
      recordedDate: '2026-12-23',
      readinessScore: null,
      sleepScore: null,
      sleepDurationMin: 315,
      hrvMs: null,
      restingHr: null,
      strainScore: null,
    });

    expect(formatRecoverySummaryBadge(snapshot!)).toBe('Health Connect · 5h 15m sleep');
    expect(computeWearableReadinessNote(snapshot!)).toEqual({
      level: 'low',
      message:
        'Under 6h sleep logged — consider a Deload or Mobility session and watch bar speed closely.',
    });
    expect(shouldSuggestWearableRecoveryAction(snapshot)).toBe(true);
  });

  it('returns null when Health Connect reports no recent SleepSession metrics', async () => {
    mockBridge.fetchLatestRecovery.mockResolvedValueOnce({});
    await expect(fetchNativeRecoverySnapshot()).resolves.toBeNull();

    mockBridge.fetchLatestRecovery.mockResolvedValueOnce({
      recordedDate: '2026-12-23',
      sleepDurationMin: 0,
    });
    await expect(fetchNativeRecoverySnapshot()).resolves.toBeNull();
  });

  it('keeps Android Health Connect plugin wired in MainActivity, manifest, and Gradle without HRV/RHR', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string;
    };

    const mainActivity = fs.readFileSync(
      new URL(
        '../../../android/app/src/main/java/com/foundrylift/app/MainActivity.java',
        import.meta.url
      ),
      'utf8'
    );
    expect(mainActivity).toContain('registerPlugin(FoundryHealthConnectPlugin.class)');

    const appGradle = fs.readFileSync(
      new URL('../../../android/app/build.gradle', import.meta.url),
      'utf8'
    );
    expect(appGradle).toContain("apply plugin: 'kotlin-android'");
    expect(appGradle).toContain('androidx.health.connect:connect-client');

    const manifest = fs.readFileSync(
      new URL('../../../android/app/src/main/AndroidManifest.xml', import.meta.url),
      'utf8'
    );
    expect(manifest).toContain('android.permission.health.WRITE_EXERCISE');
    expect(manifest).toContain('android.permission.health.READ_SLEEP');
    expect(manifest).toContain('androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE');
    expect(manifest).toContain('android.intent.action.VIEW_PERMISSION_USAGE');
    expect(manifest).toContain('com.google.android.apps.healthdata');
    const forbiddenTokens = new RegExp(
      ['HeartRate' + 'Variability', 'Resting' + 'HeartRate', 'READ_HEART_' + 'RATE'].join('|'),
      'i'
    );
    expect(manifest).not.toMatch(forbiddenTokens);

    const appPlugin = fs.readFileSync(
      new URL(
        '../../../android/app/src/main/java/com/foundrylift/app/FoundryHealthConnectPlugin.kt',
        import.meta.url
      ),
      'utf8'
    );
    const canonicalPlugin = fs.readFileSync(
      new URL('../../../native-plugins/android/FoundryHealthConnectPlugin.kt', import.meta.url),
      'utf8'
    );
    expect(appPlugin).toBe(canonicalPlugin);
    expect(appPlugin).toContain('@CapacitorPlugin(name = "FoundryHealthBridge")');
    expect(appPlugin).toContain('createRequestPermissionResultContract()');
    expect(appPlugin).toContain('SleepSessionRecord');
    expect(appPlugin).not.toMatch(forbiddenTokens);
  });
});
