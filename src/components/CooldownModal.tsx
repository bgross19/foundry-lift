import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Award, CheckCircle2, Clock, Flame, Wind, X } from 'lucide-react';
import {
  getSessionRpeMeta,
  sanitizePainScore,
  sanitizeSessionRpe,
  SESSION_RPE_VALUES,
} from '../lib/effortRating';
import type { WorkoutMuscleImpact } from '../engine/freshness';
import { formatDuration, formatVolume } from '../lib/format';
import { playSoftBreathCue } from '../lib/audio';
import { useBackHandler } from '../lib/useBackHandler';
import type { Units } from '../types/workout';
import { MuscleImpactCard } from './MuscleImpactCard';

interface Props {
  title: string;
  durationSec: number;
  totalVolume: number;
  completedSets: number;
  prCount: number;
  prHighlights?: Array<{ exerciseName: string; summary: string }>;
  muscleImpacts?: WorkoutMuscleImpact[];
  units: Units;
  initialNotes: string;
  initialSessionRpe?: number | null;
  initialPainScore?: number | null;
  isMobilitySession?: boolean;
  isPtSession?: boolean;
  soundEnabled: boolean;
  onConfirmSave: (
    notes: string,
    cooldownCompleted: boolean,
    sessionRpe: number | null,
    painScore: number | null
  ) => void;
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
  prHighlights = [],
  muscleImpacts = [],
  units,
  initialNotes,
  initialSessionRpe = null,
  initialPainScore = null,
  isMobilitySession = false,
  isPtSession = false,
  soundEnabled,
  onConfirmSave,
  onDiscardWorkout,
  onCancel,
}: Props) {
  useBackHandler(onCancel);
  const [notes, setNotes] = useState(initialNotes);
  const [sessionRpe, setSessionRpe] = useState<number | null>(() =>
    sanitizeSessionRpe(initialSessionRpe)
  );
  const [painScore, setPainScore] = useState<number | null>(() =>
    sanitizePainScore(initialPainScore)
  );
  const [step, setStep] = useState<'summary' | 'cooldown'>('summary');
  const [cooldownEndsAtMs, setCooldownEndsAtMs] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(COOLDOWN_TOTAL_SEC);
  const [cooldownDone, setCooldownDone] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const lastCueCycleRef = useRef(-1);
  const doneChimedRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const startCooldown = () => {
    const now = Date.now();
    lastCueCycleRef.current = 0;
    doneChimedRef.current = false;
    setCooldownDone(false);
    setRemaining(COOLDOWN_TOTAL_SEC);
    setCooldownEndsAtMs(now + COOLDOWN_TOTAL_SEC * 1000);
    setStep('cooldown');
  };

  useEffect(() => {
    if (step !== 'cooldown' || cooldownEndsAtMs === null) return;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((cooldownEndsAtMs - Date.now()) / 1000));
      setRemaining(rem);
      if (rem <= 0) {
        setCooldownDone(true);
        if (!doneChimedRef.current) {
          doneChimedRef.current = true;
          playSoftBreathCue(soundEnabled);
        }
        return;
      }
      const elapsedSec = COOLDOWN_TOTAL_SEC - rem;
      const cycle = Math.floor(elapsedSec / 9);
      if (elapsedSec > 0 && elapsedSec % 9 === 0 && cycle !== lastCueCycleRef.current) {
        lastCueCycleRef.current = cycle;
        playSoftBreathCue(soundEnabled);
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [step, cooldownEndsAtMs, soundEnabled]);

  const elapsed = COOLDOWN_TOTAL_SEC - remaining;
  const breath = getBreathCue(elapsed);
  const durationMin = Math.round(durationSec / 60);
  const inOptimalWindow = durationMin >= 35 && durationMin <= 65;
  const sessionRpeMeta = getSessionRpeMeta(sessionRpe);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workout summary"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl">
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
                  {inOptimalWindow ? 'On 50–60m pace' : 'Duration'}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-center">
                <Flame className="h-4 w-4 text-[var(--emerald)] mx-auto mb-1" />
                <div className="text-base font-bold tabular-nums">
                  {totalVolume > 0 ? formatVolume(totalVolume, units) : `${completedSets} sets`}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {totalVolume > 0 ? `${completedSets} working sets` : 'Bodyweight / hold'}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-center">
                <Award className="h-4 w-4 text-[var(--amber)] mx-auto mb-1" />
                <div className="text-base font-bold tabular-nums">{prCount}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">New PRs</div>
              </div>
            </div>

            {prHighlights.length > 0 && (
              <div className="mb-4 rounded-xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] p-3 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--amber)] flex items-center gap-1.5">
                  <Award className="h-3.5 w-3.5" />
                  Personal Records Hit Today
                </div>
                <div className="space-y-1">
                  {prHighlights.map((item, idx) => (
                    <div
                      key={`${item.exerciseName}-${idx}`}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-semibold text-[var(--text-primary)] truncate">
                        {item.exerciseName}
                      </span>
                      <span className="font-bold tabular-nums text-[var(--amber)] shrink-0">
                        {item.summary}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {muscleImpacts.length > 0 && (
              <div className="mb-4">
                <MuscleImpactCard impacts={muscleImpacts} />
              </div>
            )}

            <div className="mb-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {isMobilitySession
                    ? 'Overall Session Feel / RPE (1–10)'
                    : 'Overall Session RPE (1–10)'}
                </span>
                {sessionRpeMeta ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${sessionRpeMeta.badgeClass}`}
                  >
                    RPE {sessionRpeMeta.value} · {sessionRpeMeta.label}
                  </span>
                ) : (
                  <span className="text-[11px] text-[var(--text-muted)]">Optional</span>
                )}
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {SESSION_RPE_VALUES.map((n) => {
                  const active = sessionRpe === n;
                  const meta = getSessionRpeMeta(n)!;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSessionRpe((prev) => (prev === n ? null : n))}
                      className={`h-10 rounded-xl text-sm font-bold tabular-nums transition active:scale-95 ${
                        active
                          ? meta.activeClass
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] px-0.5 mt-1.5">
                <span>1–2 Very Light</span>
                <span>5–6 Moderate</span>
                <span>9–10 Max</span>
              </div>
            </div>

            {isPtSession && (
              <div className="mb-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Pain / Discomfort Check-In (0–10)
                  </span>
                  {painScore != null ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                        painScore >= 6
                          ? 'bg-red-500/20 text-red-400'
                          : painScore >= 4
                          ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                          : painScore >= 1
                          ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                          : 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                      }`}
                    >
                      Pain {painScore}/10
                    </span>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">Optional</span>
                  )}
                </div>
                <div className="grid grid-cols-6 sm:grid-cols-11 gap-1">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                    const active = painScore === n;
                    const activeCls =
                      n >= 7
                        ? 'bg-red-500 text-white'
                        : n >= 4
                        ? 'bg-[var(--amber)] text-slate-950'
                        : n >= 1
                        ? 'bg-[var(--blue)] text-white'
                        : 'bg-[var(--emerald)] text-white';
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPainScore((prev) => (prev === n ? null : n))}
                        className={`h-9 rounded-lg text-xs font-bold tabular-nums transition active:scale-95 ${
                          active
                            ? activeCls
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] px-0.5 mt-1">
                  <span>0 Pain-Free</span>
                  <span>4–6 Moderate</span>
                  <span>7–10 Notify PT</span>
                </div>
              </div>
            )}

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
                onClick={startCooldown}
                className="w-full h-12 rounded-xl border border-[var(--blue)]/40 bg-[var(--blue-soft)] text-[var(--blue)] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition"
              >
                <Wind className="h-4 w-4" />
                3-Min Physiological Sigh Cooldown (Optional)
              </button>
              <button
                onClick={() => onConfirmSave(notes, false, sessionRpe, painScore)}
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
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                onClick={() => {
                  setCooldownEndsAtMs(null);
                  setStep('summary');
                }}
                className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="h-8 w-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
                aria-label="Back to workout"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--blue)] bg-[var(--blue-soft)] px-3 py-1 rounded-full mb-3">
              <Wind className="h-3.5 w-3.5" />
              Post-Lift Shift to Recovery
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
              onClick={() =>
                onConfirmSave(
                  notes,
                  cooldownDone || remaining < COOLDOWN_TOTAL_SEC - 30,
                  sessionRpe,
                  painScore
                )
              }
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
