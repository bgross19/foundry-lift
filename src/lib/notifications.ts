import { useEffect, useState } from 'react';
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import { formatWeightDisplay } from '../engine/progression';
import type { WeeklyDigestData } from '../engine/weeklyDigest';
import type { PlannedWorkout } from '../types/running';
import type { ExerciseDef, Units, WeeklyDigestPreferences, Workout } from '../types/workout';
import { formatDuration, formatRest } from './format';
import { getNativePlatform, isNativePlatform } from './nativePlatform';

export const ACTIVE_WORKOUT_TAG = 'foundry-active-workout';
export const REST_COMPLETE_TAG = 'foundry-rest-done';
export const NATIVE_ACTIVE_ID = 4101;
export const NATIVE_REST_DONE_ID = 4102;
export const NATIVE_TEST_ID = 4103;
export const NATIVE_WEEKLY_RECAP_ID = 4104;
export const REMINDER_ID_MIN = 5000;
export const REMINDER_ID_MAX = 99999;
export const MAX_NATIVE_PENDING_REMINDERS = 48;

export const ANDROID_CHANNEL_REST_ALERTS = 'foundry_rest_timer';
export const ANDROID_CHANNEL_WORKOUT_STATUS = 'foundry_workout_status';
export const ANDROID_CHANNEL_REMINDERS = 'foundry_workout_reminders';
export const NATIVE_REST_ACTION_TYPE = 'FOUNDRY_REST_ACTIONS';

export type ExactAlarmPermission = 'granted' | 'denied' | 'unsupported';

export interface NativeNotificationActionEvent {
  actionId: string;
  extra?: Record<string, unknown>;
}

export interface TestNotificationResult {
  ok: boolean;
  reason?: 'denied' | 'unsupported' | 'error';
}

export interface UpcomingNativeReminder {
  id: number;
  plannedWorkoutId: string;
  sport: PlannedWorkout['sport'];
  title: string;
  body: string;
  at: Date;
}

let nativeNotifPermission: NotificationPermission = 'default';
let nativeExactAlarmPermission: ExactAlarmPermission = 'unsupported';
let nativeSetupPromise: Promise<void> | null = null;
let nativeInitPromise: Promise<void> | null = null;
let nativeListenersRegistered = false;

const permissionListeners = new Set<() => void>();
const actionListeners = new Set<(event: NativeNotificationActionEvent) => void>();

function notifyPermissionListeners(): void {
  for (const listener of permissionListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function mapCapacitorPermissionState(display?: string): NotificationPermission {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'default';
}

function getAppBaseUrl(): string {
  const raw =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
    '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function getNativeSound(soundEnabled: boolean): string | undefined {
  return getNativePlatform() === 'ios' && soundEnabled ? 'default' : undefined;
}

function canUseAndroidExactAlarm(): boolean {
  return getNativePlatform() === 'android' && nativeExactAlarmPermission === 'granted';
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

export function getExactAlarmPermission(): ExactAlarmPermission {
  if (!isNativePlatform() || getNativePlatform() !== 'android') return 'unsupported';
  return nativeExactAlarmPermission;
}

export function subscribeNotificationPermission(listener: () => void): () => void {
  permissionListeners.add(listener);
  return () => {
    permissionListeners.delete(listener);
  };
}

export function subscribeNativeNotificationAction(
  listener: (event: NativeNotificationActionEvent) => void
): () => void {
  actionListeners.add(listener);
  return () => {
    actionListeners.delete(listener);
  };
}

export function useNotificationStatus(): {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  exactAlarm: ExactAlarmPermission;
  platform: 'ios' | 'android' | 'web';
} {
  const [snapshot, setSnapshot] = useState(() => ({
    supported: isNotificationSupported(),
    permission: getNotificationPermission(),
    exactAlarm: getExactAlarmPermission(),
    platform: getNativePlatform(),
  }));

  useEffect(() => {
    const update = () => {
      setSnapshot({
        supported: isNotificationSupported(),
        permission: getNotificationPermission(),
        exactAlarm: getExactAlarmPermission(),
        platform: getNativePlatform(),
      });
    };
    update();
    return subscribeNotificationPermission(update);
  }, []);

  return snapshot;
}

async function ensureNativeNotificationSetup(): Promise<void> {
  if (!isNativePlatform()) return;
  if (nativeSetupPromise) return nativeSetupPromise;

  nativeSetupPromise = (async () => {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.registerActionTypes({
        types: [
          {
            id: NATIVE_REST_ACTION_TYPE,
            actions: [
              { id: 'add_30s', title: '+30s', foreground: true },
              { id: 'skip_rest', title: 'Skip Rest', foreground: true },
            ],
          },
        ],
      }).catch(() => {});

      if (getNativePlatform() === 'android') {
        await LocalNotifications.createChannel({
          id: ANDROID_CHANNEL_REST_ALERTS,
          name: 'Rest Timer Alerts',
          description: 'Alerts when your workout rest timer finishes',
          importance: 4,
          visibility: 1,
          vibration: true,
          lights: true,
          lightColor: '#EA580C',
        }).catch(() => {});

        await LocalNotifications.createChannel({
          id: ANDROID_CHANNEL_WORKOUT_STATUS,
          name: 'Active Workout & Live Timer',
          description: 'Silent lock-screen progress and rest countdown during workouts',
          importance: 2,
          visibility: 1,
          vibration: false,
          lights: false,
        }).catch(() => {});

        await LocalNotifications.createChannel({
          id: ANDROID_CHANNEL_REMINDERS,
          name: 'Scheduled Workout Reminders',
          description: 'Reminders for planned strength, run, mobility, and PT sessions',
          importance: 4,
          visibility: 1,
          vibration: true,
          lights: true,
          lightColor: '#EA580C',
        }).catch(() => {});
      }
    } catch {
      nativeSetupPromise = null;
    }
  })();

  return nativeSetupPromise;
}

export async function syncNativeNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isNativePlatform()) return getNotificationPermission();

  const prevPerm = nativeNotifPermission;
  const prevExact = nativeExactAlarmPermission;

  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const permRes = await LocalNotifications.checkPermissions();
    let mapped = mapCapacitorPermissionState(permRes.display);

    if (getNativePlatform() === 'android') {
      if (mapped === 'granted') {
        const enabledRes = await LocalNotifications.areEnabled().catch(() => ({ value: true }));
        if (!enabledRes.value) {
          mapped = 'denied';
        }
      }
      const exactRes = await LocalNotifications.checkExactNotificationSetting().catch(() => ({
        exact_alarm: 'denied',
      }));
      nativeExactAlarmPermission = exactRes.exact_alarm === 'granted' ? 'granted' : 'denied';
    } else {
      nativeExactAlarmPermission = 'unsupported';
    }

    nativeNotifPermission = mapped;
    if (mapped === 'granted') {
      await ensureNativeNotificationSetup();
    }
  } catch {
    // Keep existing state if native bridge check fails transiently
  }

  if (nativeNotifPermission !== prevPerm || nativeExactAlarmPermission !== prevExact) {
    notifyPermissionListeners();
  }
  return nativeNotifPermission;
}

export async function initNativeNotifications(): Promise<void> {
  if (!isNativePlatform()) return;
  if (nativeInitPromise) return nativeInitPromise;

  nativeInitPromise = (async () => {
    await ensureNativeNotificationSetup();
    await syncNativeNotificationPermission();

    if (!nativeListenersRegistered) {
      nativeListenersRegistered = true;
      try {
        const { LocalNotifications } = await import('@capacitor/local-notifications');
        await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
          const payload: NativeNotificationActionEvent = {
            actionId: event.actionId,
            extra:
              event.notification?.extra && typeof event.notification.extra === 'object'
                ? (event.notification.extra as Record<string, unknown>)
                : undefined,
          };
          for (const cb of actionListeners) {
            try {
              cb(payload);
            } catch {
              // Ignore listener errors
            }
          }
        });
      } catch {
        // Ignore listener registration errors
      }

      try {
        const { App } = await import('@capacitor/app');
        await App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) {
            void syncNativeNotificationPermission();
          }
        });
      } catch {
        // Ignore App listener errors
      }
    }
  })();

  return nativeInitPromise;
}

export async function requestNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (isNativePlatform()) {
    const prevPerm = nativeNotifPermission;
    const prevExact = nativeExactAlarmPermission;
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const res = await LocalNotifications.requestPermissions();
      let mapped = mapCapacitorPermissionState(res.display);

      if (getNativePlatform() === 'android') {
        if (mapped === 'granted') {
          const enabledRes = await LocalNotifications.areEnabled().catch(() => ({ value: true }));
          if (!enabledRes.value) {
            mapped = 'denied';
          }
        }
        const exactRes = await LocalNotifications.checkExactNotificationSetting().catch(() => ({
          exact_alarm: 'denied',
        }));
        nativeExactAlarmPermission = exactRes.exact_alarm === 'granted' ? 'granted' : 'denied';
      } else {
        nativeExactAlarmPermission = 'unsupported';
      }

      nativeNotifPermission = mapped;
      if (mapped === 'granted') {
        await ensureNativeNotificationSetup();
      }
    } catch {
      nativeNotifPermission = 'denied';
    }
    if (nativeNotifPermission !== prevPerm || nativeExactAlarmPermission !== prevExact) {
      notifyPermissionListeners();
    }
    return nativeNotifPermission;
  }

  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    const result = await Notification.requestPermission();
    notifyPermissionListeners();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function requestExactAlarmPermission(): Promise<ExactAlarmPermission> {
  if (!isNativePlatform() || getNativePlatform() !== 'android') return 'unsupported';
  const prevExact = nativeExactAlarmPermission;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const res = await LocalNotifications.changeExactNotificationSetting();
    nativeExactAlarmPermission = res.exact_alarm === 'granted' ? 'granted' : 'denied';
  } catch {
    // Keep existing exact alarm state
  }
  if (nativeExactAlarmPermission !== prevExact) {
    notifyPermissionListeners();
  }
  return nativeExactAlarmPermission;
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
    // iOS has no silent persistent notification shade entry; polling would spam banners.
    if (getNativePlatform() === 'ios') return;
    if (nativeNotifPermission !== 'granted') return;
    try {
      await ensureNativeNotificationSetup();
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const hasRestActions = payload.actions.some((a) => a.action === 'add_30s');
      await LocalNotifications.schedule({
        notifications: [
          {
            id: NATIVE_ACTIVE_ID,
            title: payload.title,
            body: payload.body,
            channelId: ANDROID_CHANNEL_WORKOUT_STATUS,
            ongoing: true,
            autoCancel: false,
            smallIcon: 'ic_stat_foundry',
            iconColor: '#EA580C',
            isExactNotification: false,
            actionTypeId: hasRestActions ? NATIVE_REST_ACTION_TYPE : undefined,
            extra: { kind: 'active_workout' },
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

function buildRestCompleteBody(
  nextExerciseName: string | null,
  nextSetSummary: string | null
): string {
  return nextExerciseName
    ? `Up next: ${nextExerciseName}${nextSetSummary ? ` (${nextSetSummary})` : ''}`
    : 'Rest complete — time for your next set';
}

export async function scheduleRestCompleteNotification(params: {
  endsAtMs: number;
  nextExerciseName: string | null;
  nextSetSummary: string | null;
  soundEnabled?: boolean;
}): Promise<void> {
  if (!isNativePlatform()) return;
  if (nativeNotifPermission !== 'granted') return;
  if (params.endsAtMs <= Date.now() + 500) return;

  const body = buildRestCompleteBody(params.nextExerciseName, params.nextSetSummary);
  try {
    await ensureNativeNotificationSetup();
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({
      notifications: [{ id: NATIVE_REST_DONE_ID }],
    }).catch(() => {});
    await LocalNotifications.schedule({
      notifications: [
        {
          id: NATIVE_REST_DONE_ID,
          title: 'Rest Complete — Lift!',
          body,
          schedule: { at: new Date(params.endsAtMs), allowWhileIdle: true },
          channelId: ANDROID_CHANNEL_REST_ALERTS,
          sound: getNativeSound(params.soundEnabled ?? true),
          foreground: false,
          interruptionLevel: 'active',
          smallIcon: 'ic_stat_foundry',
          iconColor: '#EA580C',
          autoCancel: true,
          isExactNotification: canUseAndroidExactAlarm(),
          extra: { kind: 'rest_complete' },
        },
      ],
    });
  } catch {
    // Ignore native schedule errors
  }
}

export async function cancelRestCompleteNotification(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({
      notifications: [{ id: NATIVE_REST_DONE_ID }],
    }).catch(() => {});
    await LocalNotifications.removeDeliveredNotificationsById({
      ids: [NATIVE_REST_DONE_ID],
    }).catch(() => {});
  } catch {
    // Ignore native cancel errors
  }
}

export async function showRestCompleteNotification(
  nextExerciseName: string | null,
  nextSetSummary: string | null,
  soundEnabled = true
): Promise<void> {
  const body = buildRestCompleteBody(nextExerciseName, nextSetSummary);

  if (isNativePlatform()) {
    if (nativeNotifPermission !== 'granted') return;
    try {
      await ensureNativeNotificationSetup();
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({
        notifications: [
          {
            id: NATIVE_REST_DONE_ID,
            title: 'Rest Complete — Lift!',
            body,
            channelId: ANDROID_CHANNEL_REST_ALERTS,
            sound: getNativeSound(soundEnabled),
            foreground: true,
            interruptionLevel: 'active',
            smallIcon: 'ic_stat_foundry',
            iconColor: '#EA580C',
            autoCancel: true,
            isExactNotification: false,
            extra: { kind: 'rest_complete' },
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
      }).catch(() => {});
      await LocalNotifications.removeDeliveredNotificationsById({
        ids: [NATIVE_ACTIVE_ID, NATIVE_REST_DONE_ID],
      }).catch(() => {});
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

export async function sendTestLockScreenNotification(): Promise<TestNotificationResult> {
  if (isNativePlatform()) {
    await syncNativeNotificationPermission();
    if (nativeNotifPermission === 'default') {
      await requestNotificationPermission();
    }
    if (nativeNotifPermission !== 'granted') {
      return { ok: false, reason: 'denied' };
    }
    try {
      await ensureNativeNotificationSetup();
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({
        notifications: [
          {
            id: NATIVE_TEST_ID,
            title: 'Foundry Alerts Ready',
            body: 'Rest timers and scheduled workout reminders will alert your phone.',
            channelId: ANDROID_CHANNEL_REST_ALERTS,
            sound: getNativeSound(true),
            foreground: true,
            interruptionLevel: 'active',
            smallIcon: 'ic_stat_foundry',
            iconColor: '#EA580C',
            autoCancel: true,
            isExactNotification: false,
            extra: { kind: 'test' },
          },
        ],
      });
      return { ok: true };
    } catch {
      return { ok: false, reason: 'error' };
    }
  }

  if (!isNotificationSupported()) return { ok: false, reason: 'unsupported' };
  if (getNotificationPermission() !== 'granted') return { ok: false, reason: 'denied' };
  const reg = await getSwRegistration();
  if (!reg) return { ok: false, reason: 'error' };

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

  try {
    await reg.showNotification('Foundry Lock-Screen Ready', options);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export function hashPlannedIdToNotifId(plannedId: string): number {
  let hash = 0;
  for (let i = 0; i < plannedId.length; i++) {
    hash = (hash * 31 + plannedId.charCodeAt(i)) >>> 0;
  }
  return REMINDER_ID_MIN + (hash % (REMINDER_ID_MAX - REMINDER_ID_MIN + 1));
}

function getLocalTodayStr(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parsePlannedReminderDate(pw: PlannedWorkout): Date | null {
  if (!pw.scheduledDate || !/^\d{4}-\d{2}-\d{2}$/.test(pw.scheduledDate)) return null;
  const [y, mo, da] = pw.scheduledDate.split('-').map(Number);
  const timeStr =
    pw.reminderTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(pw.reminderTime)
      ? pw.reminderTime
      : '07:00';
  const [hh, mm] = timeStr.split(':').map(Number);
  const at = new Date(
    y,
    (Number.isFinite(mo) ? mo : 1) - 1,
    Number.isFinite(da) ? da : 1,
    Number.isFinite(hh) ? hh : 7,
    Number.isFinite(mm) ? mm : 0,
    0,
    0
  );
  return Number.isNaN(at.getTime()) ? null : at;
}

function formatReminderBody(pw: PlannedWorkout): string {
  if (pw.strengthSnapshot?.exercises?.length) {
    const unitLabel =
      pw.sport === 'mobility' || pw.sport === 'physical_therapy' ? 'drills' : 'lifts';
    return `${pw.strengthSnapshot.exercises.length} ${unitLabel} ready in Foundry.`;
  }
  if (pw.sport === 'run' || pw.sport === 'bike') {
    const label = pw.sport === 'bike' ? 'ride' : 'run';
    return pw.notes?.trim()
      ? `Planned ${label} — ${pw.notes.trim()}`
      : `Planned ${label} ready in Foundry.`;
  }
  if (pw.notes?.trim()) {
    return pw.notes.trim();
  }
  return 'Open Foundry to start today’s session.';
}

export function buildUpcomingNativeReminders(
  plannedWorkouts: PlannedWorkout[],
  nowMs: number = Date.now(),
  maxCount: number = MAX_NATIVE_PENDING_REMINDERS
): UpcomingNativeReminder[] {
  const candidates: UpcomingNativeReminder[] = [];
  for (const pw of plannedWorkouts) {
    if (pw.status !== 'planned' || !pw.reminderEnabled) continue;
    const at = parsePlannedReminderDate(pw);
    if (!at || at.getTime() <= nowMs) continue;
    candidates.push({
      id: hashPlannedIdToNotifId(pw.id),
      plannedWorkoutId: pw.id,
      sport: pw.sport,
      title: `Scheduled Workout Today: ${pw.title}`,
      body: formatReminderBody(pw),
      at,
    });
  }

  candidates.sort((a, b) => a.at.getTime() - b.at.getTime());

  const deduped: UpcomingNativeReminder[] = [];
  const seenIds = new Set<number>();
  for (const item of candidates) {
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    deduped.push(item);
    if (deduped.length >= maxCount) break;
  }
  return deduped;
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
    const targetTime =
      pw.reminderTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(pw.reminderTime)
        ? pw.reminderTime
        : '07:00';
    return nowHm >= targetTime;
  });
}

function buildNativeReminderSchema(reminder: UpcomingNativeReminder): LocalNotificationSchema {
  return {
    id: reminder.id,
    title: reminder.title,
    body: reminder.body,
    schedule: { at: reminder.at, allowWhileIdle: true },
    channelId: ANDROID_CHANNEL_REMINDERS,
    sound: getNativeSound(true),
    foreground: true,
    interruptionLevel: 'active',
    smallIcon: 'ic_stat_foundry',
    iconColor: '#EA580C',
    autoCancel: true,
    isExactNotification: canUseAndroidExactAlarm(),
    extra: {
      kind: 'workout_reminder',
      plannedWorkoutId: reminder.plannedWorkoutId,
      sport: reminder.sport,
    },
  };
}

export async function scheduleWorkoutReminderNotification(
  pw: PlannedWorkout
): Promise<boolean> {
  if (!pw.reminderEnabled || pw.status !== 'planned') return false;
  const at = parsePlannedReminderDate(pw);
  if (!at) return false;

  if (isNativePlatform()) {
    if (at.getTime() <= Date.now()) return false;
    try {
      await syncNativeNotificationPermission();
      const perm =
        nativeNotifPermission === 'default'
          ? await requestNotificationPermission()
          : nativeNotifPermission;
      if (perm !== 'granted') return false;
      await ensureNativeNotificationSetup();
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const reminder = buildUpcomingNativeReminders([pw], Date.now(), 1)[0];
      if (!reminder) return false;
      await LocalNotifications.cancel({ notifications: [{ id: reminder.id }] }).catch(() => {});
      await LocalNotifications.schedule({
        notifications: [buildNativeReminderSchema(reminder)],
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
    const id = hashPlannedIdToNotifId(plannedId);
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.cancel({
        notifications: [{ id }],
      }).catch(() => {});
      await LocalNotifications.removeDeliveredNotificationsById({
        ids: [id],
      }).catch(() => {});
    } catch {
      // Ignore native cancel errors
    }
  }
}

function pendingMatchesReminder(
  pending: { id: number; title?: string; body?: string; schedule?: { at?: Date | string } },
  desired: UpcomingNativeReminder
): boolean {
  if (pending.title !== desired.title || pending.body !== desired.body) return false;
  const rawAt = pending.schedule?.at;
  if (!rawAt) return false;
  const pendingMs = rawAt instanceof Date ? rawAt.getTime() : new Date(rawAt).getTime();
  if (!Number.isFinite(pendingMs)) return false;
  return Math.abs(pendingMs - desired.at.getTime()) <= 1000;
}

export async function syncScheduledWorkoutReminders(
  plannedWorkouts: PlannedWorkout[]
): Promise<number> {
  if (!isNativePlatform() || nativeNotifPermission !== 'granted') return 0;

  try {
    await ensureNativeNotificationSetup();
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const desired = buildUpcomingNativeReminders(plannedWorkouts);
    const desiredById = new Map(desired.map((item) => [item.id, item]));

    const pendingRes = await LocalNotifications.getPending().catch(() => ({
      notifications: [],
    }));
    const pendingReminders = pendingRes.notifications.filter(
      (n) => n.id >= REMINDER_ID_MIN && n.id <= REMINDER_ID_MAX
    );

    const toCancelIds = new Set<number>();
    const alreadySyncedIds = new Set<number>();

    for (const pending of pendingReminders) {
      const match = desiredById.get(pending.id);
      if (!match || !pendingMatchesReminder(pending, match)) {
        toCancelIds.add(pending.id);
      } else {
        alreadySyncedIds.add(pending.id);
      }
    }

    if (toCancelIds.size > 0) {
      await LocalNotifications.cancel({
        notifications: Array.from(toCancelIds).map((id) => ({ id })),
      }).catch(() => {});
    }

    const toSchedule = desired.filter((item) => !alreadySyncedIds.has(item.id));
    if (toSchedule.length > 0) {
      await LocalNotifications.schedule({
        notifications: toSchedule.map(buildNativeReminderSchema),
      });
    }

    return desired.length;
  } catch {
    return 0;
  }
}

export interface WeeklyRecapNotificationPayload {
  id: number;
  title: string;
  body: string;
  at: Date;
}

export function getNextWeeklyRecapDate(
  dayOfWeek: number,
  hour: number,
  now: Date = new Date()
): Date {
  const safeDay = ((Math.round(dayOfWeek) % 7) + 7) % 7;
  const safeHour = ((Math.round(hour) % 24) + 24) % 24;
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), safeHour, 0, 0, 0);
  const deltaDays = (safeDay - target.getDay() + 7) % 7;
  target.setDate(target.getDate() + deltaDays);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 7);
  }
  return target;
}

export function buildWeeklyStrengthRecapNotification(
  digest: WeeklyDigestData,
  prefs: Pick<WeeklyDigestPreferences, 'dayOfWeek' | 'hour'>,
  now: Date = new Date()
): WeeklyRecapNotificationPayload {
  const at = getNextWeeklyRecapDate(prefs.dayOfWeek, prefs.hour, now);
  const sg = digest.strengthGain;
  if (sg && sg.avgDeltaPct > 0) {
    const liftWord = sg.matchedLiftCount === 1 ? 'lift' : 'lifts';
    return {
      id: NATIVE_WEEKLY_RECAP_ID,
      title: `Foundry Weekly: +${sg.avgDeltaPct}% Stronger`,
      body: `You got +${sg.avgDeltaPct}% stronger across ${sg.matchedLiftCount} ${liftWord} this week${
        sg.topMover ? ` (${sg.topMover.exerciseName} led at +${sg.topMover.deltaPct}%)` : ''
      }.`,
      at,
    };
  }
  if (sg && sg.matchedLiftCount > 0) {
    const liftWord = sg.matchedLiftCount === 1 ? 'lift' : 'lifts';
    const sessionWord = digest.sessionsThisWeek === 1 ? 'session' : 'sessions';
    return {
      id: NATIVE_WEEKLY_RECAP_ID,
      title: 'Foundry Weekly Strength Recap',
      body: `Estimated 1RM ${
        sg.avgDeltaPct === 0 ? 'held steady (0%)' : `${sg.avgDeltaPct}% vs. prior baseline`
      } across ${sg.matchedLiftCount} ${liftWord} (${digest.sessionsThisWeek} ${sessionWord}).`,
      at,
    };
  }
  if (digest.sessionsThisWeek > 0) {
    const sessionWord = digest.sessionsThisWeek === 1 ? 'Session' : 'Sessions';
    return {
      id: NATIVE_WEEKLY_RECAP_ID,
      title: `Foundry Weekly Recap: ${digest.sessionsThisWeek} ${sessionWord}`,
      body: `You logged ${digest.workingSetsThisWeek} working sets and ${digest.tonnageThisWeek.toLocaleString()} ${digest.units} this week. Tap to view your progress.`,
      at,
    };
  }
  return {
    id: NATIVE_WEEKLY_RECAP_ID,
    title: 'Foundry Weekly Check-In',
    body: `Your ${digest.freshestMuscles[0]?.label ?? 'muscles'} are ${
      digest.freshestMuscles[0]?.pct ?? 100
    }% ready. Tap to plan your week.`,
    at,
  };
}

export async function syncWeeklyRecapNotification(
  enabled: boolean,
  payload: WeeklyRecapNotificationPayload | null
): Promise<boolean> {
  if (!isNativePlatform()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (!enabled || !payload || nativeNotifPermission !== 'granted') {
      await LocalNotifications.cancel({
        notifications: [{ id: NATIVE_WEEKLY_RECAP_ID }],
      }).catch(() => {});
      return false;
    }

    await ensureNativeNotificationSetup();
    const pendingRes = await LocalNotifications.getPending().catch(() => ({
      notifications: [],
    }));
    const existing = pendingRes.notifications.find((n) => n.id === NATIVE_WEEKLY_RECAP_ID);
    if (existing && pendingMatchesReminder(existing, { ...payload, plannedWorkoutId: 'weekly-recap', sport: 'strength' })) {
      return true;
    }

    await LocalNotifications.cancel({
      notifications: [{ id: NATIVE_WEEKLY_RECAP_ID }],
    }).catch(() => {});
    await LocalNotifications.schedule({
      notifications: [
        {
          id: NATIVE_WEEKLY_RECAP_ID,
          title: payload.title,
          body: payload.body,
          schedule: { at: payload.at, allowWhileIdle: true },
          channelId: ANDROID_CHANNEL_REMINDERS,
          sound: getNativeSound(true),
          foreground: true,
          interruptionLevel: 'active',
          smallIcon: 'ic_stat_foundry',
          iconColor: '#EA580C',
          autoCancel: true,
          isExactNotification: canUseAndroidExactAlarm(),
          extra: {
            kind: 'weekly_recap',
          },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelAllScheduledWorkoutReminders(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const pendingRes = await LocalNotifications.getPending().catch(() => ({
      notifications: [],
    }));
    const reminderIds = pendingRes.notifications
      .map((n) => n.id)
      .filter((id) => id >= REMINDER_ID_MIN && id <= REMINDER_ID_MAX);

    if (reminderIds.length > 0) {
      await LocalNotifications.cancel({
        notifications: reminderIds.map((id) => ({ id })),
      }).catch(() => {});
      await LocalNotifications.removeDeliveredNotificationsById({
        ids: reminderIds,
      }).catch(() => {});
    }
  } catch {
    // Ignore native cancel errors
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

export function resetNotificationStateForTests(): void {
  nativeNotifPermission = 'default';
  nativeExactAlarmPermission = 'unsupported';
  nativeSetupPromise = null;
  nativeInitPromise = null;
  nativeListenersRegistered = false;
  permissionListeners.clear();
  actionListeners.clear();
}
