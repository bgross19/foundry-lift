import { compilePlannedRunToWahooPlanJson } from '../engine/wahooPlans';
import type { PlannedWorkout, RunningPaceProfile } from '../types/running';
import {
  CLOUD_WEARABLE_PROVIDERS,
  DEFAULT_ALL_WEARABLE_STATUSES,
  type AllWearableStatuses,
  type CloudWearableProvider,
  type CloudWearableStatusMap,
  type NativeHealthProvider,
  type WearableProvider,
  type WearableRecoverySnapshot,
} from '../types/wearables';
import { NATIVE_OAUTH_CALLBACK_URL } from './googleAuth';
import { getSupabaseClient } from './supabase';

export const WEARABLE_OAUTH_STATE_PREFIX = 'foundry_wearable:';
const STORAGE_KEY = 'foundry_wearable_statuses_v1';

export const WEARABLE_PROVIDER_META: Record<
  CloudWearableProvider,
  { name: string; subtitle: string; setupHint: string }
> = {
  polar: {
    name: 'Polar Flow (AccessLink)',
    subtitle: 'Pulls Nightly Recharge readiness, HRV & sleep',
    setupHint: 'Instant self-service API at admin.polaraccesslink.com',
  },
  oura: {
    name: 'Oura Ring',
    subtitle: 'Syncs daily Readiness score, HRV & sleep stages',
    setupHint: 'Instant self-service OAuth app at cloud.ouraring.com',
  },
  whoop: {
    name: 'WHOOP',
    subtitle: 'Syncs daily Recovery score, HRV, resting HR & sleep',
    setupHint: 'Self-service Developer Dashboard at developer-dashboard.whoop.com',
  },
  coros: {
    name: 'COROS',
    subtitle: 'Direct watch training plan & workout sync (partner API)',
    setupHint: 'Awaiting COROS Partner API approval — Intervals.icu syncs COROS today',
  },
  wahoo: {
    name: 'Wahoo Cloud (Plans API)',
    subtitle: 'Pushes structured runs to Wahoo app & ELEMNT / RIVAL watches',
    setupHint: 'Self-service app & production review at developers.wahooligan.com',
  },
  fitbit: {
    name: 'Fitbit / Pixel Watch',
    subtitle: 'Syncs Fitbit & Pixel Watch sleep, HRV & resting HR on web',
    setupHint: 'Instant OAuth app registration at dev.fitbit.com',
  },
};

export const WEARABLE_PROVIDER_LABELS: Record<WearableProvider, string> = {
  polar: 'Polar Flow',
  oura: 'Oura Ring',
  whoop: 'WHOOP',
  coros: 'COROS',
  wahoo: 'Wahoo',
  fitbit: 'Fitbit',
  apple_health: 'Apple Health',
  health_connect: 'Health Connect',
};

export function isWearableOAuthState(state: string | null): boolean {
  return Boolean(state && state.startsWith(WEARABLE_OAUTH_STATE_PREFIX));
}

export function parseWearableOAuthProvider(
  state: string | null
): CloudWearableProvider | null {
  if (!state || !state.startsWith(WEARABLE_OAUTH_STATE_PREFIX)) return null;
  const rest = state.slice(WEARABLE_OAUTH_STATE_PREFIX.length);
  const candidate = rest.split(':')[0] as CloudWearableProvider;
  return CLOUD_WEARABLE_PROVIDERS.includes(candidate) ? candidate : null;
}

export function buildWearableRedirectUri(
  isNative: boolean,
  origin: string,
  pathname: string
): string {
  return isNative ? NATIVE_OAUTH_CALLBACK_URL : `${origin}${pathname}`;
}

export function normalizeWearableStatuses(raw: unknown): AllWearableStatuses {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_ALL_WEARABLE_STATUSES;
  }
  const obj = raw as Record<string, unknown>;
  const rawStatuses =
    obj.statuses && typeof obj.statuses === 'object'
      ? (obj.statuses as Record<string, unknown>)
      : {};

  const statuses = {} as CloudWearableStatusMap;
  for (const p of CLOUD_WEARABLE_PROVIDERS) {
    const item =
      rawStatuses[p] && typeof rawStatuses[p] === 'object'
        ? (rawStatuses[p] as Record<string, unknown>)
        : {};
    statuses[p] = {
      provider: p,
      configured: Boolean(item.configured),
      connected: Boolean(item.connected),
      externalUserId: item.externalUserId ? String(item.externalUserId) : null,
      connectedAt: item.connectedAt ? String(item.connectedAt) : null,
      lastSyncedAt: item.lastSyncedAt ? String(item.lastSyncedAt) : null,
    };
  }

  const rawRec =
    obj.latestRecovery && typeof obj.latestRecovery === 'object'
      ? (obj.latestRecovery as Record<string, unknown>)
      : null;

  const latestRecovery: WearableRecoverySnapshot | null = rawRec
    ? {
        provider: String(rawRec.provider ?? 'oura') as WearableProvider,
        recordedDate: String(rawRec.recordedDate ?? ''),
        readinessScore:
          rawRec.readinessScore != null ? Number(rawRec.readinessScore) : null,
        sleepScore: rawRec.sleepScore != null ? Number(rawRec.sleepScore) : null,
        sleepDurationMin:
          rawRec.sleepDurationMin != null ? Number(rawRec.sleepDurationMin) : null,
        hrvMs: rawRec.hrvMs != null ? Number(rawRec.hrvMs) : null,
        restingHr: rawRec.restingHr != null ? Number(rawRec.restingHr) : null,
        strainScore: rawRec.strainScore != null ? Number(rawRec.strainScore) : null,
        updatedAt: rawRec.updatedAt ? String(rawRec.updatedAt) : null,
      }
    : null;

  return { statuses, latestRecovery };
}

export function loadWearableStatuses(): AllWearableStatuses {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ALL_WEARABLE_STATUSES;
    return normalizeWearableStatuses(JSON.parse(raw));
  } catch {
    return DEFAULT_ALL_WEARABLE_STATUSES;
  }
}

export function saveWearableStatuses(statuses: AllWearableStatuses): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(statuses));
  } catch {
    // Best-effort cache
  }
}

async function invokeWearablesBridge<T>(body: Record<string, unknown>): Promise<T> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');

  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Sign in to Cloud Sync in Settings first.');
  }

  const { data, error } = await sb.functions.invoke('wearables-bridge', {
    body,
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (error) {
    throw new Error(error.message || 'Wearables bridge request failed');
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String((data as { error: unknown }).error));
  }
  return data as T;
}

export async function fetchWearableStatuses(): Promise<AllWearableStatuses> {
  const raw = await invokeWearablesBridge<unknown>({ action: 'get_statuses' });
  return normalizeWearableStatuses(raw);
}

export async function getWearableAuthorizeUrl(
  provider: CloudWearableProvider,
  redirectUri: string
): Promise<string> {
  const res = await invokeWearablesBridge<{ url: string }>({
    action: 'get_authorize_url',
    provider,
    redirectUri,
  });
  return res.url;
}

export async function exchangeWearableCode(
  provider: CloudWearableProvider,
  code: string,
  state: string
): Promise<AllWearableStatuses> {
  const raw = await invokeWearablesBridge<unknown>({
    action: 'exchange_code',
    provider,
    code,
    state,
  });
  return normalizeWearableStatuses(raw);
}

export async function syncWearableRecovery(
  provider: CloudWearableProvider
): Promise<AllWearableStatuses> {
  const raw = await invokeWearablesBridge<unknown>({
    action: 'sync_recovery',
    provider,
  });
  return normalizeWearableStatuses(raw);
}

export async function saveNativeRecoverySnapshot(
  provider: NativeHealthProvider,
  snapshot: WearableRecoverySnapshot
): Promise<AllWearableStatuses> {
  const raw = await invokeWearablesBridge<unknown>({
    action: 'save_native_recovery',
    provider,
    recordedDate: snapshot.recordedDate,
    readinessScore: snapshot.readinessScore,
    sleepScore: snapshot.sleepScore,
    sleepDurationMin: snapshot.sleepDurationMin,
    hrvMs: snapshot.hrvMs,
    restingHr: snapshot.restingHr,
    strainScore: snapshot.strainScore,
  });
  return normalizeWearableStatuses(raw);
}

export async function disconnectWearable(
  provider: CloudWearableProvider
): Promise<AllWearableStatuses> {
  const raw = await invokeWearablesBridge<unknown>({
    action: 'disconnect',
    provider,
  });
  return normalizeWearableStatuses(raw);
}

export async function pushPlannedRunToWahoo(
  workout: PlannedWorkout,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): Promise<{ synced: boolean; wahooPlanId: string | null; wahooWorkoutId: string | null }> {
  const workoutPayload = compilePlannedRunToWahooPlanJson(
    workout,
    paceProfile,
    cyclingFtpWatts
  );
  return invokeWearablesBridge<{
    synced: boolean;
    wahooPlanId: string | null;
    wahooWorkoutId: string | null;
  }>({
    action: 'push_wahoo_workout',
    provider: 'wahoo',
    plannedWorkoutId: workout.id,
    scheduledDate: workout.scheduledDate,
    workoutPayload,
  });
}

export function formatRecoverySummaryBadge(snapshot: WearableRecoverySnapshot): string {
  const providerName = WEARABLE_PROVIDER_LABELS[snapshot.provider] ?? snapshot.provider;
  const parts: string[] = [];

  if (snapshot.readinessScore != null) {
    parts.push(`${providerName} Readiness ${Math.round(snapshot.readinessScore)}`);
  } else {
    parts.push(providerName);
  }

  if (snapshot.hrvMs != null) {
    parts.push(`HRV ${Math.round(snapshot.hrvMs)} ms`);
  }

  if (snapshot.sleepDurationMin != null && snapshot.sleepDurationMin > 0) {
    const hrs = Math.floor(snapshot.sleepDurationMin / 60);
    const mins = snapshot.sleepDurationMin % 60;
    parts.push(`${hrs}h ${mins}m sleep`);
  } else if (snapshot.sleepScore != null) {
    parts.push(`Sleep ${Math.round(snapshot.sleepScore)}`);
  } else if (snapshot.restingHr != null) {
    parts.push(`RHR ${Math.round(snapshot.restingHr)} bpm`);
  }

  return parts.join(' · ');
}

export function computeWearableReadinessNote(
  snapshot: WearableRecoverySnapshot
): { level: 'high' | 'moderate' | 'low'; message: string } | null {
  if (snapshot.readinessScore != null) {
    if (snapshot.readinessScore < 60) {
      return {
        level: 'low',
        message: 'Low wearable readiness today — consider a Deload or Mobility session.',
      };
    }
    if (snapshot.readinessScore >= 82) {
      return {
        level: 'high',
        message: 'High recovery score — primed for heavy compounds or key run intervals.',
      };
    }
    return {
      level: 'moderate',
      message: 'Moderate recovery score — stay close to programmed target weights.',
    };
  }
  if (snapshot.sleepDurationMin != null && snapshot.sleepDurationMin > 0) {
    if (snapshot.sleepDurationMin < 360) {
      return {
        level: 'low',
        message:
          'Under 6h sleep logged — consider a Deload or Mobility session and watch bar speed closely.',
      };
    }
    if (snapshot.sleepDurationMin >= 420) {
      return {
        level: 'high',
        message: '7h+ sleep logged — primed for normal training loads.',
      };
    }
    return {
      level: 'moderate',
      message: '6–7h sleep logged — stay close to programmed target weights.',
    };
  }
  return null;
}

export function shouldSuggestWearableRecoveryAction(
  snapshot: WearableRecoverySnapshot | null
): boolean {
  if (!snapshot) return false;
  return computeWearableReadinessNote(snapshot)?.level === 'low';
}
