import { formatWorkoutForStrava } from '../engine/strava';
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
  });
  return res.url;
}

export async function exchangeStravaCode(
  code: string,
  scope?: string
): Promise<StravaStatus> {
  return invokeBridge<StravaStatus>({
    action: 'exchange_code',
    code,
    scope,
  });
}

export async function disconnectStrava(): Promise<StravaStatus> {
  return invokeBridge<StravaStatus>({ action: 'disconnect' });
}

export async function postWorkoutToStrava(
  workout: Workout,
  exerciseMap: Record<string, ExerciseDef>,
  units: Units
): Promise<{ stravaActivityId: number; stravaUrl: string; alreadyPosted: boolean }> {
  const formatted = formatWorkoutForStrava(workout, exerciseMap, units);
  return invokeBridge({
    action: 'post_workout',
    workoutId: workout.id,
    name: formatted.name,
    startDateLocal: formatted.startDateLocal,
    elapsedTimeSec: formatted.elapsedTimeSec,
    description: formatted.description,
  });
}

export async function fetchRecentStravaRuns(days = 7): Promise<StravaRunSummary[]> {
  const res = await invokeBridge<{ runs: StravaRunSummary[] }>({
    action: 'get_recent_runs',
    days,
  });
  return res.runs ?? [];
}
