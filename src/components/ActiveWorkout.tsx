import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Disc3,
  Link2,
  Minimize2,
  Pause,
  Pin,
  Play,
  Plus,
  RefreshCw,
  SkipForward,
  StickyNote,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { EXERCISE_MAP } from '../data/exercises';
import { buildWorkoutExercise } from '../engine/generator';
import { detectSetPR, getExerciseHistory } from '../engine/progression';
import { playRestCompleteChime } from '../lib/audio';
import { computeWorkoutVolume, formatDuration, formatRest } from '../lib/format';
import type {
  EffortRating,
  ExerciseDef,
  ExercisePreference,
  UserSettings,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';
import { CooldownModal } from './CooldownModal';
import { PlateCalculatorModal } from './PlateCalculatorModal';
import { SwapExerciseModal } from './SwapExerciseModal';

interface Props {
  workout: Workout;
  settings: UserSettings;
  completedWorkouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  onChangeWorkout: (next: Workout) => void;
  onUpdatePreference: (exerciseId: string, patch: Partial<ExercisePreference>) => void;
  onToggleSound: () => void;
  onMinimize: () => void;
  onFinishWorkout: (finalWorkout: Workout) => void;
  onDiscardWorkout: () => void;
}

interface RestTimerState {
  exerciseName: string;
  totalSec: number;
  remainingSec: number;
  running: boolean;
}

export function ActiveWorkout({
  workout,
  settings,
  completedWorkouts,
  preferences,
  onChangeWorkout,
  onUpdatePreference,
  onToggleSound,
  onMinimize,
  onFinishWorkout,
  onDiscardWorkout,
}: Props) {
  const [elapsedSec, setElapsedSec] = useState(() =>
    Math.max(0, Math.floor((Date.now() - new Date(workout.startedAt).getTime()) / 1000))
  );
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null);
  const [expandedCues, setExpandedCues] = useState<Record<string, boolean>>({});
  const [plateModal, setPlateModal] = useState<{ exId: string; weight: number } | null>(null);
  const [swapModal, setSwapModal] = useState<{ mode: 'swap' | 'add'; targetExRowId?: string } | null>(
    null
  );
  const [pairingFromId, setPairingFromId] = useState<string | null>(null);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [prBanner, setPrBanner] = useState<string | null>(null);

  // Live session clock
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSec(
        Math.max(0, Math.floor((Date.now() - new Date(workout.startedAt).getTime()) / 1000))
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [workout.startedAt]);

  // Countdown rest timer
  useEffect(() => {
    if (!restTimer || !restTimer.running) return;
    const id = window.setInterval(() => {
      setRestTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remainingSec <= 1) {
          playRestCompleteChime(settings.soundEnabled);
          return null;
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restTimer?.running, settings.soundEnabled]);

  // PR toast auto-hide
  useEffect(() => {
    if (!prBanner) return;
    const t = window.setTimeout(() => setPrBanner(null), 3500);
    return () => window.clearTimeout(t);
  }, [prBanner]);

  const stats = useMemo(() => {
    let completedSets = 0;
    let totalWorkingSets = 0;
    let prCount = 0;
    for (const ex of workout.exercises) {
      for (const s of ex.sets) {
        if (s.isWarmup) continue;
        totalWorkingSets++;
        if (s.completed) completedSets++;
        if (s.isPr) prCount++;
      }
    }
    return {
      completedSets,
      totalWorkingSets,
      prCount,
      totalVolume: computeWorkoutVolume(workout),
    };
  }, [workout]);

  const pacePct = Math.min(100, Math.round((elapsedSec / (60 * 60)) * 100));
  const paceColor =
    elapsedSec > 65 * 60
      ? 'bg-[var(--amber)]'
      : elapsedSec >= 45 * 60
      ? 'bg-[var(--emerald)]'
      : 'bg-[var(--accent)]';

  const touchWorkout = (exercises: WorkoutExercise[]) => {
    onChangeWorkout({
      ...workout,
      exercises,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSetChange = (
    exRowId: string,
    setId: string,
    patch: Partial<WorkoutSet>,
    autoStartRest = false
  ) => {
    const now = new Date().toISOString();
    let triggerRest: { name: string; restSec: number } | null = null;
    let newPrLabel: string | null = null;

    const nextExercises = workout.exercises.map((ex) => {
      if (ex.id !== exRowId) return ex;
      const def = EXERCISE_MAP[ex.exerciseId];

      const nextSets = ex.sets.map((s) => {
        if (s.id !== setId) return s;
        const merged = { ...s, ...patch, updatedAt: now };

        if (patch.completed === true && !s.isWarmup) {
          const isPr = detectSetPR(
            ex.exerciseId,
            Number(merged.weight) || 0,
            Number(merged.reps) || 0,
            completedWorkouts
          );
          merged.isPr = isPr;
          merged.completedAt = now;
          if (isPr && def) {
            newPrLabel = `${def.name}: ${merged.weight} ${settings.units} × ${merged.reps}`;
          }

          if (autoStartRest) {
            // Smart superset awareness: if paired in a superset, check if a partner still needs this set
            const partnerStillPending =
              ex.supersetGroup &&
              workout.exercises.some(
                (other) =>
                  other.id !== ex.id &&
                  other.supersetGroup === ex.supersetGroup &&
                  other.sets.some(
                    (os) => !os.isWarmup && !os.completed && os.setIndex <= s.setIndex
                  )
              );

            if (!partnerStillPending) {
              triggerRest = {
                name: def?.name ?? 'Exercise',
                restSec: ex.restSec,
              };
            }
          }
        } else if (patch.completed === false) {
          merged.isPr = false;
          merged.completedAt = null;
        }
        return merged;
      });

      return { ...ex, sets: nextSets, updatedAt: now };
    });

    touchWorkout(nextExercises);
    if (newPrLabel) setPrBanner(newPrLabel);
    if (triggerRest) {
      const rest = triggerRest as { name: string; restSec: number };
      setRestTimer({
        exerciseName: rest.name,
        totalSec: rest.restSec,
        remainingSec: rest.restSec,
        running: true,
      });
    }
  };

  const handleSetEffort = (exRowId: string, effort: EffortRating) => {
    const now = new Date().toISOString();
    touchWorkout(
      workout.exercises.map((ex) =>
        ex.id === exRowId
          ? { ...ex, effortRating: ex.effortRating === effort ? null : effort, updatedAt: now }
          : ex
      )
    );
  };

  const handleAddSet = (exRowId: string) => {
    const now = new Date().toISOString();
    touchWorkout(
      workout.exercises.map((ex) => {
        if (ex.id !== exRowId) return ex;
        const working = ex.sets.filter((s) => !s.isWarmup);
        const last = working[working.length - 1] ?? ex.sets[ex.sets.length - 1];
        const nextSet: WorkoutSet = {
          id: crypto.randomUUID(),
          setIndex: ex.sets.length,
          isWarmup: false,
          weight: last?.weight ?? 0,
          reps: last?.reps ?? ex.targetRepMin,
          completed: false,
          isPr: false,
          completedAt: null,
          updatedAt: now,
        };
        return { ...ex, sets: [...ex.sets, nextSet], updatedAt: now };
      })
    );
  };

  const handleDeleteSet = (exRowId: string, setId: string) => {
    const now = new Date().toISOString();
    touchWorkout(
      workout.exercises.map((ex) => {
        if (ex.id !== exRowId || ex.sets.length <= 1) return ex;
        const filtered = ex.sets
          .filter((s) => s.id !== setId)
          .map((s, idx) => ({ ...s, setIndex: idx }));
        return { ...ex, sets: filtered, updatedAt: now };
      })
    );
  };

  const handleSwapOrAdd = (selected: ExerciseDef) => {
    if (!swapModal) return;
    if (swapModal.mode === 'swap' && swapModal.targetExRowId) {
      const idx = workout.exercises.findIndex((e) => e.id === swapModal.targetExRowId);
      if (idx === -1) return;
      const replacement = buildWorkoutExercise(
        selected,
        idx,
        completedWorkouts,
        settings,
        idx === 0
      );
      replacement.supersetGroup = workout.exercises[idx].supersetGroup;
      const next = [...workout.exercises];
      next[idx] = replacement;
      touchWorkout(next);
    } else {
      const added = buildWorkoutExercise(
        selected,
        workout.exercises.length,
        completedWorkouts,
        settings,
        false
      );
      touchWorkout([...workout.exercises, added]);
    }
    setSwapModal(null);
  };

  const handleRemoveExercise = (exRowId: string) => {
    const next = workout.exercises
      .filter((e) => e.id !== exRowId)
      .map((e, i) => ({ ...e, orderIndex: i }));
    touchWorkout(next);
  };

  const handleSupersetTap = (exRowId: string) => {
    const target = workout.exercises.find((e) => e.id === exRowId);
    if (!target) return;

    // If already in a superset and not actively pairing from another, unpair it
    if (target.supersetGroup && !pairingFromId) {
      const group = target.supersetGroup;
      const groupMembers = workout.exercises.filter((e) => e.supersetGroup === group);
      touchWorkout(
        workout.exercises.map((e) => {
          if (e.id === exRowId) return { ...e, supersetGroup: null };
          if (groupMembers.length <= 2 && e.supersetGroup === group) {
            return { ...e, supersetGroup: null };
          }
          return e;
        })
      );
      return;
    }

    if (!pairingFromId) {
      setPairingFromId(exRowId);
      return;
    }

    if (pairingFromId === exRowId) {
      setPairingFromId(null);
      return;
    }

    // Assign a fresh superset letter to the two selected exercises
    const usedLetters = new Set(
      workout.exercises.map((e) => e.supersetGroup).filter(Boolean) as string[]
    );
    const letter = ['A', 'B', 'C', 'D', 'E'].find((l) => !usedLetters.has(l)) ?? 'S';

    touchWorkout(
      workout.exercises.map((e) =>
        e.id === pairingFromId || e.id === exRowId ? { ...e, supersetGroup: letter } : e
      )
    );
    setPairingFromId(null);
  };

  return (
    <div className="min-h-screen pb-40">
      {/* Sticky Active Workout Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-md safe-top">
        <div className="max-w-xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={onMinimize}
              className="h-9 w-9 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
              aria-label="Minimize workout"
              title="Minimize to browse tabs"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{workout.title}</div>
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums">
                <span className="font-semibold text-[var(--text-primary)]">
                  {formatDuration(elapsedSec)}
                </span>
                <span>·</span>
                <span>
                  {stats.completedSets}/{stats.totalWorkingSets} sets
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={() => setShowFinishModal(true)}
            className="h-10 px-4 rounded-xl bg-[var(--emerald)] text-white font-semibold text-sm active:scale-95 transition shrink-0"
          >
            Finish
          </button>
        </div>

        {/* Huberman 50-60 min pace bar */}
        <div className="max-w-xl mx-auto px-4 pb-2">
          <div className="h-1 w-full rounded-full bg-[var(--bg-surface)] overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${paceColor}`}
              style={{ width: `${pacePct}%` }}
            />
          </div>
        </div>
      </header>

      {/* PR Banner Toast */}
      {prBanner && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-[var(--amber)] text-slate-950 font-bold text-xs shadow-lg flex items-center gap-1.5 animate-bounce">
          <Award className="h-4 w-4" />
          NEW PR! {prBanner}
        </div>
      )}

      {/* Superset Pairing Helper Prompt */}
      {pairingFromId && (
        <div className="max-w-xl mx-auto px-4 pt-3">
          <div className="rounded-xl bg-[var(--blue-soft)] border border-[var(--blue)]/40 px-3 py-2 flex items-center justify-between text-xs text-[var(--blue)]">
            <span>Tap the Link icon on a second exercise to pair as a Superset</span>
            <button onClick={() => setPairingFromId(null)} className="font-semibold underline">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Exercise Cards */}
      <main className="max-w-xl mx-auto px-4 pt-4 space-y-4">
        {workout.exercises.map((exRow) => {
          const def = EXERCISE_MAP[exRow.exerciseId];
          if (!def) return null;

          const pref = preferences[exRow.exerciseId];
          const isPinned = Boolean(pref?.pinned);
          const cueOpen = Boolean(expandedCues[exRow.id]);
          const history = getExerciseHistory(exRow.exerciseId, completedWorkouts);
          const lastSession = history[0];
          const isPairingSource = pairingFromId === exRow.id;
          const workingSets = exRow.sets.filter((s) => !s.isWarmup);
          const firstWorkingWeight = workingSets[0]?.weight ?? settings.barbellWeight;

          let workingNumber = 0;

          return (
            <section
              key={exRow.id}
              className={`rounded-2xl border bg-[var(--bg-card)] p-4 transition ${
                exRow.supersetGroup
                  ? 'border-l-4 border-l-[var(--blue)] border-[var(--border-subtle)]'
                  : 'border-[var(--border-subtle)]'
              }`}
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    {exRow.supersetGroup && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--blue-soft)] text-[var(--blue)]">
                        Superset {exRow.supersetGroup}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                        def.category === 'compound'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {def.category} · {exRow.targetRepMin}–{exRow.targetRepMax} reps ·{' '}
                      {formatRest(exRow.restSec)}
                    </span>
                  </div>
                  <h3 className="text-base font-bold leading-snug">{def.name}</h3>
                  {exRow.progressionNote && (
                    <p
                      className={`text-xs mt-0.5 ${
                        exRow.progressionBadge === 'up_weight'
                          ? 'text-[var(--emerald)]'
                          : exRow.progressionBadge === 'up_reps'
                          ? 'text-[var(--blue)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {exRow.progressionNote}
                    </p>
                  )}
                </div>

                <button
                  onClick={() =>
                    onUpdatePreference(exRow.exerciseId, { pinned: !isPinned })
                  }
                  className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                    isPinned
                      ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                  aria-label={isPinned ? 'Unpin staple' : 'Pin staple'}
                  title="Pin as staple exercise"
                >
                  <Pin className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Action Strip */}
              <div className="flex flex-wrap items-center gap-1.5 mb-3">
                {def.loadType === 'barbell' && (
                  <button
                    onClick={() =>
                      setPlateModal({ exId: exRow.id, weight: firstWorkingWeight })
                    }
                    className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1 active:scale-95"
                  >
                    <Disc3 className="h-3.5 w-3.5 text-[var(--accent)]" />
                    Plates
                  </button>
                )}
                <button
                  onClick={() =>
                    setExpandedCues((prev) => ({ ...prev, [exRow.id]: !cueOpen }))
                  }
                  className={`h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 active:scale-95 ${
                    cueOpen || pref?.personalNote
                      ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Cue & Note
                  {cueOpen ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
                <button
                  onClick={() => setSwapModal({ mode: 'swap', targetExRowId: exRow.id })}
                  className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1 active:scale-95"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Swap
                </button>
                <button
                  onClick={() => handleSupersetTap(exRow.id)}
                  className={`h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 active:scale-95 ${
                    isPairingSource || exRow.supersetGroup
                      ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {isPairingSource ? 'Pick 2nd...' : exRow.supersetGroup ? 'Unpair' : 'Superset'}
                </button>
                {workout.exercises.length > 1 && (
                  <button
                    onClick={() => handleRemoveExercise(exRow.id)}
                    className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-red-400 flex items-center justify-center ml-auto"
                    aria-label="Remove exercise"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Expandable Form Cue + Personal Note */}
              {cueOpen && (
                <div className="mb-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3 space-y-2">
                  <p className="text-xs text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">Form cue: </span>
                    {def.formCue}
                  </p>
                  <input
                    type="text"
                    value={pref?.personalNote ?? ''}
                    onChange={(e) =>
                      onUpdatePreference(exRow.exerciseId, { personalNote: e.target.value })
                    }
                    placeholder="Personal note (e.g. rack pin #7, bench 30°..."
                    className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}

              {/* Set Table Header */}
              <div className="grid grid-cols-[36px_1fr_76px_64px_48px] gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] px-1 mb-1.5">
                <div>Set</div>
                <div>Previous</div>
                <div className="text-center">{settings.units}</div>
                <div className="text-center">Reps</div>
                <div className="text-center">Done</div>
              </div>

              {/* Set Rows */}
              <div className="space-y-2">
                {exRow.sets.map((set) => {
                  const displayLabel = set.isWarmup ? 'W' : String(++workingNumber);
                  const prevSet = !set.isWarmup
                    ? lastSession?.workingSets[workingNumber - 1]
                    : undefined;

                  return (
                    <div
                      key={set.id}
                      className={`grid grid-cols-[36px_1fr_76px_64px_48px] gap-2 items-center rounded-xl p-1 transition ${
                        set.completed
                          ? 'bg-[var(--emerald-soft)]/70'
                          : set.isWarmup
                          ? 'bg-[var(--bg-input)]/70'
                          : 'bg-[var(--bg-surface)]/50'
                      }`}
                    >
                      <button
                        onClick={() => handleDeleteSet(exRow.id, set.id)}
                        title="Tap to remove set (when >1 set)"
                        className={`h-9 w-9 rounded-lg font-bold text-xs tabular-nums flex items-center justify-center ${
                          set.isWarmup
                            ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                            : set.completed
                            ? 'bg-[var(--emerald)] text-white'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {displayLabel}
                      </button>

                      <div className="text-xs tabular-nums text-[var(--text-secondary)] truncate pl-1">
                        {set.isWarmup ? (
                          <span className="text-[var(--amber)]">Warmup</span>
                        ) : prevSet ? (
                          `${prevSet.weight} × ${prevSet.reps}`
                        ) : (
                          '—'
                        )}
                        {set.isPr && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--amber)] text-slate-950 font-bold text-[10px]">
                            PR
                          </span>
                        )}
                      </div>

                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        value={set.weight === 0 ? '' : set.weight}
                        placeholder="0"
                        onChange={(e) =>
                          handleSetChange(exRow.id, set.id, {
                            weight: e.target.value === '' ? 0 : Number(e.target.value),
                          })
                        }
                        className="h-11 w-full rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center text-sm font-semibold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                      />

                      <input
                        type="number"
                        inputMode="numeric"
                        value={set.reps === 0 ? '' : set.reps}
                        placeholder="0"
                        onChange={(e) =>
                          handleSetChange(exRow.id, set.id, {
                            reps: e.target.value === '' ? 0 : Number(e.target.value),
                          })
                        }
                        className="h-11 w-full rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center text-sm font-semibold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                      />

                      <button
                        onClick={() =>
                          handleSetChange(
                            exRow.id,
                            set.id,
                            { completed: !set.completed },
                            !set.completed
                          )
                        }
                        aria-label={set.completed ? 'Mark set incomplete' : 'Complete set'}
                        className={`h-11 w-12 rounded-xl flex items-center justify-center active:scale-90 transition ${
                          set.completed
                            ? 'bg-[var(--emerald)] text-white shadow-sm'
                            : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <Check className="h-5 w-5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Card Footer: Add Set + Huberman 80/20 Effort */}
              <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <button
                  onClick={() => handleAddSet(exRow.id)}
                  className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1 active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Set
                </button>

                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-[var(--text-muted)] mr-1">Effort:</span>
                  {(
                    [
                      { key: 'easy', label: 'Easy' },
                      { key: 'target', label: '1–2 RIR' },
                      { key: 'hard', label: 'Hard' },
                    ] as const
                  ).map((item) => {
                    const active = exRow.effortRating === item.key;
                    return (
                      <button
                        key={item.key}
                        onClick={() => handleSetEffort(exRow.id, item.key)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition ${
                          active
                            ? item.key === 'hard'
                              ? 'bg-[var(--accent)] text-white'
                              : item.key === 'target'
                              ? 'bg-[var(--emerald)] text-white'
                              : 'bg-[var(--blue)] text-white'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          );
        })}

        {/* Add Exercise / Discard Workout */}
        <div className="space-y-3 pt-1">
          <button
            onClick={() => setSwapModal({ mode: 'add' })}
            className="w-full h-12 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] text-sm font-semibold text-[var(--text-secondary)] flex items-center justify-center gap-2 active:scale-[0.99]"
          >
            <Plus className="h-4 w-4 text-[var(--accent)]" />
            Add Exercise
          </button>

          {!confirmDiscard ? (
            <button
              onClick={() => setConfirmDiscard(true)}
              className="w-full py-2 text-xs text-[var(--text-muted)] hover:text-red-400 transition"
            >
              Discard Workout
            </button>
          ) : (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 flex items-center justify-between text-xs">
              <span className="text-red-300 font-medium">Discard this active workout?</span>
              <div className="flex gap-2">
                <button
                  onClick={() => setConfirmDiscard(false)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)]"
                >
                  Cancel
                </button>
                <button
                  onClick={onDiscardWorkout}
                  className="px-3 py-1.5 rounded-lg bg-red-500 text-white font-semibold"
                >
                  Discard
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Floating Rest Timer Dock */}
      {restTimer && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-card)]/95 backdrop-blur-md p-3 shadow-2xl">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <Timer className="h-4 w-4 text-[var(--accent)] shrink-0" />
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                Rest · {restTimer.exerciseName}
              </span>
            </div>
            <button
              onClick={onToggleSound}
              className="h-7 w-7 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
              aria-label="Toggle chime sound"
            >
              {settings.soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="text-2xl font-bold tabular-nums text-[var(--accent)]">
              {formatRest(restTimer.remainingSec)}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  setRestTimer((prev) =>
                    prev
                      ? { ...prev, remainingSec: Math.max(5, prev.remainingSec - 30) }
                      : prev
                  )
                }
                className="h-9 px-2.5 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold tabular-nums"
              >
                -30s
              </button>
              <button
                onClick={() =>
                  setRestTimer((prev) =>
                    prev ? { ...prev, remainingSec: prev.remainingSec + 30 } : prev
                  )
                }
                className="h-9 px-2.5 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold tabular-nums"
              >
                +30s
              </button>
              <button
                onClick={() =>
                  setRestTimer((prev) => (prev ? { ...prev, running: !prev.running } : prev))
                }
                className="h-9 w-9 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center"
                aria-label={restTimer.running ? 'Pause timer' : 'Resume timer'}
              >
                {restTimer.running ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
              </button>
              <button
                onClick={() => setRestTimer(null)}
                className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold flex items-center gap-1"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Skip
              </button>
            </div>
          </div>

          <div className="mt-2 h-1 rounded-full bg-[var(--bg-surface)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-500"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(0, (restTimer.remainingSec / Math.max(1, restTimer.totalSec)) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Manual Rest Timer Trigger Pill when timer is closed */}
      {!restTimer && (
        <button
          onClick={() =>
            setRestTimer({
              exerciseName: 'Manual Rest',
              totalSec: settings.compoundRestSec,
              remainingSec: settings.compoundRestSec,
              running: true,
            })
          }
          className="fixed bottom-5 right-5 z-30 h-12 px-4 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] shadow-lg flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[var(--accent)]" />
          Rest Timer
        </button>
      )}

      {/* Plate Calculator Modal */}
      {plateModal && (
        <PlateCalculatorModal
          initialWeight={plateModal.weight}
          barWeight={settings.barbellWeight}
          units={settings.units}
          onClose={() => setPlateModal(null)}
          onApplyWeight={(w) => {
            const targetEx = workout.exercises.find((e) => e.id === plateModal.exId);
            if (!targetEx) return;
            const now = new Date().toISOString();
            touchWorkout(
              workout.exercises.map((e) =>
                e.id === targetEx.id
                  ? {
                      ...e,
                      sets: e.sets.map((s) =>
                        s.isWarmup || s.completed ? s : { ...s, weight: w, updatedAt: now }
                      ),
                    }
                  : e
              )
            );
          }}
        />
      )}

      {/* Swap / Add Exercise Modal */}
      {swapModal && (
        <SwapExerciseModal
          mode={swapModal.mode}
          currentExerciseId={
            swapModal.targetExRowId
              ? workout.exercises.find((e) => e.id === swapModal.targetExRowId)?.exerciseId
              : undefined
          }
          excludeIds={workout.exercises.map((e) => e.exerciseId)}
          settings={settings}
          completedWorkouts={completedWorkouts}
          preferences={preferences}
          onSelect={handleSwapOrAdd}
          onClose={() => setSwapModal(null)}
        />
      )}

      {/* Finish & Cooldown Modal */}
      {showFinishModal && (
        <CooldownModal
          title={workout.title}
          durationSec={elapsedSec}
          totalVolume={stats.totalVolume}
          completedSets={stats.completedSets}
          prCount={stats.prCount}
          units={settings.units}
          initialNotes={workout.notes}
          soundEnabled={settings.soundEnabled}
          onCancel={() => setShowFinishModal(false)}
          onConfirmSave={(notes, cooldownCompleted) => {
            const now = new Date().toISOString();
            onFinishWorkout({
              ...workout,
              notes,
              cooldownCompleted,
              completedAt: now,
              durationSec: elapsedSec,
              totalVolume: stats.totalVolume,
              updatedAt: now,
            });
          }}
        />
      )}
    </div>
  );
}
