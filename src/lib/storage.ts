import {
  DEFAULT_SETTINGS,
  normalizeEquipmentMap,
  normalizeGymProfileEquipmentMap,
  normalizeSplitId,
} from '../data/splits';
import { normalizePhysicalTherapyConfig } from '../engine/physicalTherapy';
import { cleanTempoHqWorkoutNotes } from './tempohqClient';
import type { GarminStatus, IntervalsStatus, PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  ExercisePreference,
  StravaRunSummary,
  StravaStatus,
  UserSettings,
  Workout,
} from '../types/workout';

const KEYS = {
  settings: 'foundry_settings_v1',
  workouts: 'foundry_workouts_v1',
  draft: 'foundry_active_draft_v1',
  restTimer: 'foundry_rest_timer_v1',
  preferences: 'foundry_exercise_prefs_v1',
  customExercises: 'foundry_custom_exercises_v1',
  stravaRuns: 'foundry_strava_runs_v1',
  garminRuns: 'foundry_garmin_runs_v1',
  stravaStatus: 'foundry_strava_status_v1',
  intervalsStatus: 'foundry_intervals_status_v1',
  garminStatus: 'foundry_garmin_status_v1',
  queue: 'foundry_sync_queue_v1',
  lastSynced: 'foundry_last_synced_v1',
  customMuscles: 'foundry_custom_muscles_v1',
  plannedWorkouts: 'foundry_planned_workouts_v1',
  ownerUserId: 'foundry_owner_uid_v1',
  onboarded: 'foundry_onboarded_v1',
  lastSeenRelease: 'foundry_last_seen_release_v1',
  trialStartedAt: 'foundry_trial_started_at_v1',
} as const;

export interface PersistedRestTimer {
  workoutId: string;
  exerciseName: string;
  totalSec: number;
  endsAtMs: number | null;
  pausedRemainingSec: number;
}

export type SyncOp = (
  | { id: string; type: 'upsert_settings'; payload: UserSettings; enqueuedAt: string }
  | { id: string; type: 'upsert_workout'; payload: Workout; enqueuedAt: string }
  | { id: string; type: 'delete_workout'; payload: { workoutId: string }; enqueuedAt: string }
  | { id: string; type: 'upsert_preference'; payload: ExercisePreference; enqueuedAt: string }
  | { id: string; type: 'upsert_custom_exercise'; payload: ExerciseDef; enqueuedAt: string }
  | { id: string; type: 'delete_custom_exercise'; payload: { exerciseId: string }; enqueuedAt: string }
  | { id: string; type: 'upsert_planned_workout'; payload: PlannedWorkout; enqueuedAt: string }
  | { id: string; type: 'delete_planned_workout'; payload: { plannedId: string }; enqueuedAt: string }
) & { attempts?: number };

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadSettings(): UserSettings {
  const stored = readJson<Partial<UserSettings> | null>(KEYS.settings, null);
  if (!stored) return { ...DEFAULT_SETTINGS, equipment: { ...DEFAULT_SETTINGS.equipment } };
  const activeSplit = normalizeSplitId(stored.activeSplit);
  const runnerFeaturesEnabled =
    typeof stored.runnerFeaturesEnabled === 'boolean'
      ? stored.runnerFeaturesEnabled
      : activeSplit === 'runner' || stored.trainingModifier === 'pre_long_run';
  const gymProfileEquipment = normalizeGymProfileEquipmentMap(stored.gymProfileEquipment);
  const physicalTherapy =
    'physicalTherapy' in stored
      ? normalizePhysicalTherapyConfig(stored.physicalTherapy)
      : undefined;
  const cyclingFeaturesEnabled = Boolean(stored.cyclingFeaturesEnabled);
  const cyclingFtpWatts =
    typeof stored.cyclingFtpWatts === 'number' &&
    Number.isFinite(stored.cyclingFtpWatts) &&
    stored.cyclingFtpWatts > 0
      ? Math.round(stored.cyclingFtpWatts)
      : null;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    activeSplit,
    runnerFeaturesEnabled,
    cyclingFeaturesEnabled,
    cyclingFtpWatts,
    equipment: normalizeEquipmentMap(stored.equipment, DEFAULT_SETTINGS.equipment),
    ...(gymProfileEquipment ? { gymProfileEquipment } : {}),
    ...(physicalTherapy !== undefined ? { physicalTherapy } : {}),
  };
}

export function saveSettings(settings: UserSettings): void {
  writeJson(KEYS.settings, settings);
}

export function loadWorkouts(): Workout[] {
  return readJson<Workout[]>(KEYS.workouts, []);
}

export function saveWorkouts(workouts: Workout[]): void {
  writeJson(KEYS.workouts, workouts);
}

export function loadActiveDraft(): Workout | null {
  return readJson<Workout | null>(KEYS.draft, null);
}

export function saveActiveDraft(workout: Workout | null): void {
  if (!workout) {
    try {
      localStorage.removeItem(KEYS.draft);
    } catch {
      // Ignore
    }
    saveRestTimer(null);
    return;
  }
  writeJson(KEYS.draft, workout);
}

export function loadRestTimer(
  workoutId: string,
  nowMs: number = Date.now()
): PersistedRestTimer | null {
  const stored = readJson<PersistedRestTimer | null>(KEYS.restTimer, null);
  if (!stored || stored.workoutId !== workoutId) return null;
  if (stored.endsAtMs !== null && stored.endsAtMs <= nowMs) {
    saveRestTimer(null);
    return null;
  }
  return stored;
}

export function saveRestTimer(timer: PersistedRestTimer | null): void {
  if (!timer) {
    try {
      localStorage.removeItem(KEYS.restTimer);
    } catch {
      // Ignore
    }
    return;
  }
  writeJson(KEYS.restTimer, timer);
}

export function loadPreferences(): Record<string, ExercisePreference> {
  return readJson<Record<string, ExercisePreference>>(KEYS.preferences, {});
}

export function savePreferences(prefs: Record<string, ExercisePreference>): void {
  writeJson(KEYS.preferences, prefs);
}

export function loadSyncQueue(): SyncOp[] {
  return readJson<SyncOp[]>(KEYS.queue, []);
}

export function saveSyncQueue(ops: SyncOp[]): void {
  writeJson(KEYS.queue, ops);
}

export function loadLastSyncedAt(): string | null {
  try {
    return localStorage.getItem(KEYS.lastSynced);
  } catch {
    return null;
  }
}

export function saveLastSyncedAt(iso: string): void {
  try {
    localStorage.setItem(KEYS.lastSynced, iso);
  } catch {
    // Ignore
  }
}

export function loadCustomMuscles(): string[] {
  return readJson<string[]>(KEYS.customMuscles, ['chest', 'back', 'quads', 'core']);
}

export function saveCustomMuscles(muscles: string[]): void {
  writeJson(KEYS.customMuscles, muscles);
}

export function loadCustomExercises(): ExerciseDef[] {
  return readJson<ExerciseDef[]>(KEYS.customExercises, []);
}

export function saveCustomExercises(exercises: ExerciseDef[]): void {
  writeJson(KEYS.customExercises, exercises);
}

export function loadStravaRuns(): StravaRunSummary[] {
  return readJson<StravaRunSummary[]>(KEYS.stravaRuns, []);
}

export function saveStravaRuns(runs: StravaRunSummary[]): void {
  writeJson(KEYS.stravaRuns, runs);
}

export function loadGarminRuns(): StravaRunSummary[] {
  return readJson<StravaRunSummary[]>(KEYS.garminRuns, []);
}

export function saveGarminRuns(runs: StravaRunSummary[]): void {
  writeJson(KEYS.garminRuns, runs);
}

export function loadStravaStatus(): StravaStatus {
  return readJson<StravaStatus>(KEYS.stravaStatus, {
    configured: false,
    connected: false,
    athleteId: null,
    athleteName: null,
    scope: null,
    connectedAt: null,
  });
}

export function saveStravaStatus(status: StravaStatus): void {
  writeJson(KEYS.stravaStatus, status);
}

export function loadIntervalsStatus(): IntervalsStatus {
  return readJson<IntervalsStatus>(KEYS.intervalsStatus, {
    connected: false,
    athleteId: null,
    athleteName: null,
    authMode: null,
    oauthConfigured: false,
    connectedAt: null,
  });
}

export function saveIntervalsStatus(status: IntervalsStatus): void {
  writeJson(KEYS.intervalsStatus, status);
}

export function loadGarminStatus(): GarminStatus {
  return readJson<GarminStatus>(KEYS.garminStatus, {
    configured: false,
    connected: false,
    garminUserId: null,
    permissions: [],
    connectedAt: null,
  });
}

export function saveGarminStatus(status: GarminStatus): void {
  writeJson(KEYS.garminStatus, status);
}

export function loadPlannedWorkouts(): PlannedWorkout[] {
  const items = readJson<PlannedWorkout[]>(KEYS.plannedWorkouts, []);
  return items.map((pw) =>
    pw.source === 'tempohq' && pw.notes
      ? { ...pw, notes: cleanTempoHqWorkoutNotes(pw.notes) }
      : pw
  );
}

export function savePlannedWorkouts(items: PlannedWorkout[]): void {
  writeJson(KEYS.plannedWorkouts, items);
}

export function loadOwnerUserId(): string | null {
  try {
    return localStorage.getItem(KEYS.ownerUserId);
  } catch {
    return null;
  }
}

export function saveOwnerUserId(uid: string | null): void {
  try {
    if (!uid) localStorage.removeItem(KEYS.ownerUserId);
    else localStorage.setItem(KEYS.ownerUserId, uid);
  } catch {
    // Ignore
  }
}

export function isOnboarded(): boolean {
  try {
    return localStorage.getItem(KEYS.onboarded) === 'true';
  } catch {
    return false;
  }
}

export function markOnboarded(): void {
  try {
    localStorage.setItem(KEYS.onboarded, 'true');
  } catch {
    // Ignore
  }
}

export function loadLastSeenRelease(): string | null {
  try {
    return localStorage.getItem(KEYS.lastSeenRelease);
  } catch {
    return null;
  }
}

export function saveLastSeenRelease(version: string): void {
  try {
    localStorage.setItem(KEYS.lastSeenRelease, version);
  } catch {
    // Ignore
  }
}

export function loadTrialStartedAt(): string | null {
  try {
    return localStorage.getItem(KEYS.trialStartedAt);
  } catch {
    return null;
  }
}

export function saveTrialStartedAt(iso: string | null): void {
  try {
    if (!iso) localStorage.removeItem(KEYS.trialStartedAt);
    else localStorage.setItem(KEYS.trialStartedAt, iso);
  } catch {
    // Ignore
  }
}

/**
 * Returns true if the local cache already belongs to a different signed-in user.
 */
export function shouldResetLocalCacheForUser(
  existingOwnerId: string | null,
  nextUserId: string
): boolean {
  return Boolean(existingOwnerId && existingOwnerId !== nextUserId);
}

/**
 * Clears all account-scoped localStorage data on sign-out or account switch.
 */
export function clearLocalUserData(): void {
  const keysToClear = [
    KEYS.settings,
    KEYS.workouts,
    KEYS.draft,
    KEYS.restTimer,
    KEYS.preferences,
    KEYS.customExercises,
    KEYS.stravaRuns,
    KEYS.garminRuns,
    KEYS.stravaStatus,
    KEYS.intervalsStatus,
    KEYS.garminStatus,
    KEYS.queue,
    KEYS.lastSynced,
    KEYS.customMuscles,
    KEYS.plannedWorkouts,
    KEYS.ownerUserId,
    KEYS.onboarded,
    KEYS.trialStartedAt,
    'foundry_wearable_statuses_v1',
    'foundry_notified_reminders_v1',
    'foundry_pending_coach_invite_v1',
    'foundry_pending_pt_plan_token_v1',
    'foundry_pending_gift_code_v1',
    'foundry_pending_referral_code_v1',
    'foundry_pending_tempohq_token_v1',
    'foundry_pending_onboarding_v1',
  ];
  for (const key of keysToClear) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
  try {
    const dynamicKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith('foundry_entitlements_v1:') || k.startsWith('foundry_pending_'))
      ) {
        dynamicKeys.push(k);
      }
    }
    for (const k of dynamicKeys) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('foundry_train_preview_draft_v1');
    }
  } catch {
    // Ignore
  }
}
