import { useState } from 'react';
import { Dumbbell, X } from 'lucide-react';
import type { PlannedWorkoutSport } from '../types/running';

interface Props {
  targetLabel: string;
  defaultDate: string;
  onSave: (payload: {
    sport: PlannedWorkoutSport;
    strengthDayKey: string;
    title: string;
    scheduledDate: string;
    coachComment: string;
  }) => void;
  onClose: () => void;
}

const STRENGTH_FOCUSES: Array<{
  dayKey: string;
  sport: PlannedWorkoutSport;
  label: string;
  defaultTitle: string;
}> = [
  { dayKey: 'legs', sport: 'strength', label: 'Legs & Posterior Chain', defaultTitle: 'Strength: Legs' },
  { dayKey: 'push', sport: 'strength', label: 'Upper Push', defaultTitle: 'Strength: Push' },
  { dayKey: 'pull', sport: 'strength', label: 'Upper Pull', defaultTitle: 'Strength: Pull' },
  {
    dayKey: 'runner_lower',
    sport: 'strength',
    label: 'Lower Stability & Power',
    defaultTitle: 'Lower Stability & Power',
  },
  {
    dayKey: 'runner_upper',
    sport: 'strength',
    label: 'Upper Posture & Trunk',
    defaultTitle: 'Upper Posture & Trunk',
  },
  {
    dayKey: 'full_a',
    sport: 'strength',
    label: 'Full Body Balanced',
    defaultTitle: 'Full Body Strength',
  },
  {
    dayKey: 'mobility',
    sport: 'mobility',
    label: 'Stretching & Mobility',
    defaultTitle: 'Stretching & Mobility',
  },
];

export function PrescribeStrengthModal({
  targetLabel,
  defaultDate,
  onSave,
  onClose,
}: Props) {
  const [selectedFocusKey, setSelectedFocusKey] = useState(STRENGTH_FOCUSES[3].dayKey);
  const [title, setTitle] = useState(STRENGTH_FOCUSES[3].defaultTitle);
  const [scheduledDate, setScheduledDate] = useState(defaultDate);
  const [coachComment, setCoachComment] = useState('');

  const activeFocus =
    STRENGTH_FOCUSES.find((f) => f.dayKey === selectedFocusKey) ?? STRENGTH_FOCUSES[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      sport: activeFocus.sport,
      strengthDayKey: activeFocus.dayKey,
      title: title.trim() || activeFocus.defaultTitle,
      scheduledDate,
      coachComment: coachComment.trim(),
    });
  };

  return (
    <div
      data-no-ptr="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Dumbbell className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h3 className="text-base font-bold">Prescribe Strength / Mobility</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                For {targetLabel} · Auto-adapts to athlete’s gym & weights
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close prescribe strength modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 space-y-3.5 text-xs safe-bottom">
          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">Session Focus</span>
            <select
              value={selectedFocusKey}
              onChange={(e) => {
                const key = e.target.value;
                setSelectedFocusKey(key);
                const found = STRENGTH_FOCUSES.find((f) => f.dayKey === key);
                if (found) setTitle(found.defaultTitle);
              }}
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
            >
              {STRENGTH_FOCUSES.map((f) => (
                <option key={f.dayKey} value={f.dayKey}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">Display Title</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">Scheduled Date</span>
            <input
              type="date"
              required
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">
              Coach Notes / Intent
            </span>
            <textarea
              rows={2}
              value={coachComment}
              onChange={(e) => setCoachComment(e.target.value)}
              placeholder="e.g. Keep 2 reps in reserve ahead of Friday's tempo..."
              className="w-full p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] resize-none"
            />
          </label>

          <p className="text-[11px] text-[var(--text-muted)] rounded-xl bg-[var(--bg-surface)] p-2.5">
            Each athlete’s Foundry app automatically swaps movements to fit their saved equipment
            (commercial, school, or home gym) and applies their personal progressive-overload
            targets.
          </p>

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm"
          >
            Prescribe Session
          </button>
        </form>
      </div>
    </div>
  );
}
