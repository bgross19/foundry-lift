import {
  DEFAULT_SETTINGS,
  normalizeEquipmentMap,
  normalizeGymProfileEquipmentMap,
  normalizeSplitId,
} from '../data/splits';
import { normalizePhysicalTherapyConfig } from '../engine/physicalTherapy';
import type {
  ActiveRunPlanState,
  PlannedWorkout,
  PlannedWorkoutSport,
  PlannedWorkoutStatus,
  RunCategory,
  RunDistanceUnit,
  RunPriority,
  RunningPaceProfile,
  RunWorkoutNode,
  SavedRunWeekRoutine,
} from '../types/running';
import type {
  EffortRating,
  EquipmentKey,
  ExerciseCategory,
  ExerciseDef,
  ExercisePreference,
  GymProfileId,
  LineupDefaultMode,
  LineupSwipeAction,
  LoadType,
  MovementPattern,
  MuscleGroup,
  ProgressStatId,
  SplitId,
  StartingWeightBaselines,
  ThemeMode,
  TrainingModifier,
  Units,
  UserSettings,
  WeeklyDigestPreferences,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';
import { sanitizePainScore, sanitizeSessionRpe } from './effortRating';
import { deduplicatePlannedStrengthWorkouts } from './garminAutoSync';
import { cleanTempoHqWorkoutNotes } from './tempohqClient';
import {
  loadCustomExercises,
  loadCustomMuscles,
  loadPlannedWorkouts,
  loadPreferences,
  loadSettings,
  loadSyncQueue,
  loadWorkouts,
  saveCustomExercises,
  saveCustomMuscles,
  saveLastSyncedAt,
  savePlannedWorkouts,
  savePreferences,
  saveSettings,
  saveSyncQueue,
  saveWorkouts,
  type SyncOp,
} from './storage';
import { getSupabaseClient } from './supabase';

export type SyncStatus = 'offline' | 'signed_out' | 'syncing' | 'synced' | 'error';

export function extractExtendedSettings(s: UserSettings): Record<string, unknown> {
  return {
    soundEnabled: s.soundEnabled,
    runnerFeaturesEnabled: s.runnerFeaturesEnabled,
    cyclingFeaturesEnabled: Boolean(s.cyclingFeaturesEnabled),
    cyclingFtpWatts: s.cyclingFtpWatts ?? null,
    coachModeEnabled: Boolean(s.coachModeEnabled),
    ptModeEnabled: Boolean(s.ptModeEnabled),
    stravaRichSummary: s.stravaRichSummary !== false,
    garminAutoSync: s.garminAutoSync !== false,
    nativeHealthSyncEnabled: Boolean(s.nativeHealthSyncEnabled),
    runDistanceUnit: s.runDistanceUnit ?? null,
    runningPaceProfile: s.runningPaceProfile ?? null,
    activeRunPlan: s.activeRunPlan ?? null,
    savedRunWeekRoutines: s.savedRunWeekRoutines ?? [],
    startingWeights: s.startingWeights ?? null,
    lineupSwipeLeftAction:
      s.lineupSwipeLeftAction ?? DEFAULT_SETTINGS.lineupSwipeLeftAction,
    lineupSwipeRightAction:
      s.lineupSwipeRightAction ?? DEFAULT_SETTINGS.lineupSwipeRightAction,
    autoMinimizeCompletedLifts:
      s.autoMinimizeCompletedLifts ?? DEFAULT_SETTINGS.autoMinimizeCompletedLifts,
    autoStartRestTimer:
      s.autoStartRestTimer ?? DEFAULT_SETTINGS.autoStartRestTimer,
    weeklySessionGoal:
      s.weeklySessionGoal ?? DEFAULT_SETTINGS.weeklySessionGoal,
    progressStatCards:
      s.progressStatCards ?? DEFAULT_SETTINGS.progressStatCards,
    defaultConsistencyWeeks:
      s.defaultConsistencyWeeks ?? DEFAULT_SETTINGS.defaultConsistencyWeeks,
    defaultReadinessView:
      s.defaultReadinessView ?? DEFAULT_SETTINGS.defaultReadinessView,
    defaultLineupMode:
      s.defaultLineupMode ?? DEFAULT_SETTINGS.defaultLineupMode,
    isolationSetsPerLift:
      s.isolationSetsPerLift ?? DEFAULT_SETTINGS.isolationSetsPerLift,
    showExerciseImages:
      s.showExerciseImages ?? DEFAULT_SETTINGS.showExerciseImages,
    gymProfileEquipment: s.gymProfileEquipment ?? {},
    weeklyDigest: s.weeklyDigest ?? null,
    physicalTherapy: s.physicalTherapy ?? null,
    ptFullAppTrialStartedAt: s.ptFullAppTrialStartedAt ?? null,
    customMuscles: loadCustomMuscles(),
  };
}

export function mergeExtendedSettings(
  remoteJson: unknown,
  localSettings: UserSettings,
  remoteSplit: SplitId,
  remoteModifier: TrainingModifier
): Pick<
  UserSettings,
  | 'soundEnabled'
  | 'runnerFeaturesEnabled'
  | 'cyclingFeaturesEnabled'
  | 'cyclingFtpWatts'
  | 'coachModeEnabled'
  | 'ptModeEnabled'
  | 'stravaRichSummary'
  | 'garminAutoSync'
  | 'nativeHealthSyncEnabled'
  | 'runDistanceUnit'
  | 'runningPaceProfile'
  | 'activeRunPlan'
  | 'savedRunWeekRoutines'
  | 'startingWeights'
  | 'lineupSwipeLeftAction'
  | 'lineupSwipeRightAction'
  | 'autoMinimizeCompletedLifts'
  | 'autoStartRestTimer'
  | 'weeklySessionGoal'
  | 'progressStatCards'
  | 'defaultConsistencyWeeks'
  | 'defaultReadinessView'
  | 'defaultLineupMode'
  | 'isolationSetsPerLift'
  | 'showExerciseImages'
  | 'gymProfileEquipment'
  | 'weeklyDigest'
  | 'physicalTherapy'
  | 'ptFullAppTrialStartedAt'
> {
  const ext =
    remoteJson && typeof remoteJson === 'object' && !Array.isArray(remoteJson)
      ? (remoteJson as Record<string, unknown>)
      : {};

  const hasBool = (k: string): boolean | undefined =>
    typeof ext[k] === 'boolean' ? (ext[k] as boolean) : undefined;

  const runnerFeaturesEnabled =
    hasBool('runnerFeaturesEnabled') ??
    (localSettings.runnerFeaturesEnabled ||
      remoteSplit === 'runner' ||
      remoteModifier === 'pre_long_run');

  const consistencyWeeks =
    ext.defaultConsistencyWeeks === 8 || ext.defaultConsistencyWeeks === 16
      ? ext.defaultConsistencyWeeks
      : localSettings.defaultConsistencyWeeks ?? DEFAULT_SETTINGS.defaultConsistencyWeeks;

  const readinessView =
    ext.defaultReadinessView === 'bars' || ext.defaultReadinessView === 'map'
      ? ext.defaultReadinessView
      : localSettings.defaultReadinessView ?? DEFAULT_SETTINGS.defaultReadinessView;

  const lineupMode =
    ext.defaultLineupMode === 'shuffle' || ext.defaultLineupMode === 'repeat'
      ? (ext.defaultLineupMode as LineupDefaultMode)
      : localSettings.defaultLineupMode ?? DEFAULT_SETTINGS.defaultLineupMode;

  const runDistanceUnit =
    ext.runDistanceUnit === 'mi' || ext.runDistanceUnit === 'km'
      ? (ext.runDistanceUnit as RunDistanceUnit)
      : ext.runDistanceUnit === null
      ? undefined
      : localSettings.runDistanceUnit;

  return {
    soundEnabled: hasBool('soundEnabled') ?? localSettings.soundEnabled,
    runnerFeaturesEnabled,
    cyclingFeaturesEnabled:
      hasBool('cyclingFeaturesEnabled') ?? localSettings.cyclingFeaturesEnabled ?? false,
    cyclingFtpWatts:
      'cyclingFtpWatts' in ext
        ? typeof ext.cyclingFtpWatts === 'number' &&
          Number.isFinite(ext.cyclingFtpWatts) &&
          ext.cyclingFtpWatts > 0
          ? Math.round(ext.cyclingFtpWatts)
          : null
        : localSettings.cyclingFtpWatts ?? null,
    coachModeEnabled:
      hasBool('coachModeEnabled') ?? localSettings.coachModeEnabled ?? false,
    ptModeEnabled:
      hasBool('ptModeEnabled') ?? localSettings.ptModeEnabled ?? false,
    stravaRichSummary:
      hasBool('stravaRichSummary') ?? localSettings.stravaRichSummary ?? true,
    garminAutoSync:
      hasBool('garminAutoSync') ?? localSettings.garminAutoSync ?? true,
    nativeHealthSyncEnabled:
      hasBool('nativeHealthSyncEnabled') ?? localSettings.nativeHealthSyncEnabled ?? false,
    runDistanceUnit,
    runningPaceProfile:
      'runningPaceProfile' in ext
        ? ((ext.runningPaceProfile as RunningPaceProfile | null) ?? null)
        : localSettings.runningPaceProfile ?? null,
    activeRunPlan:
      'activeRunPlan' in ext
        ? ((ext.activeRunPlan as ActiveRunPlanState | null) ?? null)
        : localSettings.activeRunPlan ?? null,
    savedRunWeekRoutines: Array.isArray(ext.savedRunWeekRoutines)
      ? (ext.savedRunWeekRoutines as SavedRunWeekRoutine[])
      : localSettings.savedRunWeekRoutines ?? [],
    startingWeights:
      'startingWeights' in ext
        ? ((ext.startingWeights as StartingWeightBaselines | null) ?? null)
        : localSettings.startingWeights ?? null,
    lineupSwipeLeftAction:
      typeof ext.lineupSwipeLeftAction === 'string'
        ? (ext.lineupSwipeLeftAction as LineupSwipeAction)
        : localSettings.lineupSwipeLeftAction ?? DEFAULT_SETTINGS.lineupSwipeLeftAction,
    lineupSwipeRightAction:
      typeof ext.lineupSwipeRightAction === 'string'
        ? (ext.lineupSwipeRightAction as LineupSwipeAction)
        : localSettings.lineupSwipeRightAction ?? DEFAULT_SETTINGS.lineupSwipeRightAction,
    autoMinimizeCompletedLifts:
      hasBool('autoMinimizeCompletedLifts') ??
      localSettings.autoMinimizeCompletedLifts ??
      DEFAULT_SETTINGS.autoMinimizeCompletedLifts,
    autoStartRestTimer:
      hasBool('autoStartRestTimer') ??
      localSettings.autoStartRestTimer ??
      DEFAULT_SETTINGS.autoStartRestTimer,
    weeklySessionGoal:
      typeof ext.weeklySessionGoal === 'number' && Number.isFinite(ext.weeklySessionGoal)
        ? ext.weeklySessionGoal
        : localSettings.weeklySessionGoal ?? DEFAULT_SETTINGS.weeklySessionGoal,
    progressStatCards: Array.isArray(ext.progressStatCards)
      ? (ext.progressStatCards as ProgressStatId[])
      : localSettings.progressStatCards ?? DEFAULT_SETTINGS.progressStatCards,
    defaultConsistencyWeeks: consistencyWeeks,
    defaultReadinessView: readinessView,
    defaultLineupMode: lineupMode,
    isolationSetsPerLift:
      typeof ext.isolationSetsPerLift === 'number' &&
      Number.isFinite(ext.isolationSetsPerLift)
        ? Math.max(1, Math.min(5, Math.round(ext.isolationSetsPerLift)))
        : localSettings.isolationSetsPerLift ?? DEFAULT_SETTINGS.isolationSetsPerLift,
    showExerciseImages:
      hasBool('showExerciseImages') ??
      localSettings.showExerciseImages ??
      DEFAULT_SETTINGS.showExerciseImages,
    gymProfileEquipment:
      normalizeGymProfileEquipmentMap(ext.gymProfileEquipment) ??
      localSettings.gymProfileEquipment,
    weeklyDigest:
      ext.weeklyDigest && typeof ext.weeklyDigest === 'object' && !Array.isArray(ext.weeklyDigest)
        ? (ext.weeklyDigest as WeeklyDigestPreferences)
        : localSettings.weeklyDigest,
    physicalTherapy:
      'physicalTherapy' in ext
        ? normalizePhysicalTherapyConfig(ext.physicalTherapy)
        : localSettings.physicalTherapy ?? null,
    ptFullAppTrialStartedAt:
      'ptFullAppTrialStartedAt' in ext
        ? typeof ext.ptFullAppTrialStartedAt === 'string' &&
          ext.ptFullAppTrialStartedAt.trim()
          ? ext.ptFullAppTrialStartedAt
          : null
        : localSettings.ptFullAppTrialStartedAt ?? null,
  };
}

export function enqueueSyncOp(op: Omit<SyncOp, 'id' | 'enqueuedAt'>): SyncOp[] {
  const queue = loadSyncQueue();
  const nextOp = {
    ...op,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    enqueuedAt: new Date().toISOString(),
  } as SyncOp;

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
    if (
      nextOp.type === 'upsert_custom_exercise' &&
      existing.type === 'upsert_custom_exercise' &&
      existing.payload.id === nextOp.payload.id
    ) {
      return false;
    }
    if (
      nextOp.type === 'delete_custom_exercise' &&
      existing.type === 'delete_custom_exercise' &&
      existing.payload.exerciseId === nextOp.payload.exerciseId
    ) {
      return false;
    }
    if (
      nextOp.type === 'upsert_planned_workout' &&
      existing.type === 'upsert_planned_workout' &&
      existing.payload.id === nextOp.payload.id
    ) {
      return false;
    }
    if (
      nextOp.type === 'delete_planned_workout' &&
      existing.type === 'delete_planned_workout' &&
      existing.payload.plannedId === nextOp.payload.plannedId
    ) {
      return false;
    }
    return true;
  });

  let finalQueue = filtered;
  if (nextOp.type === 'delete_workout') {
    finalQueue = finalQueue.filter(
      (item) =>
        !(item.type === 'upsert_workout' && item.payload.id === nextOp.payload.workoutId)
    );
  } else if (nextOp.type === 'delete_custom_exercise') {
    finalQueue = finalQueue.filter(
      (item) =>
        !(
          item.type === 'upsert_custom_exercise' &&
          item.payload.id === nextOp.payload.exerciseId
        )
    );
  } else if (nextOp.type === 'delete_planned_workout') {
    finalQueue = finalQueue.filter(
      (item) =>
        !(
          item.type === 'upsert_planned_workout' &&
          item.payload.id === nextOp.payload.plannedId
        )
    );
  }

  finalQueue.push(nextOp);
  saveSyncQueue(finalQueue);
  return finalQueue;
}

async function applyOpToCloud(userId: string, op: SyncOp): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase not configured');

  if (op.type === 'upsert_settings') {
    const s = op.payload;
    const baseRow = {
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
      max_dumbbell_weight: s.maxDumbbellWeight,
      keep_screen_awake: s.keepScreenAwake,
      training_modifier: s.trainingModifier,
      strava_auto_post: s.stravaAutoPost,
      units: s.units,
      theme: s.theme,
      auto_warmups: s.autoWarmups,
      auto_supersets: s.autoSupersets,
      updated_at: s.updatedAt,
    };
    const { error } = await sb.from('user_settings').upsert({
      ...baseRow,
      preferences_json: extractExtendedSettings(s),
    });
    if (error) {
      const msg = error.message ?? '';
      if (
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        msg.includes('preferences_json')
      ) {
        const retry = await sb.from('user_settings').upsert(baseRow);
        if (retry.error) throw retry.error;
        return;
      }
      throw error;
    }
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

  if (op.type === 'upsert_custom_exercise') {
    const ex = op.payload;
    const { error } = await sb.from('custom_exercises').upsert({
      id: ex.id,
      user_id: userId,
      name: ex.name,
      category: ex.category,
      movement_pattern: ex.movementPattern,
      primary_muscles: ex.primaryMuscles,
      secondary_muscles: ex.secondaryMuscles,
      required_equipment: ex.requiredEquipment,
      load_type: ex.loadType,
      runner_friendly: ex.runnerFriendly,
      form_cue: ex.formCue,
      updated_at: ex.updatedAt ?? new Date().toISOString(),
    });
    if (error) throw error;
    return;
  }

  if (op.type === 'delete_custom_exercise') {
    const { error } = await sb
      .from('custom_exercises')
      .delete()
      .eq('id', op.payload.exerciseId)
      .eq('user_id', userId);
    if (error) throw error;
    return;
  }

  if (op.type === 'upsert_planned_workout') {
    const pw = op.payload;
    const baseRow = {
      id: pw.id,
      user_id: userId,
      scheduled_date: pw.scheduledDate,
      sport: pw.sport,
      title: pw.title,
      notes: pw.notes ?? '',
      status: pw.status,
      run_category: pw.runCategory ?? null,
      priority: pw.priority ?? null,
      estimated_distance_meters: pw.estimatedDistanceMeters ?? null,
      estimated_duration_sec: pw.estimatedDurationSec ?? null,
      steps: pw.steps ?? [],
      strength_day_key: pw.strengthDayKey ?? null,
      completed_workout_id: pw.completedWorkoutId ?? null,
      completed_strava_activity_id: pw.completedStravaActivityId ?? null,
      intervals_event_id: pw.intervalsEventId ?? null,
      garmin_workout_id: pw.garminWorkoutId ?? null,
      garmin_schedule_id: pw.garminScheduleId ?? null,
      coach_id: pw.coachId ?? null,
      group_id: pw.groupId ?? null,
      coach_comment: pw.coachComment ?? '',
      athlete_comment: pw.athleteComment ?? '',
      athlete_rpe: pw.athleteRpe ?? null,
      updated_at: pw.updatedAt,
    };

    const extendedRow = {
      ...baseRow,
      workout_snapshot: pw.strengthSnapshot ?? null,
      reminder_enabled: Boolean(pw.reminderEnabled),
      reminder_time: pw.reminderTime ?? null,
      reminder_timezone: pw.reminderTimezone ?? null,
      reminder_sent_at: pw.reminderSentAt ?? null,
      garmin_synced_hash: pw.garminSyncedHash ?? null,
      ...(pw.wahooPlanId != null ? { wahoo_plan_id: pw.wahooPlanId } : {}),
      ...(pw.wahooWorkoutId != null ? { wahoo_workout_id: pw.wahooWorkoutId } : {}),
      ...(pw.source ? { source: pw.source } : {}),
      ...(pw.externalSourceId != null ? { external_source_id: pw.externalSourceId } : {}),
    };

    const { error } = await sb.from('planned_workouts').upsert(extendedRow);
    if (error) {
      const code = (error as { code?: string; message?: string }).code ?? '';
      const msg = (error as { message?: string }).message ?? '';
      if (
        code === '42703' ||
        code === 'PGRST204' ||
        msg.includes('workout_snapshot') ||
        msg.includes('reminder_enabled') ||
        msg.includes('garmin_synced_hash') ||
        msg.includes('wahoo_') ||
        msg.includes('external_source_id') ||
        msg.includes('source')
      ) {
        const { error: fallbackErr } = await sb.from('planned_workouts').upsert(baseRow);
        if (fallbackErr) throw fallbackErr;
        return;
      }
      throw error;
    }
    return;
  }

  if (op.type === 'delete_planned_workout') {
    const { error } = await sb
      .from('planned_workouts')
      .delete()
      .eq('id', op.payload.plannedId)
      .eq('user_id', userId);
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
    const baseWorkoutRow = {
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
      strava_activity_id: w.stravaActivityId ?? null,
      updated_at: w.updatedAt,
    };
    const workoutWithEffort = {
      ...baseWorkoutRow,
      session_rpe: sanitizeSessionRpe(w.sessionRpe),
      pain_score: sanitizePainScore(w.painScore),
    };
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

    // Prefer single atomic DB transaction RPC when available
    const rpcRes = await sb.rpc('upsert_workout_atomic', {
      p_workout: workoutWithEffort,
      p_exercises: exRows,
      p_sets: setRows,
    });
    if (!rpcRes.error) {
      return;
    }
    const rpcCode = (rpcRes.error as { code?: string }).code ?? '';
    const rpcMsg = (rpcRes.error as { message?: string }).message ?? '';
    const isMissingRpc =
      rpcCode === 'PGRST202' ||
      rpcCode === '42883' ||
      rpcMsg.includes('upsert_workout_atomic');
    if (!isMissingRpc) {
      throw rpcRes.error;
    }

    const { error: wErr } = await sb.from('workouts').upsert(workoutWithEffort);
    if (wErr) {
      if (wErr.code === '42703' || wErr.code === 'PGRST204') {
        const { error: fallbackErr } = await sb.from('workouts').upsert(baseWorkoutRow);
        if (fallbackErr) throw fallbackErr;
      } else {
        throw wErr;
      }
    }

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

    if (exRows.length > 0) {
      const { error: exErr } = await sb.from('workout_exercises').insert(exRows);
      if (exErr) throw exErr;

      if (setRows.length > 0) {
        const { error: sErr } = await sb.from('workout_sets').insert(setRows);
        if (sErr) throw sErr;
      }
    }
  }
}

const MAX_SYNC_ATTEMPTS = 3;
const PAGE_SIZE = 1000;

function isPermanentSyncError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; status?: number };
  if (typeof e.code === 'string' && (e.code.startsWith('22') || e.code.startsWith('23'))) {
    return true;
  }
  return e.status === 400 || e.status === 404 || e.status === 409 || e.status === 422;
}

let activeFlushPromise: Promise<{
  flushed: number;
  remaining: number;
  error: string | null;
}> | null = null;

async function fetchAllUserRows<T>(
  table: string,
  userId: string,
  orderCol: string,
  ascending: boolean,
  tieBreakerCol = 'id'
): Promise<T[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const rows: T[] = [];
  let offset = 0;
  while (true) {
    let query = sb
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .order(orderCol, { ascending });
    if (tieBreakerCol && tieBreakerCol !== orderCol) {
      query = query.order(tieBreakerCol, { ascending: true });
    }
    const { data, error } = await query.range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
}

export async function flushSyncQueue(userId: string): Promise<{
  flushed: number;
  remaining: number;
  error: string | null;
}> {
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    const snapshot = loadSyncQueue();
    if (snapshot.length === 0) return { flushed: 0, remaining: 0, error: null };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { flushed: 0, remaining: snapshot.length, error: null };
    }

    let flushed = 0;
    let firstError: string | null = null;
    const succeededIds = new Set<string>();
    const quarantinedIds = new Set<string>();
    const attemptUpdates = new Map<string, number>();

    for (const op of snapshot) {
      try {
        await applyOpToCloud(userId, op);
        succeededIds.add(op.id);
        flushed++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed';
        if (!firstError) firstError = msg;
        const nextAttempts = (op.attempts ?? 0) + 1;
        if (isPermanentSyncError(err) && nextAttempts >= MAX_SYNC_ATTEMPTS) {
          quarantinedIds.add(op.id);
          console.warn('[sync] Quarantined failing sync op after retries:', op.type, op.id, msg);
        } else {
          attemptUpdates.set(op.id, nextAttempts);
        }
      }
    }

    // Re-read queue so operations enqueued concurrently during network calls are never lost
    const latestQueue = loadSyncQueue();
    const nextQueue = latestQueue
      .filter((op) => !succeededIds.has(op.id) && !quarantinedIds.has(op.id))
      .map((op) =>
        attemptUpdates.has(op.id) ? { ...op, attempts: attemptUpdates.get(op.id) } : op
      );

    saveSyncQueue(nextQueue);
    if (flushed > 0) {
      saveLastSyncedAt(new Date().toISOString());
    }
    return {
      flushed,
      remaining: nextQueue.length,
      error: nextQueue.length > 0 ? firstError : null,
    };
  })().finally(() => {
    activeFlushPromise = null;
  });

  return activeFlushPromise;
}

export async function pullAndMergeCloud(
  userId: string,
  options?: { protectRemoteSettingsIfUnowned?: boolean }
): Promise<{
  settings: UserSettings;
  workouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  customExercises: ExerciseDef[];
  plannedWorkouts: PlannedWorkout[];
}> {
  const sb = getSupabaseClient();
  if (!sb) {
    return {
      settings: loadSettings(),
      workouts: loadWorkouts(),
      preferences: loadPreferences(),
      customExercises: loadCustomExercises(),
      plannedWorkouts: loadPlannedWorkouts(),
    };
  }

  // If this browser just claimed an existing cloud account with no prior owner,
  // avoid pushing pre-sign-in anonymous onboarding settings over remote user_settings.
  if (options?.protectRemoteSettingsIfUnowned) {
    const existingRemoteCheck = await sb
      .from('user_settings')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (!existingRemoteCheck.error && existingRemoteCheck.data) {
      const q = loadSyncQueue().filter((op) => op.type !== 'upsert_settings');
      saveSyncQueue(q);
    }
  }

  const prePullQueue = loadSyncQueue();
  const pendingDeleteWorkoutIds = new Set(
    prePullQueue
      .filter((op): op is Extract<SyncOp, { type: 'delete_workout' }> => op.type === 'delete_workout')
      .map((op) => op.payload.workoutId)
  );
  const pendingDeletePlannedIds = new Set(
    prePullQueue
      .filter(
        (op): op is Extract<SyncOp, { type: 'delete_planned_workout' }> =>
          op.type === 'delete_planned_workout'
      )
      .map((op) => op.payload.plannedId)
  );

  await flushSyncQueue(userId);

  const [
    settingsRes,
    prefsRes,
    customExRes,
    workoutRows,
    exerciseRows,
    setRows,
    plannedRows,
  ] = await Promise.all([
    sb.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    sb.from('exercise_preferences').select('*').eq('user_id', userId),
    sb.from('custom_exercises').select('*').eq('user_id', userId),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fetchAllUserRows<any>('workouts', userId, 'completed_at', false, 'id'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fetchAllUserRows<any>('workout_exercises', userId, 'order_index', true, 'id'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fetchAllUserRows<any>('workout_sets', userId, 'set_index', true, 'id'),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fetchAllUserRows<any>('planned_workouts', userId, 'scheduled_date', true, 'id'),
  ]);

  if (settingsRes.error) throw settingsRes.error;
  if (prefsRes.error) throw prefsRes.error;
  if (customExRes.error) throw customExRes.error;

  const workoutsRes = { data: workoutRows };
  const exercisesRes = { data: exerciseRows };
  const setsRes = { data: setRows };
  const plannedRes = { data: plannedRows };

  const localSettings = loadSettings();
  let mergedSettings = localSettings;
  if (settingsRes.data) {
    const remote = settingsRes.data;
    const remoteTs = new Date(remote.updated_at).getTime();
    const localTs = new Date(localSettings.updatedAt).getTime();
    const remotePrefs =
      remote.preferences_json &&
      typeof remote.preferences_json === 'object' &&
      !Array.isArray(remote.preferences_json)
        ? (remote.preferences_json as Record<string, unknown>)
        : {};
    if (options?.protectRemoteSettingsIfUnowned || remoteTs >= localTs) {
      const remoteSplit = normalizeSplitId(remote.active_split);
      const remoteModifier =
        (remote.training_modifier as TrainingModifier) ?? DEFAULT_SETTINGS.trainingModifier;
      mergedSettings = {
        ...DEFAULT_SETTINGS,
        activeSplit: remoteSplit,
        activeGymProfile:
          (remote.active_gym_profile as GymProfileId) ?? DEFAULT_SETTINGS.activeGymProfile,
        equipment: normalizeEquipmentMap(
          (remote.equipment as Partial<Record<EquipmentKey, boolean>> | undefined) ?? undefined,
          DEFAULT_SETTINGS.equipment
        ),
        liftsPerWorkout: Number(remote.lifts_per_workout ?? DEFAULT_SETTINGS.liftsPerWorkout),
        setsPerLift: Number(remote.sets_per_lift ?? DEFAULT_SETTINGS.setsPerLift),
        compoundRepMin: Number(remote.compound_rep_min ?? DEFAULT_SETTINGS.compoundRepMin),
        compoundRepMax: Number(remote.compound_rep_max ?? DEFAULT_SETTINGS.compoundRepMax),
        isolationRepMin: Number(remote.isolation_rep_min ?? DEFAULT_SETTINGS.isolationRepMin),
        isolationRepMax: Number(remote.isolation_rep_max ?? DEFAULT_SETTINGS.isolationRepMax),
        compoundRestSec: Number(remote.compound_rest_sec ?? DEFAULT_SETTINGS.compoundRestSec),
        isolationRestSec: Number(remote.isolation_rest_sec ?? DEFAULT_SETTINGS.isolationRestSec),
        barbellWeight: Number(remote.barbell_weight ?? DEFAULT_SETTINGS.barbellWeight),
        maxDumbbellWeight: Number(
          remote.max_dumbbell_weight ?? DEFAULT_SETTINGS.maxDumbbellWeight
        ),
        keepScreenAwake: Boolean(
          remote.keep_screen_awake ?? DEFAULT_SETTINGS.keepScreenAwake
        ),
        trainingModifier: remoteModifier,
        stravaAutoPost: Boolean(
          remote.strava_auto_post ?? DEFAULT_SETTINGS.stravaAutoPost
        ),
        units: (remote.units as Units) ?? DEFAULT_SETTINGS.units,
        theme: (remote.theme as ThemeMode) ?? DEFAULT_SETTINGS.theme,
        autoWarmups: Boolean(remote.auto_warmups ?? DEFAULT_SETTINGS.autoWarmups),
        autoSupersets: Boolean(remote.auto_supersets ?? DEFAULT_SETTINGS.autoSupersets),
        lockScreenNotifications: localSettings.lockScreenNotifications,
        ...mergeExtendedSettings(
          remote.preferences_json,
          localSettings,
          remoteSplit,
          remoteModifier
        ),
        updatedAt: remote.updated_at,
      };
      saveSettings(mergedSettings);
      if (Array.isArray(remotePrefs.customMuscles) && remotePrefs.customMuscles.length > 0) {
        saveCustomMuscles(remotePrefs.customMuscles.map(String));
      }
    }
  } else if (new Date(localSettings.updatedAt).getTime() > 0) {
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

  // Merge custom exercises
  const localCustom = loadCustomExercises();
  const customMap = new Map<string, ExerciseDef>();
  for (const row of customExRes.data ?? []) {
    customMap.set(row.id, {
      id: row.id,
      name: row.name,
      category: row.category as ExerciseCategory,
      movementPattern: row.movement_pattern as MovementPattern,
      primaryMuscles: (row.primary_muscles ?? []) as MuscleGroup[],
      secondaryMuscles: (row.secondary_muscles ?? []) as MuscleGroup[],
      requiredEquipment: (row.required_equipment ?? []) as EquipmentKey[],
      loadType: row.load_type as LoadType,
      runnerFriendly: Boolean(row.runner_friendly),
      formCue: row.form_cue ?? '',
      isCustom: true,
      updatedAt: row.updated_at,
    });
  }
  for (const lc of localCustom) {
    const existing = customMap.get(lc.id);
    if (!existing) {
      customMap.set(lc.id, lc);
      enqueueSyncOp({ type: 'upsert_custom_exercise', payload: lc });
    } else if (
      new Date(lc.updatedAt ?? 0).getTime() > new Date(existing.updatedAt ?? 0).getTime()
    ) {
      customMap.set(lc.id, lc);
    }
  }
  const mergedCustomExercises = Array.from(customMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  saveCustomExercises(mergedCustomExercises);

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
    sessionRpe: sanitizeSessionRpe((w as { session_rpe?: unknown }).session_rpe),
    painScore: sanitizePainScore((w as { pain_score?: unknown }).pain_score),
    stravaActivityId: w.strava_activity_id != null ? Number(w.strava_activity_id) : null,
    exercises: (exByWorkout.get(w.id) ?? []).sort((a, b) => a.orderIndex - b.orderIndex),
    updatedAt: w.updated_at,
  }));

  const localWorkouts = loadWorkouts();
  const byId = new Map<string, Workout>();
  for (const rw of remoteWorkouts) {
    if (pendingDeleteWorkoutIds.has(rw.id)) continue;
    byId.set(rw.id, rw);
  }
  for (const lw of localWorkouts) {
    if (pendingDeleteWorkoutIds.has(lw.id)) continue;
    const existing = byId.get(lw.id);
    if (!existing) {
      byId.set(lw.id, lw);
      enqueueSyncOp({ type: 'upsert_workout', payload: lw });
    } else if (new Date(lw.updatedAt).getTime() > new Date(existing.updatedAt).getTime()) {
      byId.set(lw.id, lw);
      enqueueSyncOp({ type: 'upsert_workout', payload: lw });
    }
  }

  const mergedWorkouts = Array.from(byId.values()).sort(
    (a, b) =>
      new Date(b.completedAt ?? b.startedAt).getTime() -
      new Date(a.completedAt ?? a.startedAt).getTime()
  );

  saveWorkouts(mergedWorkouts);

  // Merge planned workouts
  const localPlanned = loadPlannedWorkouts();
  const localPlannedById = new Map(localPlanned.map((lp) => [lp.id, lp]));
  const remotePlannedIds = new Set(
    (plannedRes.data ?? []).map((r: { id: unknown }) => String(r.id))
  );
  const plannedMap = new Map<string, PlannedWorkout>();
  for (const row of plannedRes.data ?? []) {
    if (pendingDeletePlannedIds.has(String(row.id))) continue;
    const completedStravaActivityId =
      row.completed_strava_activity_id != null
        ? Number(row.completed_strava_activity_id)
        : null;
    const localMatch = localPlannedById.get(row.id);
    plannedMap.set(row.id, {
      id: row.id,
      scheduledDate: String(row.scheduled_date).slice(0, 10),
      sport: row.sport as PlannedWorkoutSport,
      title: row.title,
      notes:
        row.source === 'tempohq'
          ? cleanTempoHqWorkoutNotes(row.notes ?? '')
          : row.notes ?? '',
      status: row.status as PlannedWorkoutStatus,
      source:
        row.source === 'tempohq' ||
        row.source === 'plan' ||
        row.source === 'coach' ||
        row.source === 'manual'
          ? row.source
          : localMatch?.source,
      externalSourceId:
        row.external_source_id != null
          ? String(row.external_source_id)
          : localMatch?.externalSourceId ?? null,
      runCategory: (row.run_category as RunCategory | null) ?? undefined,
      priority: (row.priority as RunPriority | null) ?? undefined,
      estimatedDistanceMeters:
        row.estimated_distance_meters != null ? Number(row.estimated_distance_meters) : null,
      estimatedDurationSec:
        row.estimated_duration_sec != null ? Number(row.estimated_duration_sec) : null,
      steps: Array.isArray(row.steps) ? (row.steps as RunWorkoutNode[]) : [],
      strengthDayKey: row.strength_day_key ?? undefined,
      strengthSnapshot:
        row.workout_snapshot && typeof row.workout_snapshot === 'object'
          ? (row.workout_snapshot as Workout)
          : localMatch?.strengthSnapshot ?? null,
      reminderEnabled:
        typeof row.reminder_enabled === 'boolean'
          ? row.reminder_enabled
          : localMatch?.reminderEnabled ?? false,
      reminderTime:
        row.reminder_time != null
          ? String(row.reminder_time)
          : localMatch?.reminderTime ?? null,
      reminderTimezone:
        row.reminder_timezone != null
          ? String(row.reminder_timezone)
          : localMatch?.reminderTimezone ?? null,
      reminderSentAt:
        row.reminder_sent_at != null
          ? String(row.reminder_sent_at)
          : localMatch?.reminderSentAt ?? null,
      completedWorkoutId: row.completed_workout_id ?? null,
      completedStravaActivityId,
      stravaActual:
        completedStravaActivityId != null &&
        localMatch?.completedStravaActivityId === completedStravaActivityId
          ? localMatch.stravaActual ?? null
          : null,
      intervalsEventId:
        row.intervals_event_id != null ? Number(row.intervals_event_id) : null,
      garminWorkoutId:
        row.garmin_workout_id != null ? String(row.garmin_workout_id) : null,
      garminScheduleId:
        row.garmin_schedule_id != null ? String(row.garmin_schedule_id) : null,
      garminSyncedHash:
        row.garmin_synced_hash != null
          ? String(row.garmin_synced_hash)
          : localMatch?.garminSyncedHash ?? null,
      wahooPlanId:
        row.wahoo_plan_id != null ? String(row.wahoo_plan_id) : null,
      wahooWorkoutId:
        row.wahoo_workout_id != null ? String(row.wahoo_workout_id) : null,
      coachId: row.coach_id ?? null,
      groupId: row.group_id ?? null,
      coachComment: row.coach_comment ?? '',
      athleteComment: row.athlete_comment ?? '',
      athleteRpe: row.athlete_rpe != null ? Number(row.athlete_rpe) : null,
      updatedAt: row.updated_at,
    });
  }
  const remoteStrengthKeys = new Set(
    Array.from(plannedMap.values())
      .filter(
        (rp) =>
          rp.status === 'planned' &&
          (rp.sport === 'strength' ||
            rp.sport === 'mobility' ||
            rp.sport === 'physical_therapy') &&
          Boolean(rp.strengthDayKey?.trim())
      )
      .map(
        (rp) =>
          `${rp.scheduledDate}::${rp.sport}::${rp.strengthDayKey!.trim().toLowerCase()}`
      )
  );
  for (const lp of localPlanned) {
    if (pendingDeletePlannedIds.has(lp.id)) continue;
    const existing = plannedMap.get(lp.id);
    if (!existing) {
      const lpDayKey = lp.strengthDayKey?.trim().toLowerCase() ?? '';
      const isStrengthFamily =
        lp.sport === 'strength' ||
        lp.sport === 'mobility' ||
        lp.sport === 'physical_therapy';
      if (
        lp.status === 'planned' &&
        isStrengthFamily &&
        lpDayKey &&
        remoteStrengthKeys.has(`${lp.scheduledDate}::${lp.sport}::${lpDayKey}`)
      ) {
        // Server already has a planned workout for this same (date, sport, strengthDayKey);
        // drop this stale local-only duplicate instead of resurrecting it.
        continue;
      }
      plannedMap.set(lp.id, lp);
      enqueueSyncOp({ type: 'upsert_planned_workout', payload: lp });
    } else if (new Date(lp.updatedAt).getTime() > new Date(existing.updatedAt).getTime()) {
      plannedMap.set(lp.id, lp);
      enqueueSyncOp({ type: 'upsert_planned_workout', payload: lp });
    }
  }
  const { kept: dedupedPlanned, droppedDuplicates: droppedPlannedDupes } =
    deduplicatePlannedStrengthWorkouts(Array.from(plannedMap.values()));
  for (const dup of droppedPlannedDupes) {
    if (remotePlannedIds.has(dup.id)) {
      enqueueSyncOp({ type: 'delete_planned_workout', payload: { plannedId: dup.id } });
    }
  }
  const mergedPlannedWorkouts = dedupedPlanned.sort((a, b) =>
    a.scheduledDate.localeCompare(b.scheduledDate)
  );
  savePlannedWorkouts(mergedPlannedWorkouts);

  await flushSyncQueue(userId);
  saveLastSyncedAt(new Date().toISOString());

  return {
    settings: mergedSettings,
    workouts: mergedWorkouts,
    preferences: mergedPrefs,
    customExercises: mergedCustomExercises,
    plannedWorkouts: mergedPlannedWorkouts,
  };
}
