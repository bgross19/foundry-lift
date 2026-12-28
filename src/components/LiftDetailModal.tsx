import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Dumbbell,
  History,
  Pin,
  Sparkles,
  StickyNote,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from '../data/splits';
import { formatWeightDisplay } from '../engine/progression';
import { getEffortRatingMeta } from '../lib/effortRating';
import { formatRest, formatVolume } from '../lib/format';
import { buildLiftHistorySnapshot, buildLiftHowToGuide } from '../lib/liftDetail';
import { getExerciseMotionMedia, getExercisePoseMedia } from '../lib/exerciseMedia';
import { useBackHandler } from '../lib/useBackHandler';
import { ExerciseMotionPreview } from './ExerciseMotionPreview';
import type {
  ExerciseDef,
  ExercisePreference,
  UserSettings,
  Workout,
  WorkoutExercise,
} from '../types/workout';

interface Props {
  exercise: ExerciseDef;
  workoutExercise: WorkoutExercise;
  settings: UserSettings;
  completedWorkouts: Workout[];
  preference?: ExercisePreference;
  onUpdatePreference: (exerciseId: string, patch: Partial<ExercisePreference>) => void;
  onSwap?: () => void;
  onRemove?: () => void;
  onClose: () => void;
}

export function LiftDetailModal({
  exercise,
  workoutExercise,
  settings,
  completedWorkouts,
  preference,
  onUpdatePreference,
  onSwap,
  onRemove,
  onClose,
}: Props) {
  const [noteDraft, setNoteDraft] = useState(preference?.personalNote ?? '');
  const lastSyncedNoteRef = useRef(preference?.personalNote ?? '');

  useEffect(() => {
    const incoming = preference?.personalNote ?? '';
    setNoteDraft(incoming);
    lastSyncedNoteRef.current = incoming;
  }, [exercise.id, preference?.personalNote]);

  const flushNote = useRef((value: string) => {
    void value;
  });
  flushNote.current = (value: string) => {
    if (value !== lastSyncedNoteRef.current) {
      lastSyncedNoteRef.current = value;
      onUpdatePreference(exercise.id, { personalNote: value });
    }
  };

  useEffect(() => {
    if (noteDraft === lastSyncedNoteRef.current) return;
    const t = window.setTimeout(() => {
      flushNote.current(noteDraft);
    }, 400);
    return () => window.clearTimeout(t);
  }, [noteDraft]);

  const handleRequestClose = () => {
    flushNote.current(noteDraft);
    onClose();
  };
  useBackHandler(handleRequestClose);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const guide = useMemo(() => buildLiftHowToGuide(exercise), [exercise]);
  const snapshot = useMemo(
    () => buildLiftHistorySnapshot(exercise, completedWorkouts, settings.units),
    [exercise, completedWorkouts, settings.units]
  );

  const isPinned = Boolean(preference?.pinned);
  const workingSets = workoutExercise.sets.filter((s) => !s.isWarmup);
  const firstWorking = workingSets[0];
  const isMobility = exercise.movementPattern === 'mobility';
  const isPt = exercise.movementPattern === 'physical_therapy';
  const last = snapshot.lastSession;

  const deltaLabel = useMemo(() => {
    if (snapshot.weightDeltaFromPrev !== null && snapshot.weightDeltaFromPrev !== 0) {
      const sign = snapshot.weightDeltaFromPrev > 0 ? '+' : '';
      return `${sign}${snapshot.weightDeltaFromPrev} ${settings.units}`;
    }
    if (snapshot.repDeltaFromPrev !== null && snapshot.repDeltaFromPrev !== 0) {
      const sign = snapshot.repDeltaFromPrev > 0 ? '+' : '';
      return `${sign}${snapshot.repDeltaFromPrev} ${guide.isTimed ? 's' : 'reps'}`;
    }
    return null;
  }, [
    snapshot.weightDeltaFromPrev,
    snapshot.repDeltaFromPrev,
    settings.units,
    guide.isTimed,
  ]);

  const deltaPositive =
    (snapshot.weightDeltaFromPrev ?? 0) > 0 || (snapshot.repDeltaFromPrev ?? 0) > 0;

  const lastOutputDisplay = useMemo(() => {
    if (!last) return '';
    if (guide.isTimed) {
      return `${last.totalReps}s total`;
    }
    const anyWeighted = last.workingSets.some((s) => s.weight > 0);
    if (anyWeighted && last.totalVolume > 0) {
      return formatVolume(last.totalVolume, settings.units);
    }
    return `${last.totalReps} reps`;
  }, [last, guide.isTimed, settings.units]);

  const equipmentLabel = exercise.requiredEquipment
    .map((eq) => EQUIPMENT_LABELS[eq] ?? eq)
    .join(', ');
  const poseMedia = getExercisePoseMedia(
    exercise.id,
    settings.showExerciseImages ?? true
  );
  const motionMedia = getExerciseMotionMedia(
    exercise.id,
    settings.showExerciseImages ?? true
  );

  return (
    <div
      data-no-ptr="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={handleRequestClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lift-detail-title"
    >
      <div
        className="w-full max-w-lg max-h-[86vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
              <span
                className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                  isMobility
                    ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                    : isPt
                    ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                    : exercise.category === 'compound'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {isMobility ? 'mobility' : isPt ? 'PT' : exercise.category}
              </span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                {guide.patternLabel}
              </span>
              {settings.runnerFeaturesEnabled && exercise.runnerFriendly && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--emerald-soft)] text-[var(--emerald)]">
                  Runner-Friendly
                </span>
              )}
            </div>

            <h3 id="lift-detail-title" className="text-base font-bold leading-snug">
              {exercise.name}
            </h3>

            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {exercise.primaryMuscles.map((m) => (
                <span
                  key={m}
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]"
                >
                  {MUSCLE_LABELS[m]}
                </span>
              ))}
              {exercise.secondaryMuscles.map((m) => (
                <span
                  key={m}
                  className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)]"
                >
                  {MUSCLE_LABELS[m]}
                </span>
              ))}
            </div>
            {equipmentLabel && (
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5 truncate">
                Equipment: {equipmentLabel}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onUpdatePreference(exercise.id, { pinned: !isPinned })}
              className={`h-9 w-9 rounded-full flex items-center justify-center transition ${
                isPinned
                  ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
              aria-label={isPinned ? `Unpin ${exercise.name}` : `Pin ${exercise.name}`}
              title={isPinned ? 'Unpin staple exercise' : 'Pin as staple exercise'}
            >
              <Pin className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRequestClose}
              className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Today's Target */}
          <div className="rounded-xl bg-[var(--bg-surface)] p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span className="font-semibold uppercase tracking-wider flex items-center gap-1">
                <Dumbbell className="h-3 w-3 text-[var(--accent)]" />
                Today’s Programmed Target
              </span>
              <span className="tabular-nums">Rest {formatRest(workoutExercise.restSec)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
                {guide.isTimed ? (
                  <>
                    {workingSets.length} × {firstWorking?.reps ?? workoutExercise.targetRepMin}s
                    {firstWorking && firstWorking.weight > 0
                      ? ` · ${formatWeightDisplay(
                          firstWorking.weight,
                          exercise.loadType,
                          settings.units,
                          exercise.dumbbellMode
                        )}`
                      : ''}
                  </>
                ) : (
                  <>
                    {formatWeightDisplay(
                      firstWorking?.weight ?? 0,
                      exercise.loadType,
                      settings.units,
                      exercise.dumbbellMode
                    )}{' '}
                    × {firstWorking?.reps ?? workoutExercise.targetRepMin}
                  </>
                )}
              </div>
              <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                {workingSets.length} sets · {workoutExercise.targetRepMin}–
                {workoutExercise.targetRepMax}
                {guide.isTimed ? 's' : ' reps'}
              </div>
            </div>
            {workoutExercise.targetRangeLabel && (
              <div className="text-[11px] font-medium text-[var(--emerald)] tabular-nums">
                Goal range: {workoutExercise.targetRangeLabel}
              </div>
            )}
            {workoutExercise.progressionNote && (
              <div className="text-[11px] text-[var(--accent)] flex items-center gap-1 pt-0.5">
                <Sparkles className="h-3 w-3 shrink-0" />
                <span>{workoutExercise.progressionNote}</span>
              </div>
            )}
          </div>

          {/* Reference Pose Illustration / Movement Loop */}
          {poseMedia && (
            <ExerciseMotionPreview
              posterSrc={poseMedia.src}
              motionSrc={motionMedia?.mp4Src ?? null}
              alt={poseMedia.alt}
              caption={poseMedia.caption}
            />
          )}

          {/* How to Perform */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
              How to Perform
            </h4>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{guide.overview}</p>
            <ol className="space-y-2">
              {guide.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
                  <span className="h-5 w-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed text-[var(--text-secondary)]">{step}</span>
                </li>
              ))}
            </ol>
            {guide.keyCue && (
              <div className="rounded-xl bg-[var(--amber-soft)]/50 border border-[var(--amber)]/30 p-2.5 text-xs text-[var(--text-primary)] leading-relaxed">
                <span className="font-semibold text-[var(--amber)]">Key Form Cue: </span>
                {guide.keyCue}
              </div>
            )}
          </div>

          {/* Recent History (At a Glance) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-[var(--accent)]" />
                Recent History
              </h4>
              {snapshot.totalSessions > 0 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-surface)] text-[var(--text-secondary)] tabular-nums">
                  {snapshot.totalSessions} {snapshot.totalSessions === 1 ? 'session' : 'sessions'}
                </span>
              )}
            </div>

            {last ? (
              <div className="space-y-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      Last performed {last.dateLabel}{' '}
                      <span className="text-[var(--text-muted)]">· {last.relativeTime}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {last.hadPr && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber)]">
                          <Trophy className="h-2.5 w-2.5" />
                          PR
                        </span>
                      )}
                      {last.effortRating && (() => {
                        const badge = getEffortRatingMeta(last.effortRating, isMobility);
                        if (!badge) return null;
                        return (
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${badge.badgeClass}`}
                          >
                            {badge.label}
                          </span>
                        );
                      })()}
                    </div>
                  </div>

                  {/* 3-Column KPI Grid */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Top Set
                      </div>
                      <div className="text-xs font-bold tabular-nums mt-0.5 truncate">
                        {last.topSetDisplay}
                      </div>
                      {deltaLabel ? (
                        <div
                          className={`text-[10px] font-semibold tabular-nums mt-0.5 ${
                            deltaPositive ? 'text-[var(--emerald)]' : 'text-[var(--amber)]'
                          }`}
                        >
                          {deltaLabel} vs prev
                        </div>
                      ) : (
                        <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                          Peak working set
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        {guide.isTimed ? 'Hold Time' : 'Last Output'}
                      </div>
                      <div className="text-xs font-bold tabular-nums mt-0.5 truncate">
                        {lastOutputDisplay}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] tabular-nums mt-0.5">
                        {last.workingSets.length}{' '}
                        {last.workingSets.length === 1 ? 'set' : 'sets'}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        All-Time Best
                      </div>
                      <div className="text-xs font-bold tabular-nums mt-0.5 truncate">
                        {snapshot.allTimeBestSet?.display ?? '—'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] tabular-nums mt-0.5 truncate">
                        {snapshot.allTimeBestSet &&
                        !guide.isTimed &&
                        snapshot.allTimeBestSet.estimated1RM > 0
                          ? `Est. 1RM ${snapshot.allTimeBestSet.estimated1RM} ${settings.units}`
                          : snapshot.allTimeBestSet?.dateLabel ?? ''}
                      </div>
                    </div>
                  </div>

                  {/* Set-by-set pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {last.workingSets.map((s, i) => {
                      const weightText = formatWeightDisplay(
                        s.weight,
                        exercise.loadType,
                        settings.units,
                        exercise.dumbbellMode
                      );
                      const pillLabel = guide.isTimed
                        ? s.weight > 0
                          ? `S${i + 1}: ${weightText} × ${s.reps}s`
                          : `S${i + 1}: ${s.reps}s`
                        : `S${i + 1}: ${weightText} × ${s.reps}`;
                      return (
                        <span
                          key={s.id || i}
                          className={`text-[11px] px-2 py-1 rounded-lg tabular-nums font-medium border ${
                            s.isPr
                              ? 'bg-[var(--amber-soft)]/70 border-[var(--amber)]/40 text-[var(--amber)]'
                              : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {pillLabel}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Prior Sessions */}
                {snapshot.recentSessions.length > 1 && (
                  <div className="rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
                    {snapshot.recentSessions.slice(1).map((session) => (
                      <div
                        key={session.workoutId}
                        className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--bg-card)]"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--text-primary)]">
                            {session.dateLabel}
                          </div>
                          <div className="text-xs tabular-nums text-[var(--text-secondary)] truncate">
                            {session.setSummary}
                          </div>
                        </div>
                        {session.effortRating && (() => {
                          const badge = getEffortRatingMeta(session.effortRating, isMobility);
                          if (!badge) return null;
                          return (
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${badge.badgeClass}`}
                            >
                              {badge.label}
                            </span>
                          );
                        })()}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3.5 text-center space-y-1">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  No logged history yet
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Complete this lift in a workout to track weights, reps, and PRs here.
                </p>
              </div>
            )}
          </div>

          {/* Personal Setup Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="lift-personal-note"
              className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5"
            >
              <StickyNote className="h-3.5 w-3.5 text-[var(--amber)]" />
              Personal Setup Note
            </label>
            <input
              id="lift-personal-note"
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => flushNote.current(noteDraft)}
              placeholder="Personal note (e.g. rack pin #7, seat notch 4...)"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--border-subtle)] flex items-center gap-2 safe-bottom">
          {onSwap && (
            <button
              type="button"
              onClick={onSwap}
              className="h-11 px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-[var(--amber)]" />
              Exchange Lift
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="h-11 px-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-400 flex items-center justify-center gap-1.5 active:scale-95 transition"
              aria-label="Remove lift"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          )}
          <button
            type="button"
            onClick={handleRequestClose}
            className="flex-1 h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold active:scale-[0.99] transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
