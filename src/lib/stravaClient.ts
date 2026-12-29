import {
  formatWorkoutForStrava,
  type FormatWorkoutForStravaOptions,
} from '../engine/strava';
import type {
  ExerciseDef,
  StravaRunSummary,
  StravaStatus,
  Units,
  Workout,
} from '../types/workout';
import { getSupabaseClient } from './supabase';

async function invokeBridge<T>(body: Record<string, unknown>): Promise<T> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured.');

  const { data, error } = await sb.functions.invoke('strava-bridge', { body });
  if (error) {
    throw new Error(error.message || 'Strava request failed');
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as T;
}

export async function fetchStravaStatus(): Promise<StravaStatus> {
  return invokeBridge<StravaStatus>({ action: 'get_status' });
}

export async function getStravaAuthorizeUrl(redirectUri: string): Promise<string> {
  const res = await invokeBridge<{ url: string }>({
    action: 'get_authorize_url',
    redirectUri,
    useNonceState: true,
  });
  return res.url;
}

export async function exchangeStravaCode(
  code: string,
  scope?: string,
  state?: string | null
): Promise<StravaStatus> {
  return invokeBridge<StravaStatus>({
    action: 'exchange_code',
    code,
    scope,
    ...(state ? { state } : {}),
  });
}

export async function disconnectStrava(): Promise<StravaStatus> {
  return invokeBridge<StravaStatus>({ action: 'disconnect' });
}

export interface PostWorkoutToStravaResult {
  stravaActivityId: number | null;
  stravaUrl: string | null;
  alreadyPosted: boolean;
  structured?: boolean;
  pending?: boolean;
  uploadId?: number;
}

export async function postWorkoutToStrava(
  workout: Workout,
  exerciseMap: Record<string, ExerciseDef>,
  units: Units,
  options?: FormatWorkoutForStravaOptions
): Promise<PostWorkoutToStravaResult> {
  const formatted = formatWorkoutForStrava(workout, exerciseMap, units, options);

  let fitBase64: string | undefined;
  try {
    const { encodeWorkoutToFitBase64 } = await import('../engine/stravaFit');
    const encoded = encodeWorkoutToFitBase64(workout, exerciseMap, units);
    if (encoded) fitBase64 = encoded;
  } catch {
    // Non-fatal: fall back to text-only activity post on the Edge Function
  }

  return invokeBridge<PostWorkoutToStravaResult>({
    action: 'post_workout',
    workoutId: workout.id,
    name: formatted.name,
    startDateLocal: formatted.startDateLocal,
    startedAtIso: workout.startedAt,
    elapsedTimeSec: formatted.elapsedTimeSec,
    description: formatted.description,
    ...(fitBase64 ? { fitBase64 } : {}),
  });
}

export async function fetchRecentStravaRuns(
  days = 30,
  includeCycling = true
): Promise<StravaRunSummary[]> {
  const res = await invokeBridge<{ runs: StravaRunSummary[] }>({
    action: 'get_recent_runs',
    days,
    includeCycling,
  });
  return res.runs ?? [];
}
