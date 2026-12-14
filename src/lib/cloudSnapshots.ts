import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  ExercisePreference,
  UserSettings,
  Workout,
} from '../types/workout';
import { getSupabaseClient } from './supabase';

export interface CloudSnapshotPayload {
  exportedAt: string;
  settings: UserSettings;
  workouts: Workout[];
  plannedWorkouts: PlannedWorkout[];
  preferences: Record<string, ExercisePreference>;
  customExercises: ExerciseDef[];
}

export interface CloudSnapshotSummary {
  id: string;
  label: string;
  workoutCount: number;
  plannedCount: number;
  createdAt: string;
}

const MAX_CLOUD_SNAPSHOTS = 10;

export async function listCloudSnapshots(userId: string): Promise<CloudSnapshotSummary[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];

  const { data, error } = await sb
    .from('user_cloud_snapshots')
    .select('id, label, workout_count, planned_count, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(MAX_CLOUD_SNAPSHOTS);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    label: String(row.label ?? 'Manual Snapshot'),
    workoutCount: Number(row.workout_count ?? 0),
    plannedCount: Number(row.planned_count ?? 0),
    createdAt: String(row.created_at),
  }));
}

export async function createCloudSnapshot(params: {
  userId: string;
  label?: string;
  payload: CloudSnapshotPayload;
}): Promise<CloudSnapshotSummary> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud sync is not configured.');

  const label = (params.label ?? '').trim() || 'Manual Snapshot';
  const workoutCount = params.payload.workouts.length;
  const plannedCount = params.payload.plannedWorkouts.length;

  const { data, error } = await sb
    .from('user_cloud_snapshots')
    .insert({
      user_id: params.userId,
      label,
      workout_count: workoutCount,
      planned_count: plannedCount,
      snapshot_json: params.payload,
    })
    .select('id, label, workout_count, planned_count, created_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Unable to save cloud snapshot.');
  }

  // Prune older snapshots beyond the rolling 10-snapshot cap
  const { data: allIds } = await sb
    .from('user_cloud_snapshots')
    .select('id')
    .eq('user_id', params.userId)
    .order('created_at', { ascending: false });

  const staleIds = (allIds ?? []).slice(MAX_CLOUD_SNAPSHOTS).map((r) => String(r.id));
  if (staleIds.length > 0) {
    await sb
      .from('user_cloud_snapshots')
      .delete()
      .in('id', staleIds)
      .eq('user_id', params.userId);
  }

  return {
    id: String(data.id),
    label: String(data.label),
    workoutCount: Number(data.workout_count ?? 0),
    plannedCount: Number(data.planned_count ?? 0),
    createdAt: String(data.created_at),
  };
}

export async function fetchCloudSnapshotById(
  userId: string,
  snapshotId: string
): Promise<CloudSnapshotPayload> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud sync is not configured.');

  const { data, error } = await sb
    .from('user_cloud_snapshots')
    .select('snapshot_json')
    .eq('id', snapshotId)
    .eq('user_id', userId)
    .single();

  if (error || !data?.snapshot_json) {
    throw new Error(error?.message ?? 'Snapshot could not be loaded.');
  }

  return data.snapshot_json as CloudSnapshotPayload;
}

export async function deleteCloudSnapshot(
  userId: string,
  snapshotId: string
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud sync is not configured.');

  const { error } = await sb
    .from('user_cloud_snapshots')
    .delete()
    .eq('id', snapshotId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(error.message);
  }
}
