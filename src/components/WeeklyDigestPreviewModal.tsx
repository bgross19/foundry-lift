import { useMemo, useState } from 'react';
import { Mail, Send, X } from 'lucide-react';
import {
  computeWeeklyDigestData,
  formatDigestScheduleLabel,
  renderWeeklyDigestHtml,
} from '../engine/weeklyDigest';
import { sendTestWeeklyDigestEmail } from '../lib/digestClient';
import { useBackHandler } from '../lib/useBackHandler';
import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  StravaRunSummary,
  UserSettings,
  WeeklyDigestPreferences,
  Workout,
} from '../types/workout';

interface Props {
  prefs: WeeklyDigestPreferences;
  settings: UserSettings;
  workouts: Workout[];
  plannedWorkouts: PlannedWorkout[];
  stravaRuns: StravaRunSummary[];
  customExercises: ExerciseDef[];
  userEmail: string | null;
  onClose: () => void;
}

export function WeeklyDigestPreviewModal({
  prefs,
  settings,
  workouts,
  plannedWorkouts,
  stravaRuns,
  customExercises,
  userEmail,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const digestData = useMemo(
    () =>
      computeWeeklyDigestData({
        workouts,
        plannedWorkouts,
        stravaRuns,
        settings,
        customExercises,
      }),
    [workouts, plannedWorkouts, stravaRuns, settings, customExercises]
  );

  const html = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://app.foundrylift.com';
    return renderWeeklyDigestHtml(digestData, {
      appUrl: origin,
      unsubscribeUrl: `${origin}/?settings=digest-unsubscribe`,
      includeLifts: prefs.includeLifts,
      includeRuns: prefs.includeRuns,
      includeUpcoming: prefs.includeUpcoming,
    });
  }, [digestData, prefs.includeLifts, prefs.includeRuns, prefs.includeUpcoming]);

  const handleSendTest = async () => {
    setSending(true);
    setStatusMsg(null);
    const res = await sendTestWeeklyDigestEmail(prefs);
    setStatusMsg({ ok: res.ok, text: res.message });
    setSending(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Mail className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold leading-tight truncate">
                Weekly Progress Email Preview
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                Subject: {digestData.subject}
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

        <div className="p-4 space-y-3 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-[11px]">
            <div className="text-[var(--text-secondary)]">
              Schedule: <strong className="text-[var(--text-primary)]">{formatDigestScheduleLabel(prefs)}</strong>
              {userEmail ? ` · To: ${userEmail}` : ' · Sign in to send live emails'}
            </div>
            <button
              type="button"
              disabled={sending || !userEmail}
              onClick={() => void handleSendTest()}
              className="px-3 py-1 rounded-lg bg-[var(--accent)] text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="h-3 w-3" />
              {sending ? 'Sending...' : 'Send Test Email'}
            </button>
          </div>

          {statusMsg && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-medium border ${
                statusMsg.ok
                  ? 'bg-[var(--emerald-soft)] border-[var(--emerald)]/40 text-[var(--emerald)]'
                  : 'bg-[var(--amber-soft)] border-[var(--amber)]/40 text-[var(--amber)]'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          <iframe
            srcDoc={html}
            sandbox=""
            title="Weekly Progress Email Preview"
            className="w-full h-[500px] rounded-xl border border-[var(--border-subtle)] bg-[#f8fafc]"
          />
        </div>
      </div>
    </div>
  );
}
