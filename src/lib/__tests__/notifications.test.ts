import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import type { PlannedWorkout } from '../../types/running';
import type { Workout } from '../../types/workout';

const mockState = {
  platform: 'web' as 'ios' | 'android' | 'web',
  native: false,
  checkPermissionsDisplay: 'prompt' as string,
  requestPermissionsDisplay: 'granted' as string,
  areEnabledValue: true,
  exactAlarm: 'denied' as 'granted' | 'denied',
  changeExactAlarm: 'granted' as 'granted' | 'denied',
  pendingNotifications: [] as Array<{
    id: number;
    title?: string;
    body?: string;
    schedule?: { at?: Date | string };
  }>,
  actionListeners: [] as Array<(event: { actionId: string; notification?: { extra?: unknown } }) => void>,
  appStateListeners: [] as Array<(state: { isActive: boolean }) => void>,
};

const localNotificationsMock = {
  checkPermissions: vi.fn(async () => ({ display: mockState.checkPermissionsDisplay })),
  requestPermissions: vi.fn(async () => ({ display: mockState.requestPermissionsDisplay })),
  areEnabled: vi.fn(async () => ({ value: mockState.areEnabledValue })),
  checkExactNotificationSetting: vi.fn(async () => ({ exact_alarm: mockState.exactAlarm })),
  changeExactNotificationSetting: vi.fn(async () => ({
    exact_alarm: mockState.changeExactAlarm,
  })),
  registerActionTypes: vi.fn(async (_opts: unknown) => {}),
  createChannel: vi.fn(async (_channel: { id: string } & Record<string, unknown>) => {}),
  schedule: vi.fn(async (opts: { notifications: Array<{ id: number }> }) => ({
    notifications: opts.notifications.map((n) => ({ id: n.id })),
  })),
  cancel: vi.fn(async () => {}),
  removeDeliveredNotificationsById: vi.fn(async () => {}),
  getPending: vi.fn(async () => ({ notifications: mockState.pendingNotifications })),
  addListener: vi.fn(
    async (
      _eventName: string,
      cb: (event: { actionId: string; notification?: { extra?: unknown } }) => void
    ) => {
      mockState.actionListeners.push(cb);
      return { remove: async () => {} };
    }
  ),
};

const appMock = {
  addListener: vi.fn(async (_eventName: string, cb: (state: { isActive: boolean }) => void) => {
    mockState.appStateListeners.push(cb);
    return { remove: async () => {} };
  }),
};

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockState.native,
    getPlatform: () => mockState.platform,
  },
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: localNotificationsMock,
}));

vi.mock('@capacitor/app', () => ({
  App: appMock,
}));

import {
  ACTIVE_WORKOUT_TAG,
  ANDROID_CHANNEL_REMINDERS,
  ANDROID_CHANNEL_REST_ALERTS,
  ANDROID_CHANNEL_WORKOUT_STATUS,
  buildUpcomingNativeReminders,
  buildWeeklyStrengthRecapNotification,
  buildWorkoutNotificationPayload,
  cancelWorkoutReminderNotification,
  checkDueInAppReminders,
  clearWorkoutNotifications,
  findNextPendingSet,
  getExactAlarmPermission,
  getNextWeeklyRecapDate,
  getNotificationPermission,
  hashPlannedIdToNotifId,
  initNativeNotifications,
  NATIVE_ACTIVE_ID,
  NATIVE_REST_ACTION_TYPE,
  NATIVE_REST_DONE_ID,
  NATIVE_TEST_ID,
  NATIVE_WEEKLY_RECAP_ID,
  requestNotificationPermission,
  resetNotificationStateForTests,
  scheduleRestCompleteNotification,
  sendTestLockScreenNotification,
  showActiveWorkoutNotification,
  subscribeNativeNotificationAction,
  syncNativeNotificationPermission,
  syncScheduledWorkoutReminders,
} from '../notifications';

describe('lock-screen workout notification builder', () => {
  const sampleWorkout: Workout = {
    id: 'w-1',
    splitId: 'ppl',
    dayKey: 'legs',
    title: 'Legs',
    gymProfile: 'school',
    startedAt: '2026-11-30T17:00:00.000Z',
    completedAt: null,
    durationSec: 0,
    totalVolume: 0,
    notes: '',
    cooldownCompleted: false,
    updatedAt: '2026-11-30T17:00:00.000Z',
    exercises: [
      {
        id: 'ex-1',
        exerciseId: 'bb_back_squat',
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: null,
        updatedAt: '2026-11-30T17:00:00.000Z',
        sets: [
          {
            id: 'wu-1',
            setIndex: 0,
            isWarmup: true,
            weight: 95,
            reps: 6,
            completed: false,
            isPr: false,
            completedAt: null,
            updatedAt: '2026-11-30T17:00:00.000Z',
          },
          {
            id: 's-1',
            setIndex: 1,
            isWarmup: false,
            weight: 185,
            reps: 6,
            completed: true,
            isPr: false,
            completedAt: '2026-11-30T17:05:00.000Z',
            updatedAt: '2026-11-30T17:05:00.000Z',
          },
          {
            id: 's-2',
            setIndex: 2,
            isWarmup: false,
            weight: 185,
            reps: 6,
            completed: false,
            isPr: false,
            completedAt: null,
            updatedAt: '2026-11-30T17:00:00.000Z',
          },
        ],
      },
      {
        id: 'ex-2',
        exerciseId: 'pull_up',
        orderIndex: 1,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: null,
        updatedAt: '2026-11-30T17:00:00.000Z',
        sets: [
          {
            id: 's-3',
            setIndex: 0,
            isWarmup: false,
            weight: 0,
            reps: 8,
            completed: false,
            isPr: false,
            completedAt: null,
            updatedAt: '2026-11-30T17:00:00.000Z',
          },
        ],
      },
    ],
  };

  it('skips warmups and completed sets when finding the next pending working set', () => {
    const next = findNextPendingSet(sampleWorkout, EXERCISE_MAP, 'lbs');
    expect(next).toEqual({
      exerciseName: 'Barbell Back Squat',
      setSummary: '185 lbs × 6',
    });

    const bwWorkout: Workout = {
      ...sampleWorkout,
      exercises: [sampleWorkout.exercises[1]],
    };
    expect(findNextPendingSet(bwWorkout, EXERCISE_MAP, 'lbs')).toEqual({
      exerciseName: 'Pull-Ups (Pronated)',
      setSummary: 'BW × 8',
    });
  });

  it('builds rest-timer lock-screen notification with +30s and Skip Rest actions', () => {
    const endsAt = Date.now() + 105_000;
    const payload = buildWorkoutNotificationPayload({
      workout: sampleWorkout,
      exerciseMap: EXERCISE_MAP,
      units: 'lbs',
      elapsedSec: 720,
      completedSets: 1,
      totalWorkingSets: 3,
      restRemainingSec: 105,
      restEndsAtMs: endsAt,
      restExerciseName: 'Barbell Back Squat',
    });

    expect(payload.tag).toBe(ACTIVE_WORKOUT_TAG);
    expect(payload.title).toContain('Rest 1:45 · Ends');
    expect(payload.body).toContain('Next: Barbell Back Squat (185 lbs × 6)');
    expect(payload.body).toContain('1/3 sets');
    expect(payload.actions.map((a) => a.action)).toEqual(['add_30s', 'skip_rest']);
  });

  it('builds active-lifting notification when not resting', () => {
    const payload = buildWorkoutNotificationPayload({
      workout: sampleWorkout,
      exerciseMap: EXERCISE_MAP,
      units: 'lbs',
      elapsedSec: 1450,
      completedSets: 1,
      totalWorkingSets: 3,
      restRemainingSec: null,
      restEndsAtMs: null,
      restExerciseName: null,
    });

    expect(payload.title).toBe('Legs · 24:10');
    expect(payload.actions.map((a) => a.action)).toEqual(['open']);
  });
});

describe('scheduled workout reminder checks', () => {
  it('returns only today planned workouts whose reminder time has arrived', () => {
    const now = new Date(2026, 11, 10, 9, 30, 0); // 2026-12-10 09:30 local
    const planned: PlannedWorkout[] = [
      {
        id: 'due-1',
        scheduledDate: '2026-12-10',
        sport: 'strength',
        title: 'Push Day',
        notes: '',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '08:00',
        updatedAt: now.toISOString(),
      },
      {
        id: 'future-time',
        scheduledDate: '2026-12-10',
        sport: 'strength',
        title: 'Pull Day',
        notes: '',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '17:00',
        updatedAt: now.toISOString(),
      },
      {
        id: 'completed-1',
        scheduledDate: '2026-12-10',
        sport: 'strength',
        title: 'Already Done',
        notes: '',
        status: 'completed',
        reminderEnabled: true,
        reminderTime: '07:00',
        updatedAt: now.toISOString(),
      },
      {
        id: 'tomorrow-1',
        scheduledDate: '2026-12-11',
        sport: 'strength',
        title: 'Legs Tomorrow',
        notes: '',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '07:00',
        updatedAt: now.toISOString(),
      },
    ];

    const due = checkDueInAppReminders(planned, now);
    expect(due.map((p) => p.id)).toEqual(['due-1']);
  });

  it('builds sorted upcoming reminders capped at maxCount and handles 00:xx times', () => {
    const now = new Date(2026, 11, 17, 0, 15, 0).getTime();
    const planned: PlannedWorkout[] = [
      {
        id: 'past-1',
        scheduledDate: '2026-12-17',
        sport: 'strength',
        title: 'Past Midnight',
        notes: '',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '00:10',
        updatedAt: new Date(now).toISOString(),
      },
      {
        id: 'midnight-next',
        scheduledDate: '2026-12-18',
        sport: 'run',
        title: 'Early Track',
        notes: '6x400m',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '00:30',
        updatedAt: new Date(now).toISOString(),
      },
      {
        id: 'today-evening',
        scheduledDate: '2026-12-17',
        sport: 'bike',
        title: 'Zone 2 Spin',
        notes: '',
        status: 'planned',
        reminderEnabled: true,
        reminderTime: '18:00',
        updatedAt: new Date(now).toISOString(),
      },
      {
        id: 'done-1',
        scheduledDate: '2026-12-19',
        sport: 'strength',
        title: 'Completed Lift',
        notes: '',
        status: 'completed',
        reminderEnabled: true,
        reminderTime: '07:00',
        updatedAt: new Date(now).toISOString(),
      },
    ];

    const upcoming = buildUpcomingNativeReminders(planned, now, 10);
    expect(upcoming.map((r) => r.plannedWorkoutId)).toEqual(['today-evening', 'midnight-next']);
    expect(upcoming[1].at.getHours()).toBe(0);
    expect(upcoming[1].at.getMinutes()).toBe(30);
    expect(upcoming[1].body).toContain('Planned run — 6x400m');
  });
});

describe('native iOS & Android notification wiring', () => {
  beforeEach(() => {
    resetNotificationStateForTests();
    vi.clearAllMocks();
    mockState.platform = 'web';
    mockState.native = false;
    mockState.checkPermissionsDisplay = 'prompt';
    mockState.requestPermissionsDisplay = 'granted';
    mockState.areEnabledValue = true;
    mockState.exactAlarm = 'denied';
    mockState.changeExactAlarm = 'granted';
    mockState.pendingNotifications = [];
    mockState.actionListeners = [];
    mockState.appStateListeners = [];
  });

  afterEach(() => {
    resetNotificationStateForTests();
  });

  it('starts native permission as default until synced and maps OS status accurately', async () => {
    mockState.native = true;
    mockState.platform = 'android';
    expect(getNotificationPermission()).toBe('default');

    mockState.checkPermissionsDisplay = 'prompt';
    expect(await syncNativeNotificationPermission()).toBe('default');

    // Even if display is granted, Android app-level notification toggle off resolves to denied
    mockState.checkPermissionsDisplay = 'granted';
    mockState.areEnabledValue = false;
    mockState.exactAlarm = 'denied';
    expect(await syncNativeNotificationPermission()).toBe('denied');
    expect(getExactAlarmPermission()).toBe('denied');

    mockState.areEnabledValue = true;
    mockState.exactAlarm = 'granted';
    expect(await syncNativeNotificationPermission()).toBe('granted');
    expect(getExactAlarmPermission()).toBe('granted');
  });

  it('initializes Android channels, action types, and native action forwarding without fake sounds', async () => {
    mockState.native = true;
    mockState.platform = 'android';
    mockState.checkPermissionsDisplay = 'granted';
    mockState.areEnabledValue = true;

    await initNativeNotifications();

    expect(localNotificationsMock.registerActionTypes).toHaveBeenCalledWith({
      types: [
        {
          id: NATIVE_REST_ACTION_TYPE,
          actions: [
            { id: 'add_30s', title: '+30s', foreground: true },
            { id: 'skip_rest', title: 'Skip Rest', foreground: true },
          ],
        },
      ],
    });
    expect(localNotificationsMock.createChannel).toHaveBeenCalledTimes(3);
    const channelIds = localNotificationsMock.createChannel.mock.calls.map(
      (c) => (c[0] as { id: string }).id
    );
    expect(channelIds).toEqual([
      ANDROID_CHANNEL_REST_ALERTS,
      ANDROID_CHANNEL_WORKOUT_STATUS,
      ANDROID_CHANNEL_REMINDERS,
    ]);
    for (const [channel] of localNotificationsMock.createChannel.mock.calls) {
      expect(channel).not.toHaveProperty('sound');
    }

    const received: string[] = [];
    const unsub = subscribeNativeNotificationAction((ev) => received.push(ev.actionId));
    mockState.actionListeners[0]?.({ actionId: 'add_30s' });
    mockState.actionListeners[0]?.({ actionId: 'skip_rest' });
    unsub();
    expect(received).toEqual(['add_30s', 'skip_rest']);
  });

  it('skips ongoing polling on iOS and schedules background rest-complete alerts with default sound', async () => {
    mockState.native = true;
    mockState.platform = 'ios';
    mockState.checkPermissionsDisplay = 'granted';
    await syncNativeNotificationPermission();

    await showActiveWorkoutNotification({
      title: 'Rest 1:30 · Ends 7:15 AM',
      body: 'Next: Bench Press · 1/3 sets',
      tag: ACTIVE_WORKOUT_TAG,
      renotify: false,
      silent: true,
      requireInteraction: true,
      actions: [{ action: 'add_30s', title: '+30s' }],
    });
    expect(localNotificationsMock.schedule).not.toHaveBeenCalled();

    const futureMs = Date.now() + 90_000;
    await scheduleRestCompleteNotification({
      endsAtMs: futureMs,
      nextExerciseName: 'Barbell Bench Press',
      nextSetSummary: '185 lbs × 6',
      soundEnabled: true,
    });
    expect(localNotificationsMock.schedule).toHaveBeenCalledTimes(1);
    const scheduled = localNotificationsMock.schedule.mock.calls[0][0].notifications[0];
    expect(scheduled).toMatchObject({
      id: NATIVE_REST_DONE_ID,
      sound: 'default',
      foreground: false,
      interruptionLevel: 'active',
      schedule: { at: new Date(futureMs), allowWhileIdle: true },
    });
  });

  it('schedules Android ongoing status with isExactNotification: false and clears both pending and delivered notifications', async () => {
    mockState.native = true;
    mockState.platform = 'android';
    mockState.checkPermissionsDisplay = 'granted';
    mockState.areEnabledValue = true;
    mockState.exactAlarm = 'denied';
    await syncNativeNotificationPermission();

    await showActiveWorkoutNotification({
      title: 'Rest 1:00 · Ends 7:15 AM',
      body: 'Next: Squat · 2/4 sets',
      tag: ACTIVE_WORKOUT_TAG,
      renotify: false,
      silent: true,
      requireInteraction: true,
      actions: [
        { action: 'add_30s', title: '+30s' },
        { action: 'skip_rest', title: 'Skip Rest' },
      ],
    });
    const ongoingNotif = localNotificationsMock.schedule.mock.calls[0][0].notifications[0];
    expect(ongoingNotif).toMatchObject({
      id: NATIVE_ACTIVE_ID,
      channelId: ANDROID_CHANNEL_WORKOUT_STATUS,
      ongoing: true,
      autoCancel: false,
      smallIcon: 'ic_stat_foundry',
      iconColor: '#EA580C',
      isExactNotification: false,
      actionTypeId: NATIVE_REST_ACTION_TYPE,
    });

    await scheduleRestCompleteNotification({
      endsAtMs: Date.now() + 60_000,
      nextExerciseName: 'Squat',
      nextSetSummary: '225 lbs × 5',
    });
    const restNotif = localNotificationsMock.schedule.mock.calls[1][0].notifications[0];
    expect(restNotif).toMatchObject({
      id: NATIVE_REST_DONE_ID,
      channelId: ANDROID_CHANNEL_REST_ALERTS,
      isExactNotification: false,
    });

    await clearWorkoutNotifications();
    expect(localNotificationsMock.cancel).toHaveBeenCalledWith({
      notifications: [{ id: NATIVE_ACTIVE_ID }, { id: NATIVE_REST_DONE_ID }],
    });
    expect(localNotificationsMock.removeDeliveredNotificationsById).toHaveBeenCalledWith({
      ids: [NATIVE_ACTIVE_ID, NATIVE_REST_DONE_ID],
    });
  });

  it('sends test notification with foreground: true and returns failure reason when denied', async () => {
    mockState.native = true;
    mockState.platform = 'ios';
    mockState.checkPermissionsDisplay = 'denied';
    mockState.requestPermissionsDisplay = 'denied';

    const deniedRes = await sendTestLockScreenNotification();
    expect(deniedRes).toEqual({ ok: false, reason: 'denied' });

    mockState.checkPermissionsDisplay = 'granted';
    const okRes = await sendTestLockScreenNotification();
    expect(okRes).toEqual({ ok: true });
    const testNotif = localNotificationsMock.schedule.mock.calls[0][0].notifications[0];
    expect(testNotif).toMatchObject({
      id: NATIVE_TEST_ID,
      foreground: true,
      sound: 'default',
      isExactNotification: false,
    });
  });

  it('reconciles scheduled workout reminders without prompting when denied and cancels stale IDs', async () => {
    mockState.native = true;
    mockState.platform = 'android';
    mockState.checkPermissionsDisplay = 'prompt';
    await syncNativeNotificationPermission();

    const futureWorkout: PlannedWorkout = {
      id: 'pw-future-1',
      scheduledDate: '2099-05-01',
      sport: 'strength',
      title: 'Upper Body',
      notes: '',
      status: 'planned',
      reminderEnabled: true,
      reminderTime: '06:45',
      updatedAt: '2026-12-17T00:00:00.000Z',
    };

    // Does not prompt when permission is not granted
    expect(await syncScheduledWorkoutReminders([futureWorkout])).toBe(0);
    expect(requestNotificationPermission).toBeDefined();
    expect(localNotificationsMock.requestPermissions).not.toHaveBeenCalled();

    // Once granted, reconciles pending reminders
    mockState.checkPermissionsDisplay = 'granted';
    mockState.areEnabledValue = true;
    await syncNativeNotificationPermission();

    const staleId = 99001;
    mockState.pendingNotifications = [
      { id: staleId, title: 'Old Reminder', body: 'Stale', schedule: { at: new Date('2099-01-01T07:00:00') } },
      { id: NATIVE_ACTIVE_ID, title: 'Active Workout' }, // non-reminder ID must not be touched
    ];

    const syncedCount = await syncScheduledWorkoutReminders([futureWorkout]);
    expect(syncedCount).toBe(1);
    expect(localNotificationsMock.cancel).toHaveBeenCalledWith({
      notifications: [{ id: staleId }],
    });
    const scheduledReminder = localNotificationsMock.schedule.mock.calls[0][0].notifications[0];
    expect(scheduledReminder).toMatchObject({
      id: hashPlannedIdToNotifId('pw-future-1'),
      channelId: ANDROID_CHANNEL_REMINDERS,
      isExactNotification: false,
    });

    await cancelWorkoutReminderNotification('pw-future-1');
    expect(localNotificationsMock.removeDeliveredNotificationsById).toHaveBeenCalledWith({
      ids: [hashPlannedIdToNotifId('pw-future-1')],
    });
  });

  it('computes next weekly recap date and formats estimated-1RM strength gain notifications', () => {
    // Wednesday 2026-12-23 10:00 local
    const wed = new Date(2026, 11, 23, 10, 0, 0);
    const sameDayLater = getNextWeeklyRecapDate(3, 18, wed);
    expect(sameDayLater.getDay()).toBe(3);
    expect(sameDayLater.getDate()).toBe(23);
    expect(sameDayLater.getHours()).toBe(18);

    const sameDayPast = getNextWeeklyRecapDate(3, 8, wed);
    expect(sameDayPast.getDay()).toBe(3);
    expect(sameDayPast.getDate()).toBe(30);

    const sundayNext = getNextWeeklyRecapDate(0, 18, wed);
    expect(sundayNext.getDay()).toBe(0);
    expect(sundayNext.getDate()).toBe(27);

    const baseDigest = {
      subject: '',
      periodLabel: '',
      units: 'lbs' as const,
      runDistanceUnit: 'mi' as const,
      sessionsThisWeek: 3,
      sessionsPrevWeek: 3,
      weeklyGoal: 4,
      weeklyStreak: 2,
      tonnageThisWeek: 18500,
      tonnagePrevWeek: 17000,
      tonnageDeltaPct: 9,
      strengthGain: {
        avgDeltaPct: 2.4,
        matchedLiftCount: 5,
        topMover: {
          exerciseId: 'bb_back_squat',
          exerciseName: 'Barbell Back Squat',
          deltaPct: 4.1,
          beforeE1rm: 245,
          afterE1rm: 255,
        },
      },
      cumulativeVolume: 50000,
      volumeEquivalencyHeadline: '',
      workingSetsThisWeek: 32,
      runsThisWeek: 0,
      runDistanceThisWeek: 0,
      runDistancePrevWeek: 0,
      prsThisWeek: [],
      recentWorkouts: [],
      freshestMuscles: [{ muscle: 'chest' as const, label: 'Chest', pct: 100 }],
      upcomingScheduled: [],
      raceCountdown: null,
      encouragementTitle: '',
      encouragementBody: '',
      runnerFeaturesEnabled: false,
    };

    const upNotif = buildWeeklyStrengthRecapNotification(baseDigest, { dayOfWeek: 0, hour: 18 }, wed);
    expect(upNotif.id).toBe(NATIVE_WEEKLY_RECAP_ID);
    expect(upNotif.title).toBe('Foundry Weekly: +2.4% Stronger');
    expect(upNotif.body).toContain('+2.4% stronger across 5 lifts');
    expect(upNotif.body).toContain('Barbell Back Squat led at +4.1%');

    const flatNotif = buildWeeklyStrengthRecapNotification(
      {
        ...baseDigest,
        strengthGain: { avgDeltaPct: 0, matchedLiftCount: 3, topMover: null },
      },
      { dayOfWeek: 0, hour: 18 },
      wed
    );
    expect(flatNotif.body).toContain('held steady (0%)');

    const fallbackNotif = buildWeeklyStrengthRecapNotification(
      { ...baseDigest, strengthGain: null },
      { dayOfWeek: 0, hour: 18 },
      wed
    );
    expect(fallbackNotif.title).toContain('3 Sessions');
  });
});
