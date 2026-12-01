import { DEFAULT_SETTINGS } from '../data/splits';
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
  preferences: 'foundry_exercise_prefs_v1',
  customExercises: 'foundry_custom_exercises_v1',
  stravaRuns: 'foundry_strava_runs_v1',
  stravaStatus: 'foundry_strava_status_v1',
  queue: 'foundry_sync_queue_v1',
  lastSynced: 'foundry_last_synced_v1',
  customMuscles: 'foundry_custom_muscles_v1',
  ownerUserId: 'foundry_owner_uid_v1',
  onboarded: 'foundry_onboarded_v1',
} as const;

export type SyncOp =
  | { id: string; type: 'upsert_settings'; payload: UserSettings; enqueuedAt: string }
  | { id: string; type: 'upsert_workout'; payload: Workout; enqueuedAt: string }
  | { id: string; type: 'delete_workout'; payload: { workoutId: string }; enqueuedAt: string }
  | { id: string; type: 'upsert_preference'; payload: ExercisePreference; enqueuedAt: string }
  | { id: string; type: 'upsert_custom_exercise'; payload: ExerciseDef; enqueuedAt: string }
  | { id: string; type: 'delete_custom_exercise'; payload: { exerciseId: string }; enqueuedAt: string };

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
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    equipment: {
      ...DEFAULT_SETTINGS.equipment,
      ...(stored.equipment ?? {}),
    },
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
    return;
  }
  writeJson(KEYS.draft, workout);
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
    KEYS.preferences,
    KEYS.customExercises,
    KEYS.stravaRuns,
    KEYS.stravaStatus,
    KEYS.queue,
    KEYS.lastSynced,
    KEYS.customMuscles,
    KEYS.ownerUserId,
  ];
  for (const key of keysToClear) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}
