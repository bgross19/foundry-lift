import { compilePlannedRunToIntervalsDsl } from '../engine/intervalsDsl';
import type {
  IntervalsStatus,
  PlannedWorkout,
  RunDistanceUnit,
  RunningPaceProfile,
} from '../types/running';
import { getSupabaseClient } from './supabase';

async function invokeIntervalsBridge<T>(body: Record<string, unknown>): Promise<T> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');

  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Sign in to Cloud Sync in Settings first.');
  }

  const { data, error } = await sb.functions.invoke('intervals-bridge', {
    body,
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (error) {
    throw new Error(error.message || 'Intervals bridge request failed');
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String((data as { error: unknown }).error));
  }
  return data as T;
}

export async function fetchIntervalsStatus(): Promise<IntervalsStatus> {
  return invokeIntervalsBridge<IntervalsStatus>({ action: 'status' });
}

export async function connectIntervalsApiKey(
  apiKey: string,
  athleteId = '0'
): Promise<IntervalsStatus> {
  return invokeIntervalsBridge<IntervalsStatus>({
    action: 'connect_api_key',
    apiKey,
    athleteId,
  });
}

export async function disconnectIntervals(): Promise<IntervalsStatus> {
  return invokeIntervalsBridge<IntervalsStatus>({ action: 'disconnect' });
}

export async function pushPlannedRunToIntervals(
  workout: PlannedWorkout,
  unit: RunDistanceUnit,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): Promise<{ synced: boolean; intervalsEventId: number | null }> {
  const description = compilePlannedRunToIntervalsDsl(
    workout,
    unit,
    paceProfile,
    cyclingFtpWatts
  );
  return invokeIntervalsBridge<{ synced: boolean; intervalsEventId: number | null }>({
    action: 'push_workout',
    plannedWorkoutId: workout.id,
    scheduledDate: workout.scheduledDate,
    sport: workout.sport,
    title: workout.title,
    description,
  });
}
