import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  HeartPulse,
  Printer,
  ShieldAlert,
  X,
} from 'lucide-react';
import { buildExerciseMap } from '../data/exercises';
import { PT_REGION_PRESETS } from '../engine/physicalTherapy';
import { getExercisePoseMedia } from '../lib/exerciseMedia';
import { isTimedExercise } from '../lib/liftDetail';
import {
  claimPtPlanByToken,
  fetchPublicPtPlanPreview,
} from '../lib/ptWorkspaceClient';
import { useBackHandler } from '../lib/useBackHandler';
import type { PtPrescriptionPreview } from '../types/ptWorkspace';
import type { ExerciseDef } from '../types/workout';

interface Props {
  token: string;
  userId: string | null;
  userEmail: string | null;
  customExercises?: ExerciseDef[];
  onRequireSignIn: () => void;
  onClaimSuccess: (claimed: Awaited<ReturnType<typeof claimPtPlanByToken>>) => Promise<void>;
  onClose: () => void;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function PtPlanPreviewModal({
  token,
  userId,
  userEmail,
  customExercises = [],
  onRequireSignIn,
  onClaimSuccess,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PtPrescriptionPreview | null>(null);

  const exerciseMap = useMemo(() => buildExerciseMap(customExercises), [customExercises]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchPublicPtPlanPreview(token)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load this PT prescription.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleImport = async () => {
    if (!userId) {
      onRequireSignIn();
      return;
    }
    setClaiming(true);
    setError(null);
    try {
      const result = await claimPtPlanByToken(token, userEmail?.split('@')[0] ?? '');
      await onClaimSuccess(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import this PT plan.');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div
      data-no-ptr="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold uppercase tracking-wider">
              <HeartPulse className="h-3 w-3" />
              Prescribed PT Plan
            </span>
            <h2 className="text-lg font-extrabold mt-1 truncate">
              {preview?.programName ?? 'Physical Therapy Program'}
            </h2>
            {preview?.clinician && (
              <p className="text-xs text-[var(--text-secondary)]">
                From{' '}
                <strong>
                  {preview.clinician.displayName}
                  {preview.clinician.credentials ? `, ${preview.clinician.credentials}` : ''}
                </strong>
                {preview.clinician.clinicName ? ` · ${preview.clinician.clinicName}` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
            aria-label="Close PT plan preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs safe-bottom">
          {loading ? (
            <div className="py-12 text-center text-[var(--text-secondary)]">
              Loading your Physical Therapy prescription…
            </div>
          ) : error && !preview ? (
            <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-5 text-center space-y-2">
              <AlertTriangle className="h-6 w-6 text-red-400 mx-auto" />
              <div className="font-bold text-sm">Link Unavailable</div>
              <p className="text-[var(--text-secondary)]">{error}</p>
            </div>
          ) : (
            preview && (
              <>
                <div className="rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <Calendar className="h-4 w-4 text-[var(--emerald)] shrink-0" />
                    <span>
                      {preview.sessionsPerWeek}×/week for {preview.durationWeeks} weeks (
                      {preview.weekdays
                        .map((d) => DAY_NAMES[d] ?? '')
                        .filter(Boolean)
                        .join(' · ')}
                      )
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {PT_REGION_PRESETS[preview.focusRegion]?.shortLabel ?? preview.focusRegion}
                  </span>
                </div>

                {preview.precautions && (
                  <div className="rounded-xl border border-[var(--amber)]/40 bg-[var(--amber-soft)] p-3 flex items-start gap-2">
                    <ShieldAlert className="h-4 w-4 text-[var(--amber)] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-[var(--amber)] text-[11px] uppercase">
                        Clinician Precautions
                      </div>
                      <p className="mt-0.5 text-[var(--text-primary)]">{preview.precautions}</p>
                    </div>
                  </div>
                )}

                {preview.clinicianNotes && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 p-3">
                    <div className="font-bold text-[11px] uppercase text-[var(--text-secondary)] mb-1">
                      Clinician Notes
                    </div>
                    <p className="text-[var(--text-primary)] whitespace-pre-line">
                      {preview.clinicianNotes}
                    </p>
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="font-bold text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Prescribed Exercises ({preview.exercises.length})
                  </div>
                  {preview.exercises.map((item, idx) => {
                    const def = exerciseMap[item.exerciseId];
                    const pose = getExercisePoseMedia(item.exerciseId, true);
                    const isHold = item.isHold ?? (def ? isTimedExercise(def) : false);
                    const title = item.exerciseName ?? def?.name ?? item.exerciseId;
                    return (
                      <div
                        key={`${item.exerciseId}-${idx}`}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 p-3 flex items-start gap-3"
                      >
                        {pose && (
                          <img
                            src={pose.src}
                            alt={pose.alt}
                            className="h-16 w-20 rounded-xl object-cover bg-white border border-[var(--border-subtle)] shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-bold text-sm leading-snug">
                              {idx + 1}. {title}
                            </h4>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] font-bold tabular-nums text-[11px] shrink-0">
                              {item.sets} × {item.reps}
                              {isHold ? 's hold' : ' reps'}
                            </span>
                          </div>
                          {(item.note || def?.formCue) && (
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              {item.note || def?.formCue}
                            </p>
                          )}
                          {item.restSec && (
                            <div className="text-[10px] text-[var(--text-muted)]">
                              Rest {item.restSec}s between sets
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {error && <p className="text-xs font-semibold text-red-400">{error}</p>}

                <p className="text-[11px] text-[var(--text-muted)] leading-relaxed pt-1">
                  Follow your clinician’s guidance and stop any movement that causes sharp or
                  worsening pain. Invited PT patients can track their prescribed plan free in
                  Foundry.
                </p>
              </>
            )
          )}
        </div>

        {preview && (
          <div className="p-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row gap-2 shrink-0 safe-bottom">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-11 px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Printer className="h-4 w-4" />
              Print Plan
            </button>
            <button
              type="button"
              disabled={claiming}
              onClick={() => void handleImport()}
              className="flex-1 h-11 px-4 rounded-xl bg-[var(--emerald)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {claiming
                ? 'Importing PT Plan…'
                : userId
                ? 'Import & Track My PT Plan in Foundry'
                : 'Sign In / Create Free Account to Track Plan'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
