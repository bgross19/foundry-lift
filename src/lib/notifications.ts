import { formatWeightDisplay } from '../engine/progression';
import type { PlannedWorkout } from '../types/running';
import type { ExerciseDef, Units, Workout } from '../types/workout';
import { formatDuration, formatRest } from './format';
import { isNativePlatform } from './nativePlatform';

export const ACTIVE_WORKOUT_TAG = 'foundry-active-workout';
export const REST_COMPLETE_TAG = 'foundry-rest-done';
const NATIVE_ACTIVE_ID = 4101;
const NATIVE_REST_DONE_ID = 4102;
let nativeNotifPermission: NotificationPermission = 'granted';

function getAppBaseUrl(): string {
  const raw =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
    '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export interface NotificationActionItem {
  action: string;
  title: string;
}

export interface WorkoutNotificationPayload {
  title: string;
  body: string;
  tag: string;
  renotify: boolean;
  silent: boolean;
  requireInteraction: boolean;
  actions: NotificationActionItem[];
}

export function isNotificationSupported(): boolean {
  if (isNativePlatform()) return true;
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (isNativePlatform()) return nativeNotifPermission;
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isNativePlatform()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const res = await LocalNotifications.requestPermissions();
      nativeNotifPermission = res.display === 'granted' ? 'granted' : 'denied';
      return nativeNotifPermission;
    } catch {
      return 'denied';
    }
  }
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function findNextPendingSet(
  workout: Workout,
  exerciseMap: Record<string, ExerciseDef>,
  units: Units
): { exerciseName: string; setSummary: string } | null {
  for (const ex of workout.exercises) {
    const def = exerciseMap[ex.exerciseId];
    const nextSet = ex.sets.find((s) => !s.isWarmup && !s.completed);
    if (nextSet) {
      const name = def?.name ?? ex.exerciseId;
      const weightLabel = formatWeightDisplay(
        nextSet.weight,
        def?.loadType,
        units,
        def?.dumbbellMode
      );
      return {
        exerciseName: name,
        setSummary: `${weightLabel} × ${nextSet.reps}`,
      };
    }
  }
  return null;
}

export function buildWorkoutNotificationPayload(params: {
  workout: Workout;
  exerciseMap: Record<string, ExerciseDef>;
  units: Units;
  elapsedSec: number;
  completedSets: number;
  totalWorkingSets: number;
  restRemainingSec: number | null;
  restEndsAtMs: number | null;
  restExerciseName: string | null;
}): WorkoutNotificationPayload {
  const {
    workout,
    exerciseMap,
    units,
    elapsedSec,
    completedSets,
    totalWorkingSets,
    restRemainingSec,
    restEndsAtMs,
    restExerciseName,
  } = params;

  const nextPending = findNextPendingSet(workout, exerciseMap, units);
  const progressText = `${completedSets}/${totalWorkingSets} sets`;
  const nextLine = nextPending
    ? `Next: ${nextPending.exerciseName} (${nextPending.setSummary})`
    : 'All working sets done — tap Finish';

  if (restRemainingSec !== null && restRemainingSec > 0) {
    const endsLabel = restEndsAtMs
      ? new Date(restEndsAtMs).toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        })
      : 'Paused';

    return {
      title: `Rest ${formatRest(restRemainingSec)} · Ends ${endsLabel}`,
      body: `${nextLine} · ${progressText}`,
      tag: ACTIVE_WORKOUT_TAG,
      renotify: false,
      silent: true,
      requireInteraction: true,
      actions: [
        { action: 'add_30s', title: '+30s' },
        { action: 'skip_rest', title: 'Skip Rest' },
      ],
    };
  }

  return {
    title: `${workout.title} · ${formatDuration(elapsedSec)}`,
    body: `${nextLine} · ${progressText}${restExerciseName ? '' : ''}`,
    tag: ACTIVE_WORKOUT_TAG,
    renotify: false,
    silent: true,
    requireInteraction: true,
    actions: [{ action: 'open', title: 'Open Workout' }],
  };
}

async function getSwRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function showActiveWorkoutNotification(
  payload: WorkoutNotificationPayload
): Promise<void> {
  if (isNativePlatform()) {
    if (nativeNotifPermission !== 'granted') return;
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({
        notifications: [
          {
            id: NATIVE_ACTIVE_ID,
            title: payload.title,
            body: payload.body,
            ongoing: true,
          },
        ],
      });
    } catch {
      // Ignore native schedule errors
    }
    return;
  }

  if (getNotificationPermission() !== 'granted') return;
  const reg = await getSwRegistration();
  if (!reg) return;

  const baseUrl = getAppBaseUrl();
  const options = {
    body: payload.body,
    tag: payload.tag,
    renotify: payload.renotify,
    silent: payload.silent,
    requireInteraction: payload.requireInteraction,
    icon: `${baseUrl}icon-192.png`,
    badge: `${baseUrl}icon-192.png`,
    data: { url: baseUrl },
    actions: payload.actions,
  } as NotificationOptions;

  await reg.showNotification(payload.title, options).catch(() => {});
}

export async function showRestCompleteNotification(
  nextExerciseName: string | null,
  nextSetSummary: string | null
): Promise<void> {
  const body = nextExerciseName
    ? `Up next: ${nextExerciseName}${nextSetSummary ? ` (${nextSetSummary})` : ''}`
    : 'Rest complete — time for your next set';

  if (isNativePlatform()) {
    if (nativeNotifPermission !== 'granted') return;
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({
        notifications: [
          {
            id: NATIVE_REST_DONE_ID,
            title: 'Rest Complete — Lift!',
            body,
          },
        ],
      });
    } catch {
      // Ignore native schedule errors
    }
    return;
  }

  if (getNotificationPermission() !== 'granted') return;
  const reg = await getSwRegistration();
  if (!reg) return;

  const baseUrl = getAppBaseUrl();
  const options = {
    body,
    tag: REST_COMPLETE_TAG,
    renotify: true,
    silent: false,
    vibrate: [180, 90, 180, 90, 260],
    icon: `${baseUrl}icon-192.png`,
    badge: `${baseUrl}icon-192.png`,
    data: { url: baseUrl },
    actions: [{ action: 'open', title: 'Open Workout' }],
  } as NotificationOptions;

  await reg.showNotification('Rest Complete — Lift!', options).catch(() => {});
}

export async function clearWorkoutNotifications(): Promise<void> {
  if (isNativePlatform()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.cancel({
        notifications: [{ id: NATIVE_ACTIVE_ID }, { id: NATIVE_REST_DONE_ID }],
      });
    } catch {
      // Ignore native cancel errors
    }
    return;
  }

  const reg = await getSwRegistration();
  if (!reg) return;
  try {
    const active = await reg.getNotifications();
    for (const n of active) {
      if (n.tag === ACTIVE_WORKOUT_TAG || n.tag === REST_COMPLETE_TAG) {
        n.close();
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function sendTestLockScreenNotification(): Promise<void> {
  if (isNativePlatform()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({
        notifications: [
          {
            id: NATIVE_ACTIVE_ID,
            title: 'Foundry Lock-Screen Ready',
            body: 'Rest timers and next-set targets will appear during workouts.',
          },
        ],
      });
    } catch {
      // Ignore native schedule errors
    }
    return;
  }

  if (getNotificationPermission() !== 'granted') return;
  const reg = await getSwRegistration();
  if (!reg) return;
  const baseUrl = getAppBaseUrl();
  const options = {
    body: 'Rest timers and next-set targets will appear on your lock screen during workouts.',
    tag: ACTIVE_WORKOUT_TAG,
    renotify: true,
    silent: false,
    icon: `${baseUrl}icon-192.png`,
    badge: `${baseUrl}icon-192.png`,
    data: { url: baseUrl },
    actions: [
      { action: 'add_30s', title: '+30s' },
      { action: 'open', title: 'Open Foundry' },
    ],
  } as NotificationOptions;

  await reg.showNotification('Foundry Lock-Screen Ready', options).catch(() => {});
}

export function hashPlannedIdToNotifId(plannedId: string): number {
  let hash = 0;
  for (let i = 0; i < plannedId.length; i++) {
    hash = (hash * 31 + plannedId.charCodeAt(i)) >>> 0;
  }
  return 5000 + (hash % 95000);
}

function getLocalTodayStr(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function checkDueInAppReminders(
  plannedWorkouts: PlannedWorkout[],
  now: Date = new Date()
): PlannedWorkout[] {
  const todayStr = getLocalTodayStr(now);
  const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return plannedWorkouts.filter((pw) => {
    if (pw.status !== 'planned' || !pw.reminderEnabled) return false;
    if (pw.scheduledDate !== todayStr) return false;
    const targetTime = pw.reminderTime && /^\d{2}:\d{2}$/.test(pw.reminderTime)
      ? pw.reminderTime
      : '07:00';
    return nowHm >= targetTime;
  });
}

export async function scheduleWorkoutReminderNotification(
  pw: PlannedWorkout
): Promise<boolean> {
  if (!pw.reminderEnabled) return false;
  const timeStr =
    pw.reminderTime && /^\d{2}:\d{2}$/.test(pw.reminderTime)
      ? pw.reminderTime
      : '07:00';

  if (isNativePlatform()) {
    try {
      const perm = await requestNotificationPermission();
      if (perm !== 'granted') return false;
      const [y, mo, da] = pw.scheduledDate.split('-').map(Number);
      const [hh, mm] = timeStr.split(':').map(Number);
      const at = new Date(y, (mo || 1) - 1, da || 1, hh || 7, mm || 0, 0);
      if (at.getTime() <= Date.now()) return false;
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const id = hashPlannedIdToNotifId(pw.id);
      await LocalNotifications.cancel({ notifications: [{ id }] }).catch(() => {});
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title: `Scheduled Workout Today: ${pw.title}`,
            body:
              pw.strengthSnapshot?.exercises?.length
                ? `${pw.strengthSnapshot.exercises.length} lifts ready in Foundry.`
                : 'Open Foundry to start today’s session.',
            schedule: { at },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  return getNotificationPermission() === 'granted';
}

export async function cancelWorkoutReminderNotification(
  plannedId: string
): Promise<void> {
  if (isNativePlatform()) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.cancel({
        notifications: [{ id: hashPlannedIdToNotifId(plannedId) }],
      });
    } catch {
      // Ignore native cancel errors
    }
  }
}

export async function showScheduledReminderBrowserNotification(
  pw: PlannedWorkout
): Promise<void> {
  if (isNativePlatform() || getNotificationPermission() !== 'granted') return;
  const reg = await getSwRegistration();
  if (!reg) return;
  const baseUrl = getAppBaseUrl();
  const options = {
    body: pw.notes?.trim()
      ? `${pw.title} — ${pw.notes.trim()}`
      : 'Ready when you are. Tap to open Foundry.',
    tag: `foundry-reminder-${pw.id}`,
    renotify: false,
    silent: false,
    icon: `${baseUrl}icon-192.png`,
    badge: `${baseUrl}icon-192.png`,
    data: { url: baseUrl },
    actions: [{ action: 'open', title: 'Open Workout' }],
  } as NotificationOptions;

  await reg.showNotification(`Workout Reminder: ${pw.title}`, options).catch(() => {});
}
