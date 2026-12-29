import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  buildNativeHealthStrengthPayload,
  compilePlannedRunToAppleWorkoutKit,
  type AppleWorkoutKitPlanPayload,
  type NativeHealthWorkoutPayload,
} from '../engine/appleWorkoutKit';
import type { PlannedWorkout, RunningPaceProfile } from '../types/running';
import type { WearableRecoverySnapshot } from '../types/wearables';
import type { Workout } from '../types/workout';
import { getNativePlatform, isNativePlatform } from './nativePlatform';

interface FoundryHealthBridgePlugin {
  isAvailable(): Promise<{ available: boolean; sdkStatus?: number; platform: string }>;
  requestAuthorization(): Promise<{ granted: boolean; error?: string }>;
  saveWorkout(payload: NativeHealthWorkoutPayload): Promise<{ saved: boolean }>;
  fetchLatestRecovery(): Promise<{
    recordedDate?: string;
    readinessScore?: number | null;
    sleepScore?: number | null;
    sleepDurationMin?: number | null;
    hrvMs?: number | null;
    restingHr?: number | null;
  } | null>;
}

interface FoundryWorkoutKitPlugin {
  isSupported(): Promise<{ supported: boolean }>;
  scheduleWorkout(options: {
    workout: AppleWorkoutKitPlanPayload;
  }): Promise<{ scheduled: boolean }>;
}

const FoundryHealthBridge = registerPlugin<FoundryHealthBridgePlugin>('FoundryHealthBridge');
const FoundryWorkoutKit = registerPlugin<FoundryWorkoutKitPlugin>('FoundryWorkoutKit');

export interface NativeHealthPlatformInfo {
  isNative: boolean;
  platform: 'ios' | 'android' | 'web';
  label: string;
  appleWatchSupported: boolean;
  healthConnectSupported: boolean;
}

export function getNativeHealthPlatformInfo(): NativeHealthPlatformInfo {
  const native = isNativePlatform();
  const platform = getNativePlatform();
  const pluginPresent =
    native && Capacitor.isPluginAvailable('FoundryHealthBridge');

  if (platform === 'ios') {
    return {
      isNative: native,
      platform: 'ios',
      label: 'Apple Health & Apple Watch (HealthKit + WorkoutKit)',
      appleWatchSupported: native && (pluginPresent || Capacitor.isPluginAvailable('FoundryWorkoutKit')),
      healthConnectSupported: false,
    };
  }
  if (platform === 'android') {
    return {
      isNative: native,
      platform: 'android',
      label: 'Google Health Connect (Pixel / Galaxy / Wear OS)',
      appleWatchSupported: false,
      healthConnectSupported: native && pluginPresent,
    };
  }
  return {
    isNative: false,
    platform: 'web',
    label: 'Apple Health (iOS) & Health Connect (Android)',
    appleWatchSupported: false,
    healthConnectSupported: false,
  };
}

export async function requestNativeHealthPermissions(): Promise<{
  granted: boolean;
  error?: string;
}> {
  if (!isNativePlatform()) {
    return {
      granted: false,
      error: 'Apple Health & Health Connect require the Foundry iOS or Android mobile app.',
    };
  }
  if (!Capacitor.isPluginAvailable('FoundryHealthBridge')) {
    return {
      granted: false,
      error:
        'Native Health plugin is not bundled in this binary yet (see docs/mobile-launch/apple-and-android-health-setup.md).',
    };
  }
  try {
    return await FoundryHealthBridge.requestAuthorization();
  } catch (err) {
    return {
      granted: false,
      error: err instanceof Error ? err.message : 'Health permission request failed.',
    };
  }
}

export async function exportCompletedWorkoutToNativeHealth(
  workout: Workout
): Promise<{ saved: boolean; error?: string }> {
  if (!isNativePlatform() || !Capacitor.isPluginAvailable('FoundryHealthBridge')) {
    return { saved: false };
  }
  try {
    const payload = buildNativeHealthStrengthPayload(workout);
    return await FoundryHealthBridge.saveWorkout(payload);
  } catch (err) {
    return {
      saved: false,
      error: err instanceof Error ? err.message : 'Unable to save workout to native health store.',
    };
  }
}

export async function pushPlannedRunToAppleWatch(
  workout: PlannedWorkout,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): Promise<{ scheduled: boolean; error?: string }> {
  if (getNativePlatform() !== 'ios' || !isNativePlatform()) {
    return {
      scheduled: false,
      error: 'Apple Watch push requires the Foundry iOS app.',
    };
  }
  if (!Capacitor.isPluginAvailable('FoundryWorkoutKit')) {
    return {
      scheduled: false,
      error: 'FoundryWorkoutKit plugin is not bundled in Xcode yet.',
    };
  }
  try {
    const compiled = compilePlannedRunToAppleWorkoutKit(
      workout,
      paceProfile,
      cyclingFtpWatts
    );
    return await FoundryWorkoutKit.scheduleWorkout({ workout: compiled });
  } catch (err) {
    return {
      scheduled: false,
      error: err instanceof Error ? err.message : 'Failed scheduling Apple Watch workout.',
    };
  }
}

export function getNativeHealthProvider(): 'apple_health' | 'health_connect' | null {
  if (!isNativePlatform()) return null;
  const platform = getNativePlatform();
  if (platform === 'ios') return 'apple_health';
  if (platform === 'android') return 'health_connect';
  return null;
}

export async function fetchNativeRecoverySnapshot(): Promise<WearableRecoverySnapshot | null> {
  if (!isNativePlatform() || !Capacitor.isPluginAvailable('FoundryHealthBridge')) {
    return null;
  }
  const provider = getNativeHealthProvider();
  if (!provider) return null;

  try {
    const raw = await FoundryHealthBridge.fetchLatestRecovery();
    if (!raw) return null;
    const sleepDurationMin =
      raw.sleepDurationMin != null && raw.sleepDurationMin > 0
        ? raw.sleepDurationMin
        : null;
    const readinessScore = raw.readinessScore ?? null;
    const sleepScore = raw.sleepScore ?? null;
    const hrvMs = raw.hrvMs ?? null;
    const restingHr = raw.restingHr ?? null;
    if (
      sleepDurationMin == null &&
      readinessScore == null &&
      sleepScore == null &&
      hrvMs == null &&
      restingHr == null
    ) {
      return null;
    }
    const nowLocal = new Date();
    const localDateFallback = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
    return {
      provider,
      recordedDate: raw.recordedDate ?? localDateFallback,
      readinessScore,
      sleepScore,
      sleepDurationMin,
      hrvMs,
      restingHr,
      strainScore: null,
    };
  } catch {
    return null;
  }
}
