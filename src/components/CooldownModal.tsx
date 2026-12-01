import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Clock, Flame, Wind, X } from 'lucide-react';
import { formatDuration, formatVolume } from '../lib/format';
import { playSoftBreathCue } from '../lib/audio';
import type { Units } from '../types/workout';

interface Props {
  title: string;
  durationSec: number;
  totalVolume: number;
  completedSets: number;
  prCount: number;
  units: Units;
  initialNotes: string;
  soundEnabled: boolean;
  onConfirmSave: (notes: string, cooldownCompleted: boolean) => void;
  onDiscardWorkout?: () => void;
  onCancel: () => void;
}

const COOLDOWN_TOTAL_SEC = 180; // 3-minute physiological sigh protocol

/**
 * Computes current breathing phase inside a 9-second physiological sigh cycle:
 * 0-2s: Inhale 1 (nose) | 2-3s: Top-up Inhale 2 | 3-9s: Long slow exhale (mouth)
 */
function getBreathCue(elapsedSec: number): { label: string; sub: string; scale: number } {
  const mod = elapsedSec % 9;
  if (mod < 2) {
    return { label: 'Inhale Deeply', sub: 'Nasal breath — fill lungs 80%', scale: 1.16 };
  }
  if (mod < 3) {
    return { label: 'Top-Up Sip', sub: 'Quick second nasal inhale to pop alveoli', scale: 1.32 };
  }
  return { label: 'Long Slow Exhale', sub: 'Soft mouth exhale — drop heart rate', scale: 0.9 };
}

export function CooldownModal({
  title,
  durationSec,
  totalVolume,
  completedSets,
  prCount,
  units,
  initialNotes,
  soundEnabled,
  onConfirmSave,
  onDiscardWorkout,
  onCancel,
}: Props) {
  const [notes, setNotes] = useState(initialNotes);
  const [step, setStep] = useState<'summary' | 'cooldown'>('summary');
  const [remaining, setRemaining] = useState(COOLDOWN_TOTAL_SEC);
  const [cooldownDone, setCooldownDone] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (step !== 'cooldown') return;
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setCooldownDone(true);
          playSoftBreathCue(soundEnabled);
          window.clearInterval(id);
          return 0;
        }
        const elapsed = COOLDOWN_TOTAL_SEC - (prev - 1);
        if (elapsed % 9 === 0) {
          playSoftBreathCue(soundEnabled);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [step, soundEnabled]);

  const elapsed = COOLDOWN_TOTAL_SEC - remaining;
  const breath = getBreathCue(elapsed);
  const durationMin = Math.round(durationSec / 60);
  const inHubermanWindow = durationMin >= 35 && durationMin <= 65;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl">
        {step === 'summary' ? (
          <>
            <div className="flex items-start justify-between mb-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--emerald)] bg-[var(--emerald-soft)] px-2.5 py-1 rounded-full mb-2">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Session Complete
                </div>
                <h2 className="text-xl font-bold">{title}</h2>
              </div>
              <button
                onClick={onCancel}
                className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
                aria-label="Back to workout"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mb-4">
              <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-center">
                <Clock className="h-4 w-4 text-[var(--accent)] mx-auto mb-1" />
                <div className="text-base font-bold tabular-nums">{formatDuration(durationSec)}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {inHubermanWindow ? 'On 50–60m pace' : 'Duration'}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-center">
                <Flame className="h-4 w-4 text-[var(--emerald)] mx-auto mb-1" />
                <div className="text-base font-bold tabular-nums">
                  {formatVolume(totalVolume, units)}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {completedSets} working sets
                </div>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-center">
                <Award className="h-4 w-4 text-[var(--amber)] mx-auto mb-1" />
                <div className="text-base font-bold tabular-nums">{prCount}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">New PRs</div>
              </div>
            </div>

            <label className="block mb-4">
              <span className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">
                Session Notes (optional)
              </span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Energy, pump, barbell pin height, or anything for next week..."
                className="w-full rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3 text-sm focus:outline-none focus:border-[var(--accent)] resize-none"
              />
            </label>

            <div className="space-y-2.5">
              <button
                onClick={() => setStep('cooldown')}
                className="w-full h-12 rounded-xl border border-[var(--blue)]/40 bg-[var(--blue-soft)] text-[var(--blue)] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition"
              >
                <Wind className="h-4 w-4" />
                3-Min Physiological Sigh Cooldown (Optional)
              </button>
              <button
                onClick={() => onConfirmSave(notes, false)}
                className="w-full h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold text-sm active:scale-[0.99] transition"
              >
                Save Workout
              </button>
              {onDiscardWorkout &&
                (!confirmDiscard ? (
                  <button
                    onClick={() => setConfirmDiscard(true)}
                    className="w-full py-2 text-xs font-medium text-red-400 hover:text-red-300"
                  >
                    Cancel & Discard Workout (Don&apos;t Save)
                  </button>
                ) : (
                  <div className="rounded-xl bg-red-500/15 border border-red-500/40 p-2.5 flex items-center justify-between text-xs">
                    <span className="text-red-300 font-medium">Discard without saving?</span>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => setConfirmDiscard(false)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)]"
                      >
                        Keep
                      </button>
                      <button
                        onClick={onDiscardWorkout}
                        className="px-2.5 py-1 rounded-lg bg-red-500 text-white font-semibold"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </>
        ) : (
          <div className="text-center py-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--blue)] bg-[var(--blue-soft)] px-3 py-1 rounded-full mb-3">
              <Wind className="h-3.5 w-3.5" />
              Huberman Post-Lift Shift to Recovery
            </div>
            <h3 className="text-lg font-bold mb-1">Physiological Sighs</h3>
            <p className="text-xs text-[var(--text-secondary)] mb-6">
              Double nasal inhale followed by a long slow mouth exhale
            </p>

            <div className="relative h-44 flex items-center justify-center mb-5">
              <div
                className="h-28 w-28 rounded-full bg-[var(--blue)]/20 border-2 border-[var(--blue)] flex flex-col items-center justify-center transition-transform duration-1000 ease-in-out"
                style={{ transform: `scale(${cooldownDone ? 1 : breath.scale})` }}
              >
                <div className="text-2xl font-bold tabular-nums">{formatDuration(remaining)}</div>
              </div>
            </div>

            <div className="min-h-[48px] mb-6">
              <div className="text-base font-semibold text-[var(--text-primary)]">
                {cooldownDone ? 'Nervous System Downshifted' : breath.label}
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                {cooldownDone ? 'Ready to save your workout.' : breath.sub}
              </div>
            </div>

            <button
              onClick={() => onConfirmSave(notes, cooldownDone || remaining < COOLDOWN_TOTAL_SEC - 30)}
              className="w-full h-12 rounded-xl bg-[var(--emerald)] text-white font-semibold text-sm active:scale-[0.99] transition"
            >
              {cooldownDone ? 'Finish & Save Workout' : 'Done Breathing · Save Workout'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
