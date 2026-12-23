import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Award,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Disc3,
  Info,
  Link2,
  Minimize2,
  Pause,
  Pin,
  Play,
  Plus,
  SkipForward,
  Square,
  StickyNote,
  Sun,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { buildExerciseMap } from '../data/exercises';
import { PT_DAY_KEY } from '../data/splits';
import { buildWorkoutExercise } from '../engine/generator';
import { calculateWorkoutMuscleImpact } from '../engine/freshness';
import {
  detectSetPR,
  formatWeightDisplay,
  getDumbbellMode,
  getExerciseHistory,
} from '../engine/progression';
import {
  playCountdownTickCue,
  playHoldStartCue,
  playHoldTargetCue,
  playRestCompleteChime,
  triggerPrHaptic,
  triggerSetCheckHaptic,
} from '../lib/audio';
import {
  getEffortPromptLabel,
  getEffortRatingMeta,
  getEffortRatingOptions,
  isMobilityContext,
} from '../lib/effortRating';
import { computeWorkoutVolume, formatDuration, formatRest } from '../lib/format';
import { isTimedExercise } from '../lib/liftDetail';
import { getExercisePoseMedia } from '../lib/exerciseMedia';
import { getNativePlatform, isNativePlatform } from '../lib/nativePlatform';
import {
  buildWorkoutNotificationPayload,
  cancelRestCompleteNotification,
  clearWorkoutNotifications,
  findNextPendingSet,
  scheduleRestCompleteNotification,
  showActiveWorkoutNotification,
  showRestCompleteNotification,
  subscribeNativeNotificationAction,
  useNotificationStatus,
} from '../lib/notifications';
import { loadRestTimer, saveRestTimer } from '../lib/storage';
import { useWakeLock } from '../lib/wakeLock';
import {
  computeHoldTimerSnapshot,
  findNextIncompleteExerciseId,
  findNextSupersetPartnerId,
  HOLD_COUNTDOWN_SEC,
  isExerciseCompleted,
  summarizeCompletedExercise,
} from '../lib/workoutFocus';
import type {
  EffortRating,
  ExerciseDef,
  ExercisePreference,
  StravaRunSummary,
  UserSettings,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';
import { CooldownModal } from './CooldownModal';
import { CustomExerciseModal } from './CustomExerciseModal';
import { LiftDetailModal } from './LiftDetailModal';
import { PlateCalculatorModal } from './PlateCalculatorModal';
import { SwapExerciseModal } from './SwapExerciseModal';

interface Props {
  workout: Workout;
  settings: UserSettings;
  completedWorkouts: Workout[];
  stravaRuns?: StravaRunSummary[];
  preferences: Record<string, ExercisePreference>;
  customExercises: ExerciseDef[];
  onChangeWorkout: (next: Workout) => void;
  onUpdatePreference: (exerciseId: string, patch: Partial<ExercisePreference>) => void;
  onSaveCustomExercise: (exercise: ExerciseDef) => void;
  onToggleSound: () => void;
  onToggleLockScreenNotifications: () => Promise<void>;
  notificationMessage?: string | null;
  onDismissNotificationMessage?: () => void;
  onMinimize: () => void;
  onFinishWorkout: (finalWorkout: Workout) => void;
  onDiscardWorkout: () => void;
}

interface RestTimerState {
  exerciseName: string;
  totalSec: number;
  endsAtMs: number | null; // Wall-clock timestamp when timer finishes (null if paused)
  pausedRemainingSec: number;
}

interface HoldTimerState {
  exRowId: string;
  startedAtMs: number;
  targetSec: number;
}

export function ActiveWorkout({
  workout,
  settings,
  completedWorkouts,
  stravaRuns = [],
  preferences,
  customExercises,
  onChangeWorkout,
  onUpdatePreference,
  onSaveCustomExercise,
  onToggleSound,
  onToggleLockScreenNotifications,
  notificationMessage,
  onDismissNotificationMessage,
  onMinimize,
  onFinishWorkout,
  onDiscardWorkout,
}: Props) {
  const [elapsedSec, setElapsedSec] = useState(() =>
    Math.max(0, Math.floor((Date.now() - new Date(workout.startedAt).getTime()) / 1000))
  );
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(() => {
    const saved = loadRestTimer(workout.id);
    if (!saved) return null;
    return {
      exerciseName: saved.exerciseName,
      totalSec: saved.totalSec,
      endsAtMs: saved.endsAtMs,
      pausedRemainingSec: saved.pausedRemainingSec,
    };
  });
  const [holdTimer, setHoldTimer] = useState<HoldTimerState | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expandedCues, setExpandedCues] = useState<Record<string, boolean>>({});
  const [plateModal, setPlateModal] = useState<{ exId: string; weight: number } | null>(null);
  const [swapModal, setSwapModal] = useState<{ mode: 'swap' | 'add'; targetExRowId?: string } | null>(
    null
  );
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [pairingFromId, setPairingFromId] = useState<string | null>(null);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [prBanner, setPrBanner] = useState<string | null>(null);
  const [expandedCompleted, setExpandedCompleted] = useState<Record<string, boolean>>({});
  const [supersetFocusId, setSupersetFocusId] = useState<string | null>(null);
  const [confirmDeleteSetKey, setConfirmDeleteSetKey] = useState<string | null>(null);
  const [detailExRowId, setDetailExRowId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});
  const exerciseRefs = useRef<Record<string, HTMLElement | null>>({});
  const supersetFocusTimerRef = useRef<number | null>(null);
  const deleteSetTimerRef = useRef<number | null>(null);
  const noteDebounceTimersRef = useRef<Record<string, number>>({});
  const holdCueStateRef = useRef<{
    startedAtMs: number;
    lastCountdownSec: number | null;
    startChimed: boolean;
    targetChimed: boolean;
  } | null>(null);

  const wakeLock = useWakeLock(settings.keepScreenAwake);
  const autoMinimizeLifts = settings.autoMinimizeCompletedLifts ?? true;
  const autoStartRestPref = settings.autoStartRestTimer ?? true;
  const exerciseMap = useMemo(() => buildExerciseMap(customExercises), [customExercises]);
  const workoutExerciseIdsKey = workout.exercises.map((e) => e.exerciseId).join('|');
  const exerciseHistoryMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof getExerciseHistory>> = {};
    for (const ex of workout.exercises) {
      if (!map[ex.exerciseId]) {
        map[ex.exerciseId] = getExerciseHistory(ex.exerciseId, completedWorkouts);
      }
    }
    return map;
  }, [workoutExerciseIdsKey, completedWorkouts]);

  // Live session clock (wall-clock anchored)
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSec(
        Math.max(0, Math.floor((Date.now() - new Date(workout.startedAt).getTime()) / 1000))
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [workout.startedAt]);

  // Persist rest timer so accidental refreshes or lock-screen reloads preserve the countdown
  useEffect(() => {
    saveRestTimer(restTimer ? { workoutId: workout.id, ...restTimer } : null);
  }, [workout.id, restTimer]);

  useEffect(() => {
    return () => {
      if (supersetFocusTimerRef.current !== null) {
        window.clearTimeout(supersetFocusTimerRef.current);
      }
      if (deleteSetTimerRef.current !== null) {
        window.clearTimeout(deleteSetTimerRef.current);
      }
      for (const timerId of Object.values(noteDebounceTimersRef.current)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  // Inline stopwatch + 3-second get-ready countdown for timed holds (planks, carries)
  useEffect(() => {
    if (!holdTimer) return;
    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      const snap = computeHoldTimerSnapshot(holdTimer.startedAtMs, holdTimer.targetSec, current);

      let cue = holdCueStateRef.current;
      if (!cue || cue.startedAtMs !== holdTimer.startedAtMs) {
        cue = {
          startedAtMs: holdTimer.startedAtMs,
          lastCountdownSec: null,
          startChimed: false,
          targetChimed: false,
        };
        holdCueStateRef.current = cue;
      }

      if (snap.phase === 'countdown') {
        if (snap.countdownRemainingSec !== cue.lastCountdownSec) {
          cue.lastCountdownSec = snap.countdownRemainingSec;
          playCountdownTickCue(settings.soundEnabled);
        }
        return;
      }

      if (!cue.startChimed) {
        cue.startChimed = true;
        playHoldStartCue(settings.soundEnabled);
      }

      if (snap.phase === 'target_reached' && !cue.targetChimed) {
        cue.targetChimed = true;
        playHoldTargetCue(settings.soundEnabled);
      }
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [holdTimer, settings.soundEnabled]);

  const workoutRef = useRef(workout);
  workoutRef.current = workout;

  // Wall-clock rest timer (survives screen lock / backgrounding)
  useEffect(() => {
    if (!restTimer || restTimer.endsAtMs === null) return;
    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (current >= restTimer.endsAtMs!) {
        playRestCompleteChime(settings.soundEnabled);
        if (settings.lockScreenNotifications) {
          if (!isNativePlatform()) {
            const next = findNextPendingSet(workoutRef.current, exerciseMap, settings.units);
            showRestCompleteNotification(
              next?.exerciseName ?? null,
              next?.setSummary ?? null,
              settings.soundEnabled
            );
          } else if (typeof document === 'undefined' || document.visibilityState === 'visible') {
            void cancelRestCompleteNotification();
          }
        }
        setRestTimer(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    const onVis = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [
    restTimer?.endsAtMs,
    settings.soundEnabled,
    settings.lockScreenNotifications,
    settings.units,
    exerciseMap,
  ]);

  // Listen to lock-screen notification action buttons (+30s / Skip Rest)
  useEffect(() => {
    const cleanups: Array<() => void> = [];

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const onSwMessage = (event: MessageEvent) => {
        const data = event.data;
        if (!data || data.type !== 'FOUNDRY_TIMER_ACTION') return;
        if (data.action === 'add_30s') {
          adjustRest(30);
        } else if (data.action === 'skip_rest') {
          setRestTimer(null);
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      cleanups.push(() => navigator.serviceWorker.removeEventListener('message', onSwMessage));
    }

    if (isNativePlatform()) {
      cleanups.push(
        subscribeNativeNotificationAction((event) => {
          if (event.actionId === 'add_30s') {
            adjustRest(30);
          } else if (event.actionId === 'skip_rest') {
            setRestTimer(null);
          }
        })
      );
    }

    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  useEffect(() => {
    if (!prBanner) return;
    const t = window.setTimeout(() => setPrBanner(null), 3500);
    return () => window.clearTimeout(t);
  }, [prBanner]);

  const restRemainingSec = restTimer
    ? restTimer.endsAtMs !== null
      ? Math.max(0, Math.ceil((restTimer.endsAtMs - nowMs) / 1000))
      : restTimer.pausedRemainingSec
    : 0;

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

  const { permission: notifPermission } = useNotificationStatus();
  const lockScreenActive =
    settings.lockScreenNotifications && notifPermission === 'granted';

  const statsRef = useRef(stats);
  statsRef.current = stats;

  // Schedule native background rest-complete alert (fires reliably when screen is locked)
  useEffect(() => {
    if (!isNativePlatform()) return;
    if (!lockScreenActive || !restTimer?.endsAtMs || restTimer.endsAtMs <= Date.now() + 500) {
      void cancelRestCompleteNotification();
      return;
    }
    const next = findNextPendingSet(workoutRef.current, exerciseMap, settings.units);
    void scheduleRestCompleteNotification({
      endsAtMs: restTimer.endsAtMs,
      nextExerciseName: next?.exerciseName ?? null,
      nextSetSummary: next?.setSummary ?? null,
      soundEnabled: settings.soundEnabled,
    });
    return () => {
      void cancelRestCompleteNotification();
    };
  }, [
    lockScreenActive,
    restTimer?.endsAtMs,
    stats.completedSets,
    settings.soundEnabled,
    settings.units,
    exerciseMap,
  ]);

  // Keep lock-screen notification synced with active workout & rest timer (Android + Web)
  useEffect(() => {
    if (!lockScreenActive) return;
    if (getNativePlatform() === 'ios') return;

    const pushNotif = () => {
      const currentWorkout = workoutRef.current;
      const currentStats = statsRef.current;
      const currentNow = Date.now();
      const rem = restTimer
        ? restTimer.endsAtMs !== null
          ? Math.max(0, Math.ceil((restTimer.endsAtMs - currentNow) / 1000))
          : restTimer.pausedRemainingSec
        : null;
      const elapsed = Math.max(
        0,
        Math.floor((currentNow - new Date(currentWorkout.startedAt).getTime()) / 1000)
      );

      const payload = buildWorkoutNotificationPayload({
        workout: currentWorkout,
        exerciseMap,
        units: settings.units,
        elapsedSec: elapsed,
        completedSets: currentStats.completedSets,
        totalWorkingSets: currentStats.totalWorkingSets,
        restRemainingSec: rem,
        restEndsAtMs: restTimer?.endsAtMs ?? null,
        restExerciseName: restTimer?.exerciseName ?? null,
      });
      showActiveWorkoutNotification(payload);
    };

    pushNotif();
    const intervalMs = restTimer ? 10000 : 60000;
    const id = window.setInterval(pushNotif, intervalMs);
    return () => window.clearInterval(id);
  }, [
    lockScreenActive,
    workout.id,
    exerciseMap,
    settings.units,
    stats.completedSets,
    stats.totalWorkingSets,
    restTimer?.endsAtMs,
    restTimer?.pausedRemainingSec,
    restTimer?.exerciseName,
  ]);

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

  const scrollToExercise = (targetId: string, highlightSuperset = false) => {
    if (highlightSuperset) {
      setSupersetFocusId(targetId);
      if (supersetFocusTimerRef.current !== null) {
        window.clearTimeout(supersetFocusTimerRef.current);
      }
      supersetFocusTimerRef.current = window.setTimeout(() => {
        setSupersetFocusId((prev) => (prev === targetId ? null : prev));
        supersetFocusTimerRef.current = null;
      }, 1800);
    }
    window.requestAnimationFrame(() => {
      exerciseRefs.current[targetId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };

  const focusNextExercise = (nextExercises: WorkoutExercise[], justCompletedId: string) => {
    const nextId = findNextIncompleteExerciseId(nextExercises, justCompletedId);
    if (!nextId) return;
    scrollToExercise(nextId);
  };

  const handleMoveExercise = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= workout.exercises.length) return;
    const copy = [...workout.exercises];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    touchWorkout(copy.map((ex, idx) => ({ ...ex, orderIndex: idx })));
  };

  const handleSetChange = (
    exRowId: string,
    setId: string,
    patch: Partial<WorkoutSet>,
    autoStartRest = false
  ) => {
    const now = new Date().toISOString();
    const prevEx = workout.exercises.find((e) => e.id === exRowId);
    const prevSet = prevEx?.sets.find((s) => s.id === setId);
    const completedWorkingSet = patch.completed === true && Boolean(prevSet) && !prevSet!.isWarmup;
    const wasCompleted = prevEx ? isExerciseCompleted(prevEx) : false;
    let triggerRest: { name: string; restSec: number } | null = null;
    let newPrLabel: string | null = null;

    const nextExercises = workout.exercises.map((ex) => {
      if (ex.id !== exRowId) return ex;
      const def = exerciseMap[ex.exerciseId];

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
            newPrLabel = `${def.name}: ${formatWeightDisplay(
              merged.weight,
              def.loadType,
              settings.units,
              def.dumbbellMode
            )} × ${merged.reps}`;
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
    const updatedEx = nextExercises.find((e) => e.id === exRowId);
    const nowCompleted = updatedEx ? isExerciseCompleted(updatedEx) : false;
    const nextSupersetPartnerId = completedWorkingSet
      ? findNextSupersetPartnerId(nextExercises, exRowId)
      : null;
    const nextRemainingId = completedWorkingSet
      ? findNextIncompleteExerciseId(nextExercises, exRowId)
      : 'pending';

    if (completedWorkingSet && nextRemainingId === null) {
      triggerRest = null;
      setRestTimer(null);
    } else if (
      completedWorkingSet &&
      autoStartRest &&
      autoStartRestPref &&
      !nextSupersetPartnerId &&
      updatedEx
    ) {
      const def = exerciseMap[updatedEx.exerciseId];
      triggerRest = {
        name: def?.name ?? 'Exercise',
        restSec: updatedEx.restSec,
      };
    }

    if (wasCompleted !== nowCompleted) {
      if (!wasCompleted && nowCompleted && holdTimer?.exRowId === exRowId) {
        holdCueStateRef.current = null;
        setHoldTimer(null);
      }
      setExpandedCompleted((prev) => {
        if (!prev[exRowId]) return prev;
        const next = { ...prev };
        delete next[exRowId];
        return next;
      });
    }

    if (nextSupersetPartnerId) {
      scrollToExercise(nextSupersetPartnerId, true);
    } else if (!wasCompleted && nowCompleted && autoMinimizeLifts) {
      focusNextExercise(nextExercises, exRowId);
    }
    if (newPrLabel) {
      setPrBanner(newPrLabel);
      triggerPrHaptic();
    } else if (patch.completed === true) {
      triggerSetCheckHaptic();
    }
    if (triggerRest) {
      const rest = triggerRest as { name: string; restSec: number };
      const currentNow = Date.now();
      setNowMs(currentNow);
      setRestTimer({
        exerciseName: rest.name,
        totalSec: rest.restSec,
        endsAtMs: currentNow + rest.restSec * 1000,
        pausedRemainingSec: rest.restSec,
      });
    }
  };

  const handleCopyWeightToRemaining = (exRowId: string, weight: number) => {
    const now = new Date().toISOString();
    triggerSetCheckHaptic();
    touchWorkout(
      workout.exercises.map((ex) =>
        ex.id === exRowId
          ? {
              ...ex,
              sets: ex.sets.map((s) =>
                !s.isWarmup && !s.completed ? { ...s, weight, updatedAt: now } : s
              ),
              updatedAt: now,
            }
          : ex
      )
    );
  };

  const handleStartHoldTimer = (exRowId: string, targetSec: number) => {
    const now = Date.now();
    const holdStartAtMs = now + HOLD_COUNTDOWN_SEC * 1000;
    setNowMs(now);
    setRestTimer(null);
    playCountdownTickCue(settings.soundEnabled);
    holdCueStateRef.current = {
      startedAtMs: holdStartAtMs,
      lastCountdownSec: HOLD_COUNTDOWN_SEC,
      startChimed: false,
      targetChimed: false,
    };
    setHoldTimer({
      exRowId,
      startedAtMs: holdStartAtMs,
      targetSec: Math.max(5, targetSec),
    });
  };

  const handleCancelHoldTimer = () => {
    holdCueStateRef.current = null;
    setHoldTimer(null);
  };

  const handleSkipHoldCountdown = () => {
    if (!holdTimer) return;
    const now = Date.now();
    setNowMs(now);
    holdCueStateRef.current = {
      startedAtMs: now,
      lastCountdownSec: 0,
      startChimed: true,
      targetChimed: false,
    };
    playHoldStartCue(settings.soundEnabled);
    setHoldTimer({
      ...holdTimer,
      startedAtMs: now,
    });
  };

  const handleStopAndLogHoldTimer = () => {
    if (!holdTimer) return;
    const now = Date.now();
    if (now < holdTimer.startedAtMs) {
      holdCueStateRef.current = null;
      setHoldTimer(null);
      return;
    }
    const elapsedHoldSec = Math.max(1, Math.floor((now - holdTimer.startedAtMs) / 1000));
    const exRow = workout.exercises.find((e) => e.id === holdTimer.exRowId);
    const working = exRow?.sets.filter((s) => !s.isWarmup) ?? [];
    const targetSet =
      working.find((s) => !s.completed) ?? working[working.length - 1];
    if (exRow && targetSet) {
      handleSetChange(
        exRow.id,
        targetSet.id,
        { reps: elapsedHoldSec, completed: true },
        true
      );
    }
    holdCueStateRef.current = null;
    setHoldTimer(null);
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
    setExpandedCompleted((prev) => {
      if (!prev[exRowId]) return prev;
      const next = { ...prev };
      delete next[exRowId];
      return next;
    });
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
    const prevEx = workout.exercises.find((e) => e.id === exRowId);
    const wasCompleted = prevEx ? isExerciseCompleted(prevEx) : false;
    const nextExercises = workout.exercises.map((ex) => {
      if (ex.id !== exRowId || ex.sets.length <= 1) return ex;
      const filtered = ex.sets
        .filter((s) => s.id !== setId)
        .map((s, idx) => ({ ...s, setIndex: idx }));
      return { ...ex, sets: filtered, updatedAt: now };
    });
    touchWorkout(nextExercises);
    const updatedEx = nextExercises.find((e) => e.id === exRowId);
    const nowCompleted = updatedEx ? isExerciseCompleted(updatedEx) : false;
    if (wasCompleted !== nowCompleted) {
      setExpandedCompleted((prev) => {
        if (!prev[exRowId]) return prev;
        const next = { ...prev };
        delete next[exRowId];
        return next;
      });
      if (!wasCompleted && nowCompleted && autoMinimizeLifts) {
        focusNextExercise(nextExercises, exRowId);
      }
    }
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
      if (holdTimer?.exRowId === swapModal.targetExRowId) {
        holdCueStateRef.current = null;
        setHoldTimer(null);
      }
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
    if (holdTimer?.exRowId === exRowId) {
      holdCueStateRef.current = null;
      setHoldTimer(null);
    }
    const removedEx = workout.exercises.find((e) => e.id === exRowId);
    const filtered = workout.exercises.filter((e) => e.id !== exRowId);
    const removedGroup = removedEx?.supersetGroup ?? null;
    const remainingInGroup = removedGroup
      ? filtered.filter((e) => e.supersetGroup === removedGroup).length
      : 0;
    const next = filtered.map((e, i) => ({
      ...e,
      orderIndex: i,
      supersetGroup:
        removedGroup && remainingInGroup <= 1 && e.supersetGroup === removedGroup
          ? null
          : e.supersetGroup,
    }));
    touchWorkout(next);
  };

  const handleSupersetTap = (exRowId: string) => {
    const target = workout.exercises.find((e) => e.id === exRowId);
    if (!target) return;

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

  const adjustRest = (deltaSec: number) => {
    setRestTimer((prev) => {
      if (!prev) return prev;
      if (prev.endsAtMs !== null) {
        const currentRem = Math.max(0, Math.ceil((prev.endsAtMs - Date.now()) / 1000));
        const nextRem = Math.max(5, currentRem + deltaSec);
        return {
          ...prev,
          endsAtMs: Date.now() + nextRem * 1000,
          pausedRemainingSec: nextRem,
        };
      }
      const nextRem = Math.max(5, prev.pausedRemainingSec + deltaSec);
      return { ...prev, pausedRemainingSec: nextRem };
    });
  };

  const togglePauseRest = () => {
    setRestTimer((prev) => {
      if (!prev) return prev;
      if (prev.endsAtMs !== null) {
        const rem = Math.max(1, Math.ceil((prev.endsAtMs - Date.now()) / 1000));
        return { ...prev, endsAtMs: null, pausedRemainingSec: rem };
      }
      return {
        ...prev,
        endsAtMs: Date.now() + prev.pausedRemainingSec * 1000,
      };
    });
  };

  const nextFocusExId = useMemo(
    () => findNextIncompleteExerciseId(workout.exercises),
    [workout.exercises]
  );
  const hasAnyCompletedExercise = useMemo(
    () => workout.exercises.some((ex) => isExerciseCompleted(ex)),
    [workout.exercises]
  );
  const allExercisesComplete = workout.exercises.length > 0 && nextFocusExId === null;
  const prHighlights = useMemo(() => {
    const out: Array<{ exerciseName: string; summary: string }> = [];
    for (const exRow of workout.exercises) {
      const def = exerciseMap[exRow.exerciseId];
      if (!def) continue;
      for (const s of exRow.sets) {
        if (!s.isWarmup && s.completed && s.isPr) {
          const repLabel = isTimedExercise(def) ? `${s.reps}s` : `${s.reps} reps`;
          const summary =
            s.weight > 0
              ? `${formatWeightDisplay(s.weight, def.loadType, settings.units, def.dumbbellMode)} × ${repLabel}`
              : repLabel;
          out.push({ exerciseName: def.name, summary });
        }
      }
    }
    return out;
  }, [workout.exercises, exerciseMap, settings.units]);
  const muscleImpacts = useMemo(
    () =>
      showFinishModal
        ? calculateWorkoutMuscleImpact(workout, completedWorkouts, customExercises, stravaRuns)
        : [],
    [showFinishModal, workout, completedWorkouts, customExercises, stravaRuns]
  );
  const detailExRow = detailExRowId
    ? workout.exercises.find((e) => e.id === detailExRowId) ?? null
    : null;
  const detailExDef = detailExRow ? exerciseMap[detailExRow.exerciseId] ?? null : null;

  const activeHoldExRow = holdTimer
    ? workout.exercises.find((e) => e.id === holdTimer.exRowId) ?? null
    : null;
  const activeHoldDef = activeHoldExRow ? exerciseMap[activeHoldExRow.exerciseId] : undefined;
  const activeHoldSnapshot = holdTimer
    ? computeHoldTimerSnapshot(holdTimer.startedAtMs, holdTimer.targetSec, nowMs)
    : null;

  return (
    <div className="min-h-screen pb-44">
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
              <div className="text-sm font-bold truncate flex items-center gap-1.5">
                <span className="truncate">{workout.title}</span>
                {wakeLock.active && (
                  <span
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber)] shrink-0"
                    title="Screen Wake Lock active"
                  >
                    <Sun className="h-2.5 w-2.5" />
                    Awake
                  </span>
                )}
              </div>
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

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setConfirmDiscard((prev) => !prev)}
              className="h-10 w-10 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-red-400 flex items-center justify-center transition"
              aria-label="Cancel workout"
              title="Cancel & discard workout"
            >
              <X className="h-4 w-4" />
            </button>
            <button
              onClick={onToggleLockScreenNotifications}
              className={`h-10 w-10 rounded-xl flex items-center justify-center border transition ${
                lockScreenActive
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)]'
              }`}
              aria-label={
                lockScreenActive
                  ? 'Disable lock-screen notifications'
                  : 'Show workout & timer on lock screen'
              }
              title={
                lockScreenActive
                  ? 'Lock-screen timer notifications ON'
                  : 'Show timer on lock screen'
              }
            >
              {lockScreenActive ? (
                <Bell className="h-4 w-4" />
              ) : (
                <BellOff className="h-4 w-4" />
              )}
            </button>
            <button
              onClick={() => setShowFinishModal(true)}
              className="h-10 px-4 rounded-xl bg-[var(--emerald)] text-white font-semibold text-sm active:scale-95 transition shrink-0"
            >
              Finish
            </button>
          </div>
        </div>

        {confirmDiscard && (
          <div className="max-w-xl mx-auto px-4 pb-2.5">
            <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-red-300 font-medium">
                Cancel & discard this workout? Nothing will be saved.
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setConfirmDiscard(false)}
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] font-medium"
                >
                  Keep Going
                </button>
                <button
                  onClick={() => {
                    clearWorkoutNotifications();
                    onDiscardWorkout();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-red-500 text-white font-semibold"
                >
                  Cancel Workout
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="max-w-xl mx-auto px-4 pb-2">
          <div className="h-1 w-full rounded-full bg-[var(--bg-surface)] overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${paceColor}`}
              style={{ width: `${pacePct}%` }}
            />
          </div>
        </div>
      </header>

      {notificationMessage && (
        <div className="max-w-xl mx-auto px-4 pt-3">
          <div className="rounded-xl border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--text-primary)] flex items-center justify-between gap-2">
            <span>{notificationMessage}</span>
            {onDismissNotificationMessage && (
              <button
                type="button"
                onClick={onDismissNotificationMessage}
                className="font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {prBanner && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-[var(--amber)] text-slate-950 font-bold text-xs shadow-lg flex items-center gap-1.5 animate-bounce">
          <Award className="h-4 w-4" />
          NEW PR! {prBanner}
        </div>
      )}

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

      <main className="max-w-xl mx-auto px-4 pt-4 space-y-4">
        {workout.exercises.map((exRow, idx) => {
          const def = exerciseMap[exRow.exerciseId];
          if (!def) return null;

          const pref = preferences[exRow.exerciseId];
          const isPinned = Boolean(pref?.pinned);
          const cueOpen = Boolean(expandedCues[exRow.id]);
          const history = exerciseHistoryMap[exRow.exerciseId] ?? [];
          const lastSession = history[0];
          const isPairingSource = pairingFromId === exRow.id;
          const workingSets = exRow.sets.filter((s) => !s.isWarmup);
          const firstWorkingWeight = workingSets[0]?.weight ?? settings.barbellWeight;
          const isBodyweightPlus = def.loadType === 'bodyweight_plus';
          const isMobilityEx = def.movementPattern === 'mobility';
          const isPtEx = def.movementPattern === 'physical_therapy';
          const poseMedia = getExercisePoseMedia(
            def.id,
            settings.showExerciseImages ?? true
          );
          const dbMode = getDumbbellMode(def);
          const isTimed = isTimedExercise(def);
          const nextUncompletedSet = workingSets.find((s) => !s.completed);
          const holdTargetSec = nextUncompletedSet?.reps || exRow.targetRepMin || 45;
          const isHoldRunning = holdTimer?.exRowId === exRow.id;
          const holdSnapshot = isHoldRunning
            ? computeHoldTimerSnapshot(holdTimer.startedAtMs, holdTimer.targetSec, nowMs)
            : null;
          const isHoldCountdown = holdSnapshot?.phase === 'countdown';
          const holdElapsedSec = holdSnapshot?.elapsedSec ?? 0;
          const completedWorking = workingSets.filter((s) => s.completed);
          const refWeightSet =
            completedWorking[completedWorking.length - 1] ?? workingSets[0];
          const refWeight = refWeightSet?.weight ?? 0;
          const showCopyWeightBtn =
            workingSets.length >= 2 &&
            refWeightSet != null &&
            workingSets.some(
              (s) =>
                !s.completed &&
                s.id !== refWeightSet.id &&
                s.weight !== refWeight
            );

          let workingNumber = 0;
          const isCompleted = isExerciseCompleted(exRow);
          const isMinimized =
            autoMinimizeLifts && isCompleted && !expandedCompleted[exRow.id];
          const isFocusedNext =
            autoMinimizeLifts &&
            !isCompleted &&
            hasAnyCompletedExercise &&
            nextFocusExId === exRow.id;
          const summary = isMinimized
            ? summarizeCompletedExercise(exRow, def, settings.units, isTimed)
            : null;
          const isMobilityRating = isMobilityContext(def, workout.dayKey);
          const ratingOptions = getEffortRatingOptions(isMobilityRating);
          const ratingMeta = getEffortRatingMeta(exRow.effortRating, isMobilityRating);
          const effortLabel = ratingMeta?.label ?? null;

          if (isMinimized && summary) {
            return (
              <section
                key={exRow.id}
                ref={(el) => {
                  exerciseRefs.current[exRow.id] = el;
                }}
                className={`scroll-mt-24 rounded-2xl border bg-[var(--bg-card)]/80 px-3.5 py-2.5 transition ${
                  exRow.supersetGroup
                    ? 'border-l-4 border-l-[var(--blue)] border-[var(--emerald)]/35'
                    : 'border-[var(--emerald)]/35'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedCompleted((prev) => ({ ...prev, [exRow.id]: true }))
                  }
                  aria-expanded={false}
                  className="w-full flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-7 w-7 rounded-lg bg-[var(--emerald)] text-white flex items-center justify-center shrink-0">
                      <Check className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-bold truncate">{def.name}</span>
                        {exRow.supersetGroup && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--blue-soft)] text-[var(--blue)] shrink-0">
                            SS {exRow.supersetGroup}
                          </span>
                        )}
                        {summary.prCount > 0 && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--amber)] text-slate-950 shrink-0">
                            PR
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                        <span className="text-[var(--emerald)] font-semibold">
                          {summary.completedSets}/{summary.totalSets} sets
                        </span>
                        {summary.bestSetLabel && (
                          <>
                            <span>·</span>
                            <span>Top {summary.bestSetLabel}</span>
                          </>
                        )}
                        {effortLabel && (
                          <>
                            <span>·</span>
                            <span>{effortLabel}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-0.5 shrink-0">
                    Expand
                    <ChevronDown className="h-3.5 w-3.5" />
                  </span>
                </button>
                {!exRow.effortRating && (
                  <div className="mt-2 pt-2 border-t border-[var(--border-subtle)]/60 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium text-[var(--text-muted)]">
                      {getEffortPromptLabel(isMobilityRating)}:
                    </span>
                    <div className="flex items-center gap-1">
                      {ratingOptions.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => handleSetEffort(exRow.id, item.key)}
                          className={`h-6 px-2 rounded-md bg-[var(--bg-surface)] text-[10px] font-semibold text-[var(--text-secondary)] transition ${item.hoverClass}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          }

          return (
            <section
              key={exRow.id}
              ref={(el) => {
                exerciseRefs.current[exRow.id] = el;
              }}
              className={`scroll-mt-24 rounded-2xl border bg-[var(--bg-card)] p-4 transition ${
                isFocusedNext
                  ? exRow.supersetGroup
                    ? 'border-l-4 border-l-[var(--blue)] border-[var(--accent)]/50'
                    : 'border-[var(--accent)]/50'
                  : exRow.supersetGroup
                  ? 'border-l-4 border-l-[var(--blue)] border-[var(--border-subtle)]'
                  : 'border-[var(--border-subtle)]'
              } ${supersetFocusId === exRow.id ? 'ring-2 ring-[var(--blue)]/60' : ''}`}
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  {poseMedia && (
                    <button
                      type="button"
                      onClick={() => setDetailExRowId(exRow.id)}
                      className="h-12 w-16 rounded-lg overflow-hidden border border-[var(--border-subtle)] bg-[#F4F6FA] shrink-0 hover:border-[var(--accent)] transition"
                      title={`View ${def.name} reference pose`}
                    >
                      <img
                        src={poseMedia.src}
                        alt={poseMedia.alt}
                        loading="lazy"
                        className="h-full w-full object-cover block"
                      />
                    </button>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      {isFocusedNext && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--accent)] text-white">
                          Up Next
                        </span>
                      )}
                      {exRow.supersetGroup && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--blue-soft)] text-[var(--blue)]">
                          Superset {exRow.supersetGroup}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                          isMobilityEx
                            ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                            : isPtEx
                            ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                            : def.category === 'compound'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {isMobilityEx
                          ? `mobility · ${exRow.targetRepMin}–${exRow.targetRepMax}s · ${formatRest(
                              exRow.restSec
                            )}`
                          : isPtEx
                          ? `PT · ${exRow.targetRepMin}${isTimed ? 's hold' : ' reps'} · ${formatRest(
                              exRow.restSec
                            )}`
                          : `${def.category} · ${exRow.targetRepMin}–${exRow.targetRepMax} reps · ${formatRest(
                              exRow.restSec
                            )}`}
                      </span>
                      {dbMode && (
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber)]">
                          {dbMode === 'single' ? 'Single DB' : 'Each Hand'}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailExRowId(exRow.id)}
                      className="group flex items-center gap-1.5 text-left hover:text-[var(--accent)] transition"
                      title="Inspect form cues & history"
                    >
                      <h3 className="text-base font-bold leading-snug">{def.name}</h3>
                      <Info className="h-3.5 w-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent)] shrink-0" />
                    </button>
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
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isCompleted && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCompleted((prev) => ({ ...prev, [exRow.id]: false }))
                      }
                      className="h-8 px-2 rounded-lg bg-[var(--emerald-soft)] text-[var(--emerald)] text-[11px] font-semibold flex items-center gap-0.5"
                      aria-label="Minimize completed exercise"
                      title="Minimize completed lift"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => handleMoveExercise(idx, -1)}
                    disabled={idx === 0}
                    className="h-8 w-7 rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] flex items-center justify-center disabled:opacity-30"
                    aria-label="Move exercise up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => handleMoveExercise(idx, 1)}
                    disabled={idx === workout.exercises.length - 1}
                    className="h-8 w-7 rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] flex items-center justify-center disabled:opacity-30"
                    aria-label="Move exercise down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      onUpdatePreference(exRow.exerciseId, { pinned: !isPinned })
                    }
                    className={`h-8 w-8 rounded-lg flex items-center justify-center transition ${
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
              </div>

              <div className="flex flex-wrap items-center gap-1.5 mb-3">
                {def.loadType === 'barbell' && (
                  <button
                    onClick={() =>
                      setPlateModal({
                        exId: exRow.id,
                        weight: nextUncompletedSet?.weight ?? firstWorkingWeight,
                      })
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

              {cueOpen && (
                <div className="mb-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3 space-y-2.5">
                  {poseMedia && (
                    <figure className="rounded-lg overflow-hidden border border-[var(--border-subtle)] bg-[#F4F6FA]">
                      <img
                        src={poseMedia.src}
                        alt={poseMedia.alt}
                        loading="lazy"
                        className="w-full aspect-[3/2] object-cover block"
                      />
                    </figure>
                  )}
                  <p className="text-xs text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">Form cue: </span>
                    {def.formCue}
                  </p>
                  <input
                    type="text"
                    value={noteDrafts[exRow.exerciseId] ?? pref?.personalNote ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNoteDrafts((prev) => ({ ...prev, [exRow.exerciseId]: val }));
                      const existingTimer = noteDebounceTimersRef.current[exRow.exerciseId];
                      if (existingTimer) window.clearTimeout(existingTimer);
                      noteDebounceTimersRef.current[exRow.exerciseId] = window.setTimeout(() => {
                        delete noteDebounceTimersRef.current[exRow.exerciseId];
                        onUpdatePreference(exRow.exerciseId, { personalNote: val });
                      }, 400);
                    }}
                    onBlur={(e) => {
                      const existingTimer = noteDebounceTimersRef.current[exRow.exerciseId];
                      if (existingTimer) {
                        window.clearTimeout(existingTimer);
                        delete noteDebounceTimersRef.current[exRow.exerciseId];
                      }
                      if (e.target.value !== (pref?.personalNote ?? '')) {
                        onUpdatePreference(exRow.exerciseId, { personalNote: e.target.value });
                      }
                    }}
                    placeholder="Personal note (e.g. rack pin #7, bench 30°...)"
                    className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}

              {isTimed && (
                <div
                  className={`mb-3 rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition ${
                    isHoldCountdown
                      ? 'border-[var(--amber)]/50 bg-[var(--amber-soft)]/25'
                      : 'bg-[var(--bg-input)] border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs tabular-nums min-w-0">
                    <Timer
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isHoldRunning
                          ? isHoldCountdown
                            ? 'text-[var(--amber)] animate-pulse'
                            : holdElapsedSec >= holdTimer.targetSec
                            ? 'text-[var(--emerald)]'
                            : 'text-[var(--accent)] animate-pulse'
                          : 'text-[var(--text-muted)]'
                      }`}
                    />
                    {isHoldRunning && holdSnapshot ? (
                      isHoldCountdown ? (
                        <span className="font-semibold text-[var(--text-primary)]">
                          Get ready…{' '}
                          <span className="font-extrabold text-[var(--amber)]">
                            {holdSnapshot.countdownRemainingSec}
                          </span>{' '}
                          <span className="text-[var(--text-muted)] font-normal">
                            / {holdTimer.targetSec}s target
                          </span>
                        </span>
                      ) : (
                        <span className="font-bold">
                          {formatRest(holdElapsedSec)}{' '}
                          <span className="text-[var(--text-muted)] font-normal">
                            / {holdTimer.targetSec}s target · see timer below
                          </span>
                        </span>
                      )
                    ) : (
                      <span className="text-[var(--text-secondary)] truncate">
                        Hold timer · target {holdTargetSec}s
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isHoldRunning ? (
                      isHoldCountdown ? (
                        <>
                          <button
                            onClick={handleSkipHoldCountdown}
                            className="h-7 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1 active:scale-95"
                          >
                            <Play className="h-2.5 w-2.5 fill-current" />
                            Start Now
                          </button>
                          <button
                            onClick={handleCancelHoldTimer}
                            className="h-7 px-2 rounded-lg bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={handleStopAndLogHoldTimer}
                            className="h-7 px-2.5 rounded-lg bg-[var(--emerald)] text-white text-[11px] font-bold flex items-center gap-1 active:scale-95"
                          >
                            <Square className="h-2.5 w-2.5 fill-current" />
                            Log {Math.max(1, holdElapsedSec)}s
                          </button>
                          <button
                            onClick={handleCancelHoldTimer}
                            className="h-7 px-2 rounded-lg bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]"
                          >
                            Cancel
                          </button>
                        </>
                      )
                    ) : (
                      <button
                        onClick={() => handleStartHoldTimer(exRow.id, holdTargetSec)}
                        className="h-7 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1 active:scale-95"
                      >
                        <Play className="h-2.5 w-2.5 fill-current" />
                        Start Hold
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-[36px_1fr_82px_60px_48px] gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] px-1 mb-1.5">
                <div>Set</div>
                <div>Previous</div>
                <div className="text-center">
                  {isBodyweightPlus
                    ? `+${settings.units}`
                    : dbMode === 'single'
                    ? `${settings.units} (1 DB)`
                    : dbMode === 'each'
                    ? `${settings.units} (ea)`
                    : settings.units}
                </div>
                <div className="text-center">{isTimed ? 'Sec' : 'Reps'}</div>
                <div className="text-center">Done</div>
              </div>

              <div className="space-y-2">
                {exRow.sets.map((set) => {
                  const displayLabel = set.isWarmup ? 'W' : String(++workingNumber);
                  const prevSet = !set.isWarmup
                    ? lastSession?.workingSets[workingNumber - 1]
                    : undefined;

                  return (
                    <div
                      key={set.id}
                      className={`grid grid-cols-[36px_1fr_82px_60px_48px] gap-2 items-center rounded-xl p-1 transition ${
                        set.completed
                          ? 'bg-[var(--emerald-soft)]/70'
                          : set.isWarmup
                          ? 'bg-[var(--bg-input)]/70'
                          : 'bg-[var(--bg-surface)]/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (exRow.sets.length <= 1) return;
                          const setKey = `${exRow.id}:${set.id}`;
                          if (confirmDeleteSetKey === setKey) {
                            setConfirmDeleteSetKey(null);
                            if (deleteSetTimerRef.current !== null) {
                              window.clearTimeout(deleteSetTimerRef.current);
                              deleteSetTimerRef.current = null;
                            }
                            handleDeleteSet(exRow.id, set.id);
                          } else {
                            setConfirmDeleteSetKey(setKey);
                            if (deleteSetTimerRef.current !== null) {
                              window.clearTimeout(deleteSetTimerRef.current);
                            }
                            deleteSetTimerRef.current = window.setTimeout(() => {
                              setConfirmDeleteSetKey((prev) => (prev === setKey ? null : prev));
                              deleteSetTimerRef.current = null;
                            }, 3000);
                          }
                        }}
                        aria-label={
                          exRow.sets.length <= 1
                            ? `Set ${displayLabel}`
                            : confirmDeleteSetKey === `${exRow.id}:${set.id}`
                            ? `Confirm delete set ${displayLabel}`
                            : `Set ${displayLabel} (tap twice to remove)`
                        }
                        title={
                          exRow.sets.length <= 1
                            ? `Set ${displayLabel}`
                            : confirmDeleteSetKey === `${exRow.id}:${set.id}`
                            ? 'Tap again to remove this set'
                            : 'Tap twice to remove set'
                        }
                        className={`h-9 w-9 rounded-lg font-bold text-xs tabular-nums flex items-center justify-center transition ${
                          confirmDeleteSetKey === `${exRow.id}:${set.id}`
                            ? 'bg-red-500 text-white'
                            : set.isWarmup
                            ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                            : set.completed
                            ? 'bg-[var(--emerald)] text-white'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {confirmDeleteSetKey === `${exRow.id}:${set.id}` ? '×' : displayLabel}
                      </button>

                      <div className="text-xs tabular-nums text-[var(--text-secondary)] truncate pl-1">
                        {set.isWarmup ? (
                          <span className="text-[var(--amber)]">Warmup</span>
                        ) : prevSet ? (
                          set.completed ? (
                            <span>
                              {isBodyweightPlus
                                ? prevSet.weight > 0
                                  ? `BW+${prevSet.weight}`
                                  : 'BW'
                                : dbMode === 'each'
                                ? `${prevSet.weight} ea`
                                : prevSet.weight}{' '}
                              × {prevSet.reps}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                triggerSetCheckHaptic();
                                handleSetChange(exRow.id, set.id, {
                                  weight: prevSet.weight,
                                  reps: prevSet.reps,
                                });
                              }}
                              title="Tap to match previous set"
                              className="text-left hover:text-[var(--accent)] active:scale-95 transition underline decoration-dotted underline-offset-2"
                            >
                              {isBodyweightPlus
                                ? prevSet.weight > 0
                                  ? `BW+${prevSet.weight}`
                                  : 'BW'
                                : dbMode === 'each'
                                ? `${prevSet.weight} ea`
                                : prevSet.weight}{' '}
                              × {prevSet.reps}
                            </button>
                          )
                        ) : (
                          '—'
                        )}
                        {set.isPr && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--amber)] text-slate-950 font-bold text-[10px]">
                            PR
                          </span>
                        )}
                      </div>

                      <div className="relative flex items-center">
                        {isBodyweightPlus && (
                          <span className="absolute left-1.5 text-[9px] font-bold text-[var(--text-muted)] pointer-events-none">
                            BW+
                          </span>
                        )}
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          aria-label={`${def.name} set ${displayLabel} weight`}
                          value={
                            weightDrafts[set.id] !== undefined
                              ? weightDrafts[set.id]
                              : set.weight === 0
                              ? ''
                              : set.weight
                          }
                          placeholder="0"
                          onChange={(e) => {
                            const raw = e.target.value;
                            setWeightDrafts((prev) => ({ ...prev, [set.id]: raw }));
                            const parsed = raw === '' ? 0 : Math.max(0, Number(raw));
                            if (Number.isFinite(parsed)) {
                              handleSetChange(exRow.id, set.id, { weight: parsed });
                            }
                          }}
                          onBlur={() =>
                            setWeightDrafts((prev) => {
                              if (!(set.id in prev)) return prev;
                              const next = { ...prev };
                              delete next[set.id];
                              return next;
                            })
                          }
                          className={`h-11 w-full rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center text-sm font-semibold tabular-nums focus:outline-none focus:border-[var(--accent)] ${
                            isBodyweightPlus ? 'pl-6 pr-1' : ''
                          }`}
                        />
                      </div>

                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        aria-label={`${def.name} set ${displayLabel} ${isTimed ? 'seconds' : 'reps'}`}
                        value={set.reps === 0 ? '' : set.reps}
                        placeholder="0"
                        onChange={(e) =>
                          handleSetChange(exRow.id, set.id, {
                            reps:
                              e.target.value === ''
                                ? 0
                                : Math.max(0, Math.round(Number(e.target.value) || 0)),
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

              <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => handleAddSet(exRow.id)}
                    className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1 active:scale-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Set
                  </button>
                  {showCopyWeightBtn && (
                    <button
                      onClick={() => handleCopyWeightToRemaining(exRow.id, refWeight)}
                      className="h-8 px-2.5 rounded-lg bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)] flex items-center gap-1 active:scale-95 tabular-nums"
                    >
                      <Copy className="h-3 w-3" />
                      {formatWeightDisplay(
                        refWeight,
                        def.loadType,
                        settings.units,
                        def.dumbbellMode
                      )}{' '}
                      → rest
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-[var(--text-muted)] mr-1">
                    {getEffortPromptLabel(isMobilityRating)}:
                  </span>
                  {ratingOptions.map((item) => {
                    const active = exRow.effortRating === item.key;
                    return (
                      <button
                        key={item.key}
                        onClick={() => handleSetEffort(exRow.id, item.key)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition ${
                          active
                            ? item.activeClass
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

        <div className="space-y-3 pt-1">
          {allExercisesComplete && (
            <button
              type="button"
              onClick={() => setShowFinishModal(true)}
              className="w-full h-12 rounded-2xl bg-[var(--emerald)] text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 active:scale-[0.99] transition"
            >
              <Check className="h-4 w-4" />
              All Sets Complete — Finish Workout
            </button>
          )}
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
                  onClick={() => {
                    clearWorkoutNotifications();
                    onDiscardWorkout();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-red-500 text-white font-semibold"
                >
                  Discard
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Floating Timed Hold Timer Dock */}
      {holdTimer && activeHoldSnapshot && (
        <div
          role="region"
          aria-label="Active hold timer"
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md rounded-2xl border bg-[var(--bg-card)]/95 backdrop-blur-md p-3.5 shadow-2xl ${
            activeHoldSnapshot.phase === 'countdown'
              ? 'border-[var(--amber)]/50'
              : activeHoldSnapshot.phase === 'target_reached'
              ? 'border-[var(--emerald)]/50'
              : 'border-[var(--accent)]/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <Timer
                className={`h-4 w-4 shrink-0 ${
                  activeHoldSnapshot.phase === 'countdown'
                    ? 'text-[var(--amber)] animate-pulse'
                    : activeHoldSnapshot.phase === 'target_reached'
                    ? 'text-[var(--emerald)]'
                    : 'text-[var(--accent)] animate-pulse'
                }`}
              />
              <span className="text-xs font-semibold text-[var(--text-secondary)] truncate">
                Hold · {activeHoldDef?.name ?? 'Timed Hold'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  activeHoldSnapshot.phase === 'countdown'
                    ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                    : activeHoldSnapshot.phase === 'target_reached'
                    ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                    : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                }`}
              >
                {activeHoldSnapshot.phase === 'countdown'
                  ? 'Get Ready'
                  : activeHoldSnapshot.phase === 'target_reached'
                  ? 'Target Hit!'
                  : `Target ${holdTimer.targetSec}s`}
              </span>
              <button
                type="button"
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
          </div>

          <div className="flex items-baseline justify-between gap-2 mb-3">
            {activeHoldSnapshot.phase === 'countdown' ? (
              <div className="text-3xl font-extrabold tabular-nums text-[var(--amber)]">
                Get ready… {activeHoldSnapshot.countdownRemainingSec}
              </div>
            ) : (
              <div
                className={`text-3xl font-extrabold tabular-nums ${
                  activeHoldSnapshot.phase === 'target_reached'
                    ? 'text-[var(--emerald)]'
                    : 'text-[var(--accent)]'
                }`}
              >
                {formatRest(activeHoldSnapshot.elapsedSec)}
              </div>
            )}
            <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
              / {holdTimer.targetSec}s target
            </span>
          </div>

          <div className="flex items-center gap-2">
            {activeHoldSnapshot.phase === 'countdown' ? (
              <>
                <button
                  type="button"
                  onClick={handleSkipHoldCountdown}
                  className="flex-1 h-12 rounded-xl bg-[var(--accent)] text-white text-sm font-bold flex items-center justify-center gap-1.5 shadow-lg active:scale-[0.98] transition"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Start Now
                </button>
                <button
                  type="button"
                  onClick={handleCancelHoldTimer}
                  className="h-12 px-4 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleStopAndLogHoldTimer}
                  className={`flex-1 h-14 rounded-xl text-base font-extrabold text-white flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition ${
                    activeHoldSnapshot.phase === 'target_reached'
                      ? 'bg-[var(--emerald)]'
                      : 'bg-[var(--accent)]'
                  }`}
                >
                  <Square className="h-4 w-4 fill-current" />
                  Stop &amp; Log {Math.max(1, activeHoldSnapshot.elapsedSec)}s
                </button>
                <button
                  type="button"
                  onClick={handleCancelHoldTimer}
                  className="h-14 px-4 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Cancel
                </button>
              </>
            )}
          </div>

          <div className="mt-2.5 h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${
                activeHoldSnapshot.phase === 'countdown'
                  ? 'bg-[var(--amber)]'
                  : activeHoldSnapshot.phase === 'target_reached'
                  ? 'bg-[var(--emerald)]'
                  : 'bg-[var(--accent)]'
              }`}
              style={{
                width: `${
                  activeHoldSnapshot.phase === 'countdown'
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          ((HOLD_COUNTDOWN_SEC - activeHoldSnapshot.countdownRemainingSec) /
                            HOLD_COUNTDOWN_SEC) *
                            100
                        )
                      )
                    : Math.min(
                        100,
                        Math.max(
                          0,
                          (activeHoldSnapshot.elapsedSec / Math.max(1, holdTimer.targetSec)) * 100
                        )
                      )
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Wall-Clock Floating Rest Timer Dock */}
      {restTimer && !holdTimer && (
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
              {formatRest(restRemainingSec)}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => adjustRest(-30)}
                className="h-9 px-2.5 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold tabular-nums"
              >
                -30s
              </button>
              <button
                onClick={() => adjustRest(30)}
                className="h-9 px-2.5 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold tabular-nums"
              >
                +30s
              </button>
              <button
                onClick={togglePauseRest}
                className="h-9 w-9 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center"
                aria-label={restTimer.endsAtMs !== null ? 'Pause timer' : 'Resume timer'}
              >
                {restTimer.endsAtMs !== null ? (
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
              className="h-full bg-[var(--accent)] transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(0, (restRemainingSec / Math.max(1, restTimer.totalSec)) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {!restTimer && !holdTimer && (
        <button
          onClick={() => {
            const currentNow = Date.now();
            setNowMs(currentNow);
            setRestTimer({
              exerciseName: 'Manual Rest',
              totalSec: settings.compoundRestSec,
              endsAtMs: currentNow + settings.compoundRestSec * 1000,
              pausedRemainingSec: settings.compoundRestSec,
            });
          }}
          className="fixed bottom-5 right-5 z-30 h-12 px-4 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] shadow-lg flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]"
        >
          <Timer className="h-3.5 w-3.5 text-[var(--accent)]" />
          Rest Timer
        </button>
      )}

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
          customExercises={customExercises}
          onSelect={handleSwapOrAdd}
          onCreateCustom={() => setShowCustomModal(true)}
          onClose={() => setSwapModal(null)}
        />
      )}

      {showCustomModal && (
        <CustomExerciseModal
          showRunnerOption={settings.runnerFeaturesEnabled}
          onSave={(newEx) => {
            onSaveCustomExercise(newEx);
            setShowCustomModal(false);
            if (swapModal) {
              handleSwapOrAdd(newEx);
            }
          }}
          onClose={() => setShowCustomModal(false)}
        />
      )}

      {showFinishModal && (
        <CooldownModal
          title={workout.title}
          durationSec={elapsedSec}
          totalVolume={stats.totalVolume}
          completedSets={stats.completedSets}
          prCount={stats.prCount}
          prHighlights={prHighlights}
          muscleImpacts={muscleImpacts}
          units={settings.units}
          initialNotes={workout.notes}
          initialSessionRpe={workout.sessionRpe ?? null}
          initialPainScore={workout.painScore ?? null}
          isMobilitySession={workout.dayKey === 'mobility'}
          isPtSession={workout.dayKey === PT_DAY_KEY}
          soundEnabled={settings.soundEnabled}
          onCancel={() => setShowFinishModal(false)}
          onDiscardWorkout={() => {
            clearWorkoutNotifications();
            onDiscardWorkout();
          }}
          onConfirmSave={(notes, cooldownCompleted, sessionRpe, painScore) => {
            clearWorkoutNotifications();
            const now = new Date().toISOString();
            onFinishWorkout({
              ...workout,
              notes,
              cooldownCompleted,
              sessionRpe,
              painScore,
              completedAt: now,
              durationSec: elapsedSec,
              totalVolume: stats.totalVolume,
              updatedAt: now,
            });
          }}
        />
      )}

      {detailExRow && detailExDef && (
        <LiftDetailModal
          exercise={detailExDef}
          workoutExercise={detailExRow}
          settings={settings}
          completedWorkouts={completedWorkouts}
          preference={preferences[detailExRow.exerciseId]}
          onUpdatePreference={onUpdatePreference}
          onSwap={() => {
            const targetId = detailExRow.id;
            setDetailExRowId(null);
            setSwapModal({ mode: 'swap', targetExRowId: targetId });
          }}
          onClose={() => setDetailExRowId(null)}
        />
      )}
    </div>
  );
}
