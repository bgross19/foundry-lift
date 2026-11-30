import { DEFAULT_SETTINGS } from '../data/splits';
import type {
  EffortRating,
  ExercisePreference,
  GymProfileId,
  SplitId,
  ThemeMode,
  Units,
  UserSettings,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';
import {
  loadPreferences,
  loadSettings,
  loadSyncQueue,
  loadWorkouts,
  saveLastSyncedAt,
  savePreferences,
  saveSettings,
  saveSyncQueue,
  saveWorkouts,
  type SyncOp,
} from './storage';
import { getSupabaseClient } from './supabase';

export type SyncStatus = 'offline' | 'signed_out' | 'syncing' | 'synced' | 'error';

export function enqueueSyncOp(op: Omit<SyncOp, 'id' | 'enqueuedAt'>): SyncOp[] {
  const queue = loadSyncQueue();
  const nextOp = {
    ...op,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    enqueuedAt: new Date().toISOString(),
  } as SyncOp;

  // Coalesce duplicate ops targeting the same entity so offline queue stays small
  const filtered = queue.filter((existing) => {
    if (existing.type !== nextOp.type) return true;
    if (nextOp.type === 'upsert_settings' && existing.type === 'upsert_settings') return false;
    if (
      nextOp.type === 'upsert_workout' &&
      existing.type === 'upsert_workout' &&
      existing.payload.id === nextOp.payload.id
    ) {
      return false;
    }
    if (
      nextOp.type === 'delete_workout' &&
      existing.type === 'delete_workout' &&
      existing.payload.workoutId === nextOp.payload.workoutId
    ) {
      return false;
    }
    if (
      nextOp.type === 'upsert_preference' &&
      existing.type === 'upsert_preference' &&
      existing.payload.exerciseId === nextOp.payload.exerciseId
    ) {
      return false;
    }
    return true;
  });

  // If deleting a workout that has an unsent upsert, drop the upsert too
  const finalQueue =
    nextOp.type === 'delete_workout'
      ? filtered.filter(
          (item) =>
            !(item.type === 'upsert_workout' && item.payload.id === nextOp.payload.workoutId)
        )
      : filtered;

  finalQueue.push(nextOp);
  saveSyncQueue(finalQueue);
  return finalQueue;
}

async function applyOpToCloud(userId: string, op: SyncOp): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase not configured');

  if (op.type === 'upsert_settings') {
    const s = op.payload;
    const { error } = await sb.from('user_settings').upsert({
      user_id: userId,
      active_split: s.activeSplit,
      active_gym_profile: s.activeGymProfile,
      equipment: s.equipment,
      lifts_per_workout: s.liftsPerWorkout,
      sets_per_lift: s.setsPerLift,
      compound_rep_min: s.compoundRepMin,
      compound_rep_max: s.compoundRepMax,
      isolation_rep_min: s.isolationRepMin,
      isolation_rep_max: s.isolationRepMax,
      compound_rest_sec: s.compoundRestSec,
      isolation_rest_sec: s.isolationRestSec,
      barbell_weight: s.barbellWeight,
      units: s.units,
      theme: s.theme,
      auto_warmups: s.autoWarmups,
      auto_supersets: s.autoSupersets,
      updated_at: s.updatedAt,
    });
    if (error) throw error;
    return;
  }

  if (op.type === 'upsert_preference') {
    const p = op.payload;
    const { error } = await sb.from('exercise_preferences').upsert({
      user_id: userId,
      exercise_id: p.exerciseId,
      pinned: p.pinned,
      excluded: p.excluded,
      personal_note: p.personalNote,
      updated_at: p.updatedAt,
    });
    if (error) throw error;
    return;
  }

  if (op.type === 'delete_workout') {
    const { error } = await sb
      .from('workouts')
      .delete()
      .eq('id', op.payload.workoutId)
      .eq('user_id', userId);
    if (error) throw error;
    return;
  }

  if (op.type === 'upsert_workout') {
    const w = op.payload;
    const { error: wErr } = await sb.from('workouts').upsert({
      id: w.id,
      user_id: userId,
      split_id: w.splitId,
      day_key: w.dayKey,
      title: w.title,
      gym_profile: w.gymProfile,
      started_at: w.startedAt,
      completed_at: w.completedAt,
      duration_sec: w.durationSec,
      total_volume: w.totalVolume,
      notes: w.notes,
      cooldown_completed: w.cooldownCompleted,
      updated_at: w.updatedAt,
    });
    if (wErr) throw wErr;

    // Replace child rows cleanly for this workout so edits/deletions stay exact
    const { error: delSetsErr } = await sb
      .from('workout_sets')
      .delete()
      .eq('workout_id', w.id)
      .eq('user_id', userId);
    if (delSetsErr) throw delSetsErr;

    const { error: delExErr } = await sb
      .from('workout_exercises')
      .delete()
      .eq('workout_id', w.id)
      .eq('user_id', userId);
    if (delExErr) throw delExErr;

    if (w.exercises.length > 0) {
      const exRows = w.exercises.map((ex, idx) => ({
        id: ex.id,
        workout_id: w.id,
        user_id: userId,
        exercise_id: ex.exerciseId,
        order_index: idx,
        superset_group: ex.supersetGroup,
        target_rep_min: ex.targetRepMin,
        target_rep_max: ex.targetRepMax,
        rest_sec: ex.restSec,
        effort_rating: ex.effortRating,
        updated_at: ex.updatedAt,
      }));
      const { error: exErr } = await sb.from('workout_exercises').insert(exRows);
      if (exErr) throw exErr;

      const setRows = w.exercises.flatMap((ex) =>
        ex.sets.map((s, sIdx) => ({
          id: s.id,
          workout_exercise_id: ex.id,
          workout_id: w.id,
          user_id: userId,
          set_index: sIdx,
          is_warmup: s.isWarmup,
          weight: Number(s.weight) || 0,
          reps: Math.round(Number(s.reps) || 0),
          completed: s.completed,
          is_pr: s.isPr,
          completed_at: s.completedAt,
          updated_at: s.updatedAt,
        }))
      );
      if (setRows.length > 0) {
        const { error: sErr } = await sb.from('workout_sets').insert(setRows);
        if (sErr) throw sErr;
      }
    }
  }
}

export async function flushSyncQueue(userId: string): Promise<{
  flushed: number;
  remaining: number;
  error: string | null;
}> {
  const queue = loadSyncQueue();
  if (queue.length === 0) return { flushed: 0, remaining: 0, error: null };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { flushed: 0, remaining: queue.length, error: null };
  }

  let flushed = 0;
  const remaining: SyncOp[] = [];

  for (let i = 0; i < queue.length; i++) {
    const op = queue[i];
    try {
      await applyOpToCloud(userId, op);
      flushed++;
    } catch (err) {
      remaining.push(...queue.slice(i));
      saveSyncQueue(remaining);
      return {
        flushed,
        remaining: remaining.length,
        error: err instanceof Error ? err.message : 'Sync failed',
      };
    }
  }

  saveSyncQueue([]);
  saveLastSyncedAt(new Date().toISOString());
  return { flushed, remaining: 0, error: null };
}

export async function pullAndMergeCloud(userId: string): Promise<{
  settings: UserSettings;
  workouts: Workout[];
  preferences: Record<string, ExercisePreference>;
}> {
  const sb = getSupabaseClient();
  if (!sb) {
    return {
      settings: loadSettings(),
      workouts: loadWorkouts(),
      preferences: loadPreferences(),
    };
  }

  // First push any pending local mutations so cloud gets latest edits
  await flushSyncQueue(userId);

  const [settingsRes, prefsRes, workoutsRes, exercisesRes, setsRes] = await Promise.all([
    sb.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    sb.from('exercise_preferences').select('*').eq('user_id', userId),
    sb.from('workouts').select('*').eq('user_id', userId).order('completed_at', { ascending: false }),
    sb.from('workout_exercises').select('*').eq('user_id', userId).order('order_index', { ascending: true }),
    sb.from('workout_sets').select('*').eq('user_id', userId).order('set_index', { ascending: true }),
  ]);

  if (settingsRes.error) throw settingsRes.error;
  if (prefsRes.error) throw prefsRes.error;
  if (workoutsRes.error) throw workoutsRes.error;
  if (exercisesRes.error) throw exercisesRes.error;
  if (setsRes.error) throw setsRes.error;

  // Merge settings
  const localSettings = loadSettings();
  let mergedSettings = localSettings;
  if (settingsRes.data) {
    const remote = settingsRes.data;
    const remoteTs = new Date(remote.updated_at).getTime();
    const localTs = new Date(localSettings.updatedAt).getTime();
    if (remoteTs >= localTs) {
      mergedSettings = {
        ...DEFAULT_SETTINGS,
        activeSplit: (remote.active_split as SplitId) ?? DEFAULT_SETTINGS.activeSplit,
        activeGymProfile: (remote.active_gym_profile as GymProfileId) ?? DEFAULT_SETTINGS.activeGymProfile,
        equipment: {
          ...DEFAULT_SETTINGS.equipment,
          ...(remote.equipment ?? {}),
        },
        liftsPerWorkout: Number(remote.lifts_per_workout ?? DEFAULT_SETTINGS.liftsPerWorkout),
        setsPerLift: Number(remote.sets_per_lift ?? DEFAULT_SETTINGS.setsPerLift),
        compoundRepMin: Number(remote.compound_rep_min ?? DEFAULT_SETTINGS.compoundRepMin),
        compoundRepMax: Number(remote.compound_rep_max ?? DEFAULT_SETTINGS.compoundRepMax),
        isolationRepMin: Number(remote.isolation_rep_min ?? DEFAULT_SETTINGS.isolationRepMin),
        isolationRepMax: Number(remote.isolation_rep_max ?? DEFAULT_SETTINGS.isolationRepMax),
        compoundRestSec: Number(remote.compound_rest_sec ?? DEFAULT_SETTINGS.compoundRestSec),
        isolationRestSec: Number(remote.isolation_rest_sec ?? DEFAULT_SETTINGS.isolationRestSec),
        barbellWeight: Number(remote.barbell_weight ?? DEFAULT_SETTINGS.barbellWeight),
        units: (remote.units as Units) ?? DEFAULT_SETTINGS.units,
        theme: (remote.theme as ThemeMode) ?? DEFAULT_SETTINGS.theme,
        autoWarmups: Boolean(remote.auto_warmups ?? DEFAULT_SETTINGS.autoWarmups),
        autoSupersets: Boolean(remote.auto_supersets ?? DEFAULT_SETTINGS.autoSupersets),
        soundEnabled: localSettings.soundEnabled,
        updatedAt: remote.updated_at,
      };
      saveSettings(mergedSettings);
    }
  } else if (new Date(localSettings.updatedAt).getTime() > 0) {
    // Push initial local settings to cloud
    enqueueSyncOp({ type: 'upsert_settings', payload: localSettings });
  }

  // Merge preferences
  const localPrefs = loadPreferences();
  const mergedPrefs: Record<string, ExercisePreference> = { ...localPrefs };
  for (const row of prefsRes.data ?? []) {
    const existing = mergedPrefs[row.exercise_id];
    const remoteTs = new Date(row.updated_at).getTime();
    const localTs = existing ? new Date(existing.updatedAt).getTime() : 0;
    if (!existing || remoteTs >= localTs) {
      mergedPrefs[row.exercise_id] = {
        exerciseId: row.exercise_id,
        pinned: Boolean(row.pinned),
        excluded: Boolean(row.excluded),
        personalNote: row.personal_note ?? '',
        updatedAt: row.updated_at,
      };
    }
  }
  savePreferences(mergedPrefs);

  // Reconstruct cloud workouts
  const setsByEx = new Map<string, WorkoutSet[]>();
  for (const s of setsRes.data ?? []) {
    const list = setsByEx.get(s.workout_exercise_id) ?? [];
    list.push({
      id: s.id,
      setIndex: Number(s.set_index),
      isWarmup: Boolean(s.is_warmup),
      weight: Number(s.weight),
      reps: Number(s.reps),
      completed: Boolean(s.completed),
      isPr: Boolean(s.is_pr),
      completedAt: s.completed_at,
      updatedAt: s.updated_at,
    });
    setsByEx.set(s.workout_exercise_id, list);
  }

  const exByWorkout = new Map<string, WorkoutExercise[]>();
  for (const ex of exercisesRes.data ?? []) {
    const list = exByWorkout.get(ex.workout_id) ?? [];
    list.push({
      id: ex.id,
      exerciseId: ex.exercise_id,
      orderIndex: Number(ex.order_index),
      supersetGroup: ex.superset_group,
      targetRepMin: Number(ex.target_rep_min),
      targetRepMax: Number(ex.target_rep_max),
      restSec: Number(ex.rest_sec),
      effortRating: (ex.effort_rating as EffortRating | null) ?? null,
      sets: (setsByEx.get(ex.id) ?? []).sort((a, b) => a.setIndex - b.setIndex),
      updatedAt: ex.updated_at,
    });
    exByWorkout.set(ex.workout_id, list);
  }

  const remoteWorkouts: Workout[] = (workoutsRes.data ?? []).map((w) => ({
    id: w.id,
    splitId: w.split_id as SplitId,
    dayKey: w.day_key,
    title: w.title,
    gymProfile: w.gym_profile as GymProfileId,
    startedAt: w.started_at,
    completedAt: w.completed_at,
    durationSec: Number(w.duration_sec),
    totalVolume: Number(w.total_volume),
    notes: w.notes ?? '',
    cooldownCompleted: Boolean(w.cooldown_completed),
    exercises: (exByWorkout.get(w.id) ?? []).sort((a, b) => a.orderIndex - b.orderIndex),
    updatedAt: w.updated_at,
  }));

  // Merge local + remote workouts (keep any unsynced local-only workouts too)
  const localWorkouts = loadWorkouts();
  const byId = new Map<string, Workout>();
  for (const rw of remoteWorkouts) byId.set(rw.id, rw);
  for (const lw of localWorkouts) {
    const existing = byId.get(lw.id);
    if (!existing) {
      // Local workout created offline before sign-in — keep & enqueue upload
      byId.set(lw.id, lw);
      enqueueSyncOp({ type: 'upsert_workout', payload: lw });
    } else if (new Date(lw.updatedAt).getTime() > new Date(existing.updatedAt).getTime()) {
      byId.set(lw.id, lw);
    }
  }

  const mergedWorkouts = Array.from(byId.values()).sort(
    (a, b) =>
      new Date(b.completedAt ?? b.startedAt).getTime() -
      new Date(a.completedAt ?? a.startedAt).getTime()
  );

  saveWorkouts(mergedWorkouts);
  await flushSyncQueue(userId);
  saveLastSyncedAt(new Date().toISOString());

  return {
    settings: mergedSettings,
    workouts: mergedWorkouts,
    preferences: mergedPrefs,
  };
}
