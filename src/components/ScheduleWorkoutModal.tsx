import { useMemo, useState } from 'react';
import { Bell, Calendar, Check, Dumbbell, X } from 'lucide-react';
import { formatGymProfileLabel } from '../data/splits';
import { toLocalDateString } from '../engine/hybridPlan';
import {
  getNotificationPermission,
  isNotificationSupported,
  requestNotificationPermission,
  scheduleWorkoutReminderNotification,
} from '../lib/notifications';
import type { PlannedWorkout } from '../types/running';
import type { ExerciseDef, Workout } from '../types/workout';

interface Props {
  previewWorkout: Workout;
  isMobilityDay: boolean;
  exerciseMap: Record<string, ExerciseDef>;
  existingPlannedWorkouts?: PlannedWorkout[];
  isSignedIn: boolean;
  onSchedule: (planned: PlannedWorkout) => void;
  onClose: () => void;
}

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

export function ScheduleWorkoutModal({
  previewWorkout,
  isMobilityDay,
  exerciseMap,
  existingPlannedWorkouts = [],
  isSignedIn,
  onSchedule,
  onClose,
}: Props) {
  const todayYmd = useMemo(() => toLocalDateString(new Date()), []);
  const tomorrowYmd = useMemo(() => addDaysYmd(todayYmd, 1), [todayYmd]);
  const quickDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysYmd(todayYmd, i)),
    [todayYmd]
  );

  const [selectedDate, setSelectedDate] = useState<string>(tomorrowYmd);
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(false);
  const [reminderTime, setReminderTime] = useState<string>('07:00');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const scheduledDateSet = useMemo(() => {
    const s = new Set<string>();
    for (const pw of existingPlannedWorkouts) {
      if (pw.status === 'planned') s.add(pw.scheduledDate);
    }
    return s;
  }, [existingPlannedWorkouts]);

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone ||
        'America/Indiana/Indianapolis';
      const nowIso = new Date().toISOString();
      const planned: PlannedWorkout = {
        id: crypto.randomUUID(),
        scheduledDate: selectedDate,
        sport: isMobilityDay ? 'mobility' : 'strength',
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
        updatedAt: nowIso,
      };

      if (reminderEnabled) {
        if (isNotificationSupported() && getNotificationPermission() === 'default') {
          await requestNotificationPermission().catch(() => {});
        }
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
                {isMobilityDay ? 'drills' : 'lifts'} ·{' '}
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
              Exact lineup snapshot will be saved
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
                Choose Day
              </label>
              {scheduledDateSet.has(selectedDate) && (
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
                    {isSignedIn
                      ? 'Sends a phone alert (native app), email reminder, and in-app banner at the chosen time.'
                      : 'Sends a local phone/browser alert and in-app banner (sign in to also receive email reminders).'}
                  </div>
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
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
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
              placeholder="e.g. Hit top set before work, slow eccentric on RDL..."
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
            disabled={saving || !selectedDate}
            onClick={() => void handleConfirm()}
            className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            Schedule Workout
          </button>
        </div>
      </div>
    </div>
  );
}
