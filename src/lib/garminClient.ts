import { compilePlannedWorkoutToGarminTrainingJson } from '../engine/garminTraining';
import type {
  GarminStatus,
  PlannedWorkout,
  RunningPaceProfile,
} from '../types/running';
import type { ExerciseDef, StravaRunSummary, Units, Workout } from '../types/workout';
import { GARMIN_BRIDGE_ENABLED } from './featureFlags';
import {
  computeGarminWorkoutSyncHash,
  type GarminWindowPushItem,
  type GarminWindowUnscheduleItem,
} from './garminAutoSync';
import { getSupabaseClient } from './supabase';

export const GARMIN_OAUTH_STATE_PREFIX = 'foundry_garmin:';
export const FOUNDRY_GARMIN_WEB_REDIRECT_URL = 'https://app.foundrylift.com/';

export const DEFAULT_GARMIN_STATUS: GarminStatus = {
  configured: false,
  connected: false,
  garminUserId: null,
  permissions: [],
  connectedAt: null,
};

export interface GarminWindowSyncResultItem {
  plannedWorkoutId: string;
  garminWorkoutId: string | null;
  garminScheduleId: string | null;
  garminSyncedHash: string | null;
  error?: string;
}

export function isGarminOAuthState(state: string | null): boolean {
  return Boolean(state && state.startsWith(GARMIN_OAUTH_STATE_PREFIX));
}

export function buildGarminRedirectUri(
  isNative: boolean,
  origin: string,
  pathname: string
): string {
  if (isNative || !/^https?:\/\//i.test(origin)) {
    return FOUNDRY_GARMIN_WEB_REDIRECT_URL;
  }
  return `${origin}${pathname}`;
}

export function normalizeGarminStatus(raw: unknown): GarminStatus {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_GARMIN_STATUS };
  }
  const obj = raw as Record<string, unknown>;
  const permissions = Array.isArray(obj.permissions)
    ? obj.permissions.map(String)
    : [];
  return {
    configured: Boolean(obj.configured),
    connected: Boolean(obj.connected),
    garminUserId: obj.garminUserId ? String(obj.garminUserId) : null,
    permissions,
    connectedAt: obj.connectedAt ? String(obj.connectedAt) : null,
  };
}

async function extractEdgeFunctionErrorMessage(error: unknown): Promise<string> {
  if (error && typeof error === 'object') {
    const context = (
      error as {
        context?: { json?: () => Promise<unknown>; text?: () => Promise<string> };
      }
    ).context;
    if (context && typeof context.json === 'function') {
      try {
        const body = await context.json();
        if (body && typeof body === 'object' && 'error' in body && body.error) {
          return String((body as { error: unknown }).error);
        }
      } catch {
        // Fall through to generic message
      }
    }
    if ('message' in error && (error as { message?: unknown }).message) {
      return String((error as { message: unknown }).message);
    }
  }
  return 'Garmin bridge request failed';
}

async function invokeGarminBridge<T>(body: Record<string, unknown>): Promise<T> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');

  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Sign in to Cloud Sync in Settings first.');
  }

  const { data, error } = await sb.functions.invoke('garmin-bridge', {
    body,
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (error) {
    throw new Error(await extractEdgeFunctionErrorMessage(error));
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String((data as { error: unknown }).error));
  }
  return data as T;
}

export async function fetchGarminStatus(
  bridgeEnabled: boolean = GARMIN_BRIDGE_ENABLED
): Promise<GarminStatus> {
  if (!bridgeEnabled) {
    return { ...DEFAULT_GARMIN_STATUS };
  }
  const raw = await invokeGarminBridge<unknown>({ action: 'get_status' });
  return normalizeGarminStatus(raw);
}

export async function getGarminAuthorizeUrl(redirectUri: string): Promise<string> {
  const res = await invokeGarminBridge<{ url: string }>({
    action: 'get_authorize_url',
    redirectUri,
  });
  return res.url;
}

export async function exchangeGarminCode(
  code: string,
  state: string
): Promise<GarminStatus> {
  const raw = await invokeGarminBridge<unknown>({
    action: 'exchange_code',
    code,
    state,
  });
  return normalizeGarminStatus(raw);
}

export async function disconnectGarmin(): Promise<GarminStatus> {
  const raw = await invokeGarminBridge<unknown>({ action: 'disconnect' });
  return normalizeGarminStatus(raw);
}

export async function pushPlannedWorkoutToGarmin(
  workout: PlannedWorkout,
  options?: {
    paceProfile?: RunningPaceProfile | null;
    cyclingFtpWatts?: number | null;
    units?: Units;
    exerciseMap?: Record<string, ExerciseDef>;
    fallbackStrengthSnapshot?: Workout | null;
  }
): Promise<{
  synced: boolean;
  garminWorkoutId: string | null;
  garminScheduleId: string | null;
  garminSyncedHash: string | null;
}> {
  const workoutPayload = compilePlannedWorkoutToGarminTrainingJson(workout, options);
  const syncHash = computeGarminWorkoutSyncHash(workout.scheduledDate, workoutPayload);
  return invokeGarminBridge<{
    synced: boolean;
    garminWorkoutId: string | null;
    garminScheduleId: string | null;
    garminSyncedHash: string | null;
  }>({
    action: 'push_workout',
    plannedWorkoutId: workout.id,
    scheduledDate: workout.scheduledDate,
    workoutPayload,
    syncHash,
    ...(workout.garminScheduleId
      ? { existingGarminScheduleId: workout.garminScheduleId }
      : {}),
    ...(workout.garminWorkoutId
      ? { existingGarminWorkoutId: workout.garminWorkoutId }
      : {}),
  });
}

export async function pushPlannedRunToGarmin(
  workout: PlannedWorkout,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): Promise<{
  synced: boolean;
  garminWorkoutId: string | null;
  garminScheduleId: string | null;
  garminSyncedHash: string | null;
}> {
  return pushPlannedWorkoutToGarmin(workout, { paceProfile, cyclingFtpWatts });
}

export async function unscheduleGarminWorkout(params: {
  plannedWorkoutId?: string;
  garminScheduleId?: string | null;
  garminWorkoutId?: string | null;
}): Promise<{ unscheduled: boolean }> {
  return invokeGarminBridge<{ unscheduled: boolean }>({
    action: 'unschedule_workout',
    ...(params.plannedWorkoutId ? { plannedWorkoutId: params.plannedWorkoutId } : {}),
    ...(params.garminScheduleId ? { garminScheduleId: params.garminScheduleId } : {}),
    ...(params.garminWorkoutId ? { garminWorkoutId: params.garminWorkoutId } : {}),
  });
}

export async function syncGarminWindowBatch(params: {
  items: GarminWindowPushItem[];
  unschedules: GarminWindowUnscheduleItem[];
  timezone?: string;
}): Promise<{
  synced: boolean;
  rateLimited?: boolean;
  retryAfterSec?: number;
  results: GarminWindowSyncResultItem[];
  unscheduledIds: string[];
}> {
  return invokeGarminBridge<{
    synced: boolean;
    rateLimited?: boolean;
    retryAfterSec?: number;
    results: GarminWindowSyncResultItem[];
    unscheduledIds: string[];
  }>({
    action: 'sync_window',
    items: params.items,
    unschedules: params.unschedules,
    ...(params.timezone ? { timezone: params.timezone } : {}),
  });
}

export interface GarminActivitySummaryRow {
  garmin_activity_id: string;
  activity_type: string;
  name: string;
  start_time_sec: number;
  duration_sec: number;
  distance_meters: number;
  average_hr: number | null;
  max_hr: number | null;
  elevation_gain_meters: number | null;
  raw_summary?: Record<string, unknown> | null;
}

function hashString32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h & 0x7fffffff;
}

export function toGarminSyntheticActivityId(garminActivityId: string): number {
  const trimmed = String(garminActivityId ?? '').trim();
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER) {
      return -n;
    }
  }
  const hashed = hashString32(trimmed || 'garmin');
  return -(hashed || 1);
}

function mapGarminActivityTypeToSportType(activityType: string): string | null {
  const upper = String(activityType ?? '').toUpperCase();
  if (upper.includes('TRAIL_RUN')) return 'TrailRun';
  if (upper.includes('TREADMILL') || upper.includes('VIRTUAL_RUN')) return 'VirtualRun';
  if (upper.includes('RUN') || upper.includes('TRACK')) return 'Run';
  if (upper.includes('GRAVEL')) return 'GravelRide';
  if (upper.includes('MTB') || upper.includes('MOUNTAIN_BIK')) return 'MountainBikeRide';
  if (upper.includes('VIRTUAL_RIDE') || upper.includes('INDOOR_CYCLING')) return 'VirtualRide';
  if (upper.includes('CYCL') || upper.includes('BIK')) return 'Ride';
  return null;
}

export async function fetchRecentGarminActivities(
  days = 30
): Promise<GarminActivitySummaryRow[]> {
  const res = await invokeGarminBridge<{ runs?: GarminActivitySummaryRow[] }>({
    action: 'get_recent_runs',
    days,
  });
  return Array.isArray(res?.runs) ? res.runs : [];
}

export function mapGarminActivitiesToRunSummaries(
  rows: GarminActivitySummaryRow[]
): StravaRunSummary[] {
  const out: StravaRunSummary[] = [];
  for (const row of rows) {
    const sportType = mapGarminActivityTypeToSportType(row.activity_type);
    if (!sportType) continue;
    const gActId = String(row.garmin_activity_id ?? '').trim();
    const startSec = Number(row.start_time_sec ?? 0);
    if (!gActId || !Number.isFinite(startSec) || startSec <= 0) continue;

    const raw =
      row.raw_summary && typeof row.raw_summary === 'object' ? row.raw_summary : null;
    const rawWatts = raw?.averagePowerInWatts ?? raw?.avgPower ?? null;
    const averageWatts =
      rawWatts != null && Number.isFinite(Number(rawWatts)) && Number(rawWatts) > 0
        ? Math.round(Number(rawWatts))
        : null;

    out.push({
      id: toGarminSyntheticActivityId(gActId),
      name: row.name?.trim() || (sportType.includes('Ride') ? 'Garmin Ride' : 'Garmin Run'),
      sportType,
      startDate: new Date(startSec * 1000).toISOString(),
      distanceMeters: Number(row.distance_meters ?? 0),
      movingTimeSec: Math.round(Number(row.duration_sec ?? 0)),
      elapsedTimeSec: Math.round(Number(row.duration_sec ?? 0)),
      elevationGainMeters: Number(row.elevation_gain_meters ?? 0),
      sufferScore: null,
      averageHeartrate:
        row.average_hr != null && Number(row.average_hr) > 0
          ? Math.round(Number(row.average_hr))
          : null,
      averageWatts,
      workoutType: null,
      source: 'garmin',
      garminActivityId: gActId,
    });
  }
  return out.sort(
    (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
  );
}

/**
 * Merges Strava and Garmin run/ride summaries while deduplicating activities
 * recorded by both platforms (within ±10 min start and ±10% or ±250m distance).
 * Strava entries take precedence when duplicated because they may carry segments/links.
 */
export function mergeStravaAndGarminRuns(
  stravaRuns: StravaRunSummary[],
  garminRuns: StravaRunSummary[]
): StravaRunSummary[] {
  if (garminRuns.length === 0) return stravaRuns;
  if (stravaRuns.length === 0) {
    return [...garminRuns].sort(
      (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
    );
  }

  const isRideType = (st: string) => st.toLowerCase().includes('ride');
  const MAX_TIME_DIFF_MS = 10 * 60 * 1000;

  const uniqueGarmin = garminRuns.filter((g) => {
    const gStart = Date.parse(g.startDate);
    const gIsRide = isRideType(g.sportType);
    if (!Number.isFinite(gStart)) return false;

    const dup = stravaRuns.some((s) => {
      if (isRideType(s.sportType) !== gIsRide) return false;
      const sStart = Date.parse(s.startDate);
      if (!Number.isFinite(sStart)) return false;
      if (Math.abs(sStart - gStart) > MAX_TIME_DIFF_MS) return false;
      const distDiff = Math.abs((s.distanceMeters || 0) - (g.distanceMeters || 0));
      const distTol = Math.max(250, Math.max(s.distanceMeters || 0, g.distanceMeters || 0) * 0.1);
      return distDiff <= distTol;
    });
    return !dup;
  });

  return [...stravaRuns, ...uniqueGarmin].sort(
    (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
  );
}
