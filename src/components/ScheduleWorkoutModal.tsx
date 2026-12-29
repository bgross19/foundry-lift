import { useMemo, useState } from 'react';
import { Bell, Calendar, Check, Dumbbell, RefreshCw, Repeat, X } from 'lucide-react';
import { formatGymProfileLabel, SPLITS } from '../data/splits';
import { toLocalDateString } from '../engine/hybridPlan';
import {
  buildRecurringPlannedWorkouts,
  type RecurrencePattern,
  type RecurrenceScope,
} from '../engine/recurringSchedule';
import {
  clampPtDurationWeeks,
  suggestWeekdaysForFrequency,
} from '../engine/physicalTherapy';
import { isExternalWebBillingAllowed } from '../lib/nativePlatform';
import {
  requestNotificationPermission,
  scheduleWorkoutReminderNotification,
  useNotificationStatus,
} from '../lib/notifications';
import { useBackHandler } from '../lib/useBackHandler';
import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  ExercisePreference,
  MuscleFreshness,
  MuscleGroup,
  StravaRunSummary,
  UserSettings,
  Workout,
} from '../types/workout';

interface Props {
  previewWorkout: Workout;
  isMobilityDay: boolean;
  isPtDay?: boolean;
  exerciseMap: Record<string, ExerciseDef>;
  existingPlannedWorkouts?: PlannedWorkout[];
  settings: UserSettings;
  completedWorkouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  customExercises?: ExerciseDef[];
  muscleFreshness?: Record<MuscleGroup, MuscleFreshness>;
  stravaRuns?: StravaRunSummary[];
  isSignedIn: boolean;
  canUseCloudSync?: boolean;
  billingEnforced?: boolean;
  onOpenBilling?: () => void;
  onSchedule: (planned: PlannedWorkout) => void;
  onScheduleBatch?: (plannedList: PlannedWorkout[]) => void;
  onClose: () => void;
}

const WEEKDAY_BUTTONS: Array<{ day: number; label: string }> = [
  { day: 0, label: 'Sun' },
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
];

function addDaysYmd(baseYmd: string, delta: number): string {
  const d = new Date(`${baseYmd}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return toLocalDateString(d);
}

function formatQuickDateLabel(ymd: string, todayYmd: string, tomorrowYmd: string): string {
  if (ymd === todayYmd) return 'Today';
  if (ymd === tomorrowYmd) return 'Tomorrow';
  const d = new Date(`${ymd}T12:00:00`);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' });
}

function defaultDaysForStartDate(startYmd: string): number[] {
  const dow = new Date(`${startYmd}T12:00:00`).getDay();
  if (dow === 2 || dow === 4 || dow === 6) return [2, 4, 6];
  return [1, 3, 5];
}

export function ScheduleWorkoutModal({
  previewWorkout,
  isMobilityDay,
  isPtDay = false,
  exerciseMap,
  existingPlannedWorkouts = [],
  settings,
  completedWorkouts,
  preferences,
  customExercises = [],
  muscleFreshness,
  stravaRuns = [],
  isSignedIn,
  canUseCloudSync = true,
  billingEnforced = false,
  onOpenBilling,
  onSchedule,
  onScheduleBatch,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const todayYmd = useMemo(() => toLocalDateString(new Date()), []);
  const tomorrowYmd = useMemo(() => addDaysYmd(todayYmd, 1), [todayYmd]);
  const quickDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysYmd(todayYmd, i)),
    [todayYmd]
  );

  const splitDays = useMemo(
    () => SPLITS[settings.activeSplit]?.days ?? [],
    [settings.activeSplit]
  );
  const isNonSplitDay = isMobilityDay || isPtDay;
  const canCycleSplit = !isNonSplitDay && splitDays.length > 1;
  const ptCfg = settings.physicalTherapy;

  const [selectedDate, setSelectedDate] = useState<string>(tomorrowYmd);
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(false);
  const [reminderTime, setReminderTime] = useState<string>('07:00');
  const {
    supported: notifSupported,
    permission: notifPermission,
    platform: notifPlatform,
  } = useNotificationStatus();
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  // Recurring options (auto-pre-filled when scheduling a PT program)
  const [isRecurring, setIsRecurring] = useState<boolean>(isPtDay);
  const [recurrenceScope, setRecurrenceScope] = useState<RecurrenceScope>(
    canCycleSplit ? 'split_cycle' : 'single_workout'
  );
  const [recurrencePattern, setRecurrencePattern] =
    useState<RecurrencePattern>('days_of_week');
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>(() =>
    isPtDay && ptCfg
      ? ptCfg.preferredDaysOfWeek?.length
        ? ptCfg.preferredDaysOfWeek
        : suggestWeekdaysForFrequency(ptCfg.sessionsPerWeek)
      : defaultDaysForStartDate(tomorrowYmd)
  );
  const [weeksCount, setWeeksCount] = useState<number>(() =>
    isPtDay && ptCfg ? clampPtDurationWeeks(ptCfg.durationWeeks) : 8
  );
  const [autoDeloadEvery4Weeks, setAutoDeloadEvery4Weeks] = useState<boolean>(
    !isNonSplitDay
  );

  const scheduledDateSet = useMemo(() => {
    const s = new Set<string>();
    for (const pw of existingPlannedWorkouts) {
      if (pw.status === 'planned') s.add(pw.scheduledDate);
    }
    return s;
  }, [existingPlannedWorkouts]);

  const toggleWeekday = (dow: number) => {
    setSelectedWeekdays((prev) => {
      if (prev.includes(dow)) {
        return prev.length > 1 ? prev.filter((d) => d !== dow) : prev;
      }
      return [...prev, dow].sort((a, b) => a - b);
    });
  };

  const recurringPreviewItems = useMemo(() => {
    if (!isRecurring) return [];
    const tz =
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Indiana/Indianapolis';
    return buildRecurringPlannedWorkouts({
      previewWorkout,
      isMobilityDay,
      isPtDay,
      settings,
      completedWorkouts,
      preferences,
      customExercises,
      muscleFreshness,
      stravaRuns,
      options: {
        startDateYmd: selectedDate,
        weeksCount,
        pattern: recurrencePattern,
        daysOfWeek: selectedWeekdays,
        scope: canCycleSplit ? recurrenceScope : 'single_workout',
        autoDeloadEvery4Weeks: !isNonSplitDay && autoDeloadEvery4Weeks,
        reminderEnabled,
        reminderTime: reminderEnabled ? reminderTime : null,
        reminderTimezone: reminderEnabled ? tz : null,
        notes,
      },
    });
  }, [
    isRecurring,
    previewWorkout,
    isMobilityDay,
    isPtDay,
    settings,
    completedWorkouts,
    preferences,
    customExercises,
    muscleFreshness,
    stravaRuns,
    selectedDate,
    weeksCount,
    recurrencePattern,
    selectedWeekdays,
    canCycleSplit,
    isNonSplitDay,
    recurrenceScope,
    autoDeloadEvery4Weeks,
    reminderEnabled,
    reminderTime,
    notes,
  ]);

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone ||
        'America/Indiana/Indianapolis';

      if (reminderEnabled && notifSupported && notifPermission === 'default') {
        await requestNotificationPermission().catch(() => {});
      }

      if (isRecurring) {
        if (recurringPreviewItems.length === 0) return;
        if (onScheduleBatch) {
          onScheduleBatch(recurringPreviewItems);
        } else {
          for (const item of recurringPreviewItems) {
            onSchedule(item);
          }
        }
        onClose();
        return;
      }

      const nowIso = new Date().toISOString();
      const plannedSport: PlannedWorkout['sport'] = isPtDay
        ? 'physical_therapy'
        : isMobilityDay
        ? 'mobility'
        : 'strength';
      const existingMatch = existingPlannedWorkouts.find(
        (pw) =>
          pw.status === 'planned' &&
          pw.scheduledDate === selectedDate &&
          pw.sport === plannedSport &&
          (pw.strengthDayKey ?? '') === (previewWorkout.dayKey ?? '')
      );
      const planned: PlannedWorkout = {
        id: existingMatch?.id ?? crypto.randomUUID(),
        scheduledDate: selectedDate,
        sport: plannedSport,
        title: previewWorkout.title,
        notes: notes.trim(),
        status: 'planned',
        strengthDayKey: previewWorkout.dayKey,
        strengthSnapshot: {
          ...previewWorkout,
          notes: notes.trim() || previewWorkout.notes,
        },
        reminderEnabled,
        reminderTime: reminderEnabled ? reminderTime : null,
        reminderTimezone: reminderEnabled ? tz : null,
        reminderSentAt: null,
        ...(existingMatch
          ? {
              garminWorkoutId: existingMatch.garminWorkoutId ?? null,
              garminScheduleId: existingMatch.garminScheduleId ?? null,
              garminSyncedHash: existingMatch.garminSyncedHash ?? null,
              wahooPlanId: existingMatch.wahooPlanId ?? null,
              wahooWorkoutId: existingMatch.wahooWorkoutId ?? null,
              intervalsEventId: existingMatch.intervalsEventId ?? null,
            }
          : {}),
        updatedAt: nowIso,
      };

      if (reminderEnabled) {
        await scheduleWorkoutReminderNotification(planned).catch(() => false);
      }

      onSchedule(planned);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Calendar className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold leading-tight truncate">Schedule Workout</h2>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                {previewWorkout.title} · {previewWorkout.exercises.length}{' '}
                {isNonSplitDay ? 'drills' : 'lifts'} ·{' '}
                {formatGymProfileLabel(previewWorkout.gymProfile)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Workout snapshot preview */}
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              <Dumbbell className="h-3.5 w-3.5 text-[var(--accent)]" />
              {isRecurring && canCycleSplit && recurrenceScope === 'split_cycle'
                ? `${SPLITS[settings.activeSplit].shortName} split rotation snapshot`
                : 'Exact lineup snapshot will be saved'}
            </div>
            <div className="flex flex-wrap gap-1">
              {previewWorkout.exercises.slice(0, 5).map((ex) => {
                const name = exerciseMap[ex.exerciseId]?.name ?? ex.exerciseId;
                return (
                  <span
                    key={ex.id}
                    className="px-2 py-0.5 rounded-md bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] text-[var(--text-secondary)] truncate max-w-[165px]"
                  >
                    {name}
                  </span>
                );
              })}
              {previewWorkout.exercises.length > 5 && (
                <span className="px-2 py-0.5 rounded-md text-[10px] text-[var(--text-muted)]">
                  +{previewWorkout.exercises.length - 5} more
                </span>
              )}
            </div>
          </div>

          {/* Day selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {isRecurring ? 'Start Date' : 'Choose Day'}
              </label>
              {!isRecurring && scheduledDateSet.has(selectedDate) && (
                <span className="text-[10px] font-semibold text-[var(--amber)]">
                  Day already has a planned workout
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {quickDates.map((ymd) => {
                const active = ymd === selectedDate;
                return (
                  <button
                    key={ymd}
                    type="button"
                    onClick={() => setSelectedDate(ymd)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition border ${
                      active
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {formatQuickDateLabel(ymd, todayYmd, tomorrowYmd)}
                  </button>
                );
              })}
            </div>

            <input
              type="date"
              value={selectedDate}
              min={todayYmd}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              aria-label="Scheduled workout date"
              className="w-full h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-primary)]"
            />
          </div>

          {/* Make this recurring */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-3">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <Repeat
                  className={`h-4 w-4 mt-0.5 shrink-0 ${
                    isRecurring ? 'text-[var(--blue)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    Make this recurring
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
                    {isPtDay
                      ? 'Repeat across your prescribed PT schedule (days of week or every other day).'
                      : 'Repeat on chosen weekdays or every other day — with optional split rotation and every-4-week auto-deload.'}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                aria-label="Make this recurring"
                className="h-4 w-4 mt-0.5 accent-[var(--blue)] shrink-0"
              />
            </label>

            {isRecurring && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                {canCycleSplit && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)] block">
                      What to Schedule
                    </span>
                    <div className="grid grid-cols-1 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRecurrenceScope('split_cycle')}
                        className={`text-left px-3 py-2 rounded-xl border text-[11px] transition ${
                          recurrenceScope === 'split_cycle'
                            ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <div className="font-bold">
                          Cycle All {splitDays.length} Split Lifts
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          Rotates {splitDays.map((d) => d.label).join(' → ')}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecurrenceScope('single_workout')}
                        className={`text-left px-3 py-2 rounded-xl border text-[11px] transition ${
                          recurrenceScope === 'single_workout'
                            ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <div className="font-bold">
                          This Workout Only ({previewWorkout.title})
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)] block">
                    Cadence
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRecurrencePattern('days_of_week')}
                      className={`h-8 rounded-xl border text-[11px] font-bold transition ${
                        recurrencePattern === 'days_of_week'
                          ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Days of the Week
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecurrencePattern('every_other_day')}
                      className={`h-8 rounded-xl border text-[11px] font-bold transition ${
                        recurrencePattern === 'every_other_day'
                          ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Every Other Day
                    </button>
                  </div>

                  {recurrencePattern === 'days_of_week' && (
                    <div className="grid grid-cols-7 gap-1 pt-1">
                      {WEEKDAY_BUTTONS.map((w) => {
                        const active = selectedWeekdays.includes(w.day);
                        return (
                          <button
                            key={w.day}
                            type="button"
                            onClick={() => toggleWeekday(w.day)}
                            className={`h-8 rounded-lg border text-[10px] font-bold transition ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {w.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Duration
                  </span>
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    {Array.from(
                      new Set(
                        isPtDay && ptCfg
                          ? [clampPtDurationWeeks(ptCfg.durationWeeks), 4, 8, 12]
                          : [4, 8, 12]
                      )
                    )
                      .sort((a, b) => a - b)
                      .map((wk) => (
                        <button
                          key={wk}
                          type="button"
                          onClick={() => setWeeksCount(wk)}
                          className={`px-2.5 h-7 rounded-lg border text-[11px] font-bold ${
                            weeksCount === wk
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {wk} wks
                        </button>
                      ))}
                    {isPtDay && (
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={weeksCount}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v >= 1) {
                            setWeeksCount(clampPtDurationWeeks(v));
                          }
                        }}
                        aria-label="PT recurring duration weeks"
                        className="w-14 h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 text-center text-[11px] font-bold tabular-nums"
                      />
                    )}
                  </div>
                </div>

                {!isNonSplitDay && (
                  <label className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2.5 flex items-start justify-between gap-2.5 cursor-pointer">
                    <div className="flex items-start gap-2">
                      <RefreshCw
                        className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${
                          autoDeloadEvery4Weeks
                            ? 'text-[var(--emerald)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      />
                      <div>
                        <div className="text-[11px] font-bold text-[var(--text-primary)]">
                          Auto-deload every 4 weeks (Recovery Week)
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] leading-snug">
                          Weeks 4, 8 &amp; 12 cut weight by 15% and trim sets automatically.
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoDeloadEvery4Weeks}
                      onChange={(e) => setAutoDeloadEvery4Weeks(e.target.checked)}
                      aria-label="Auto-deload every 4 weeks"
                      className="h-4 w-4 mt-0.5 accent-[var(--emerald)] shrink-0"
                    />
                  </label>
                )}

                {recurringPreviewItems.length > 0 && (
                  <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-[var(--text-secondary)]">
                      <span>
                        Preview ({recurringPreviewItems.length} sessions across {weeksCount} weeks)
                      </span>
                      {autoDeloadEvery4Weeks && !isNonSplitDay && (
                        <span className="text-[var(--emerald)]">Deload wks: 4{weeksCount >= 8 ? ', 8' : ''}{weeksCount >= 12 ? ', 12' : ''}</span>
                      )}
                    </div>
                    <div className="space-y-0.5 text-[10px] text-[var(--text-muted)]">
                      {recurringPreviewItems.slice(0, 4).map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {item.title}
                          </span>
                          <span className="tabular-nums shrink-0">{item.scheduledDate}</span>
                        </div>
                      ))}
                      {recurringPreviewItems.length > 4 && (
                        <div className="text-[10px] text-[var(--text-muted)]">
                          +{recurringPreviewItems.length - 4} more through{' '}
                          {recurringPreviewItems[recurringPreviewItems.length - 1].scheduledDate}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Send Reminder Notification? */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <Bell
                  className={`h-4 w-4 mt-0.5 shrink-0 ${
                    reminderEnabled ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    Send Reminder Notification?
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
                    {!isExternalWebBillingAllowed()
                      ? 'Sends a local phone alert and in-app banner at the chosen time.'
                      : !isSignedIn
                      ? 'Sends a local phone/browser alert and in-app banner (sign in + Sync Pass required for cloud email reminders).'
                      : billingEnforced && !canUseCloudSync
                      ? 'Local phone/browser alerts included. Cloud email reminders require Cloud & Watch Sync Pass.'
                      : 'Sends a phone alert (native app), email reminder (Sync Pass), and in-app banner at the chosen time.'}
                  </div>
                  {isExternalWebBillingAllowed() &&
                    isSignedIn &&
                    billingEnforced &&
                    !canUseCloudSync &&
                    onOpenBilling && (
                    <button
                      type="button"
                      onClick={onOpenBilling}
                      className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--blue-soft)] text-[var(--blue)] text-[10px] font-bold hover:underline"
                    >
                      Upgrade to Sync Pass
                    </button>
                  )}
                </div>
              </div>
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
                className="h-4 w-4 mt-0.5 accent-[var(--accent)] shrink-0"
              />
            </label>

            {reminderEnabled && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Reminder Time
                  </label>
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={(e) => {
                      if (e.target.value) setReminderTime(e.target.value);
                    }}
                    aria-label="Reminder time"
                    className="h-8 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 text-xs font-semibold tabular-nums text-[var(--text-primary)]"
                  />
                </div>
                {notifPermission === 'denied' && (
                  <p className="text-[11px] text-[var(--amber)] leading-snug">
                    {notifPlatform === 'ios'
                      ? 'Phone alerts are blocked — enable Notifications in iOS Settings → Foundry → Notifications.'
                      : notifPlatform === 'android'
                      ? 'Phone alerts are blocked — enable Notifications in Android Settings → Apps → Foundry → Notifications.'
                      : 'Browser alerts are blocked in site settings — in-app reminder banners will still appear.'}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Optional note */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isPtDay
                  ? 'e.g. Right knee rehab · ice 10 min after'
                  : 'e.g. Hit top set before work, slow eccentric on RDL...'
              }
              className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] resize-none"
            />
          </div>
        </div>

        <div className="px-5 py-4 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              saving || !selectedDate || (isRecurring && recurringPreviewItems.length === 0)
            }
            onClick={() => void handleConfirm()}
            className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {isRecurring
              ? `Schedule ${recurringPreviewItems.length} Workouts`
              : 'Schedule Workout'}
          </button>
        </div>
      </div>
    </div>
  );
}
