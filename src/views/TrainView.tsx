import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeftRight,
  Building2,
  Dumbbell,
  GripVertical,
  Link2,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { buildExerciseMap } from '../data/exercises';
import {
  formatGymProfileLabel,
  MOBILITY_DAY_DEF,
  MOBILITY_DAY_KEY,
  MUSCLE_LABELS,
  SPLITS,
} from '../data/splits';
import { calculateMuscleFreshness, recommendNextDay } from '../engine/freshness';
import {
  buildWorkoutExercise,
  generateWorkout,
  reorderWorkoutExercises,
} from '../engine/generator';
import { formatWeightDisplay } from '../engine/progression';
import { computeHybridLookahead, toLocalDateString } from '../engine/hybridPlan';
import { computeRunningLegFatigue } from '../engine/strava';
import { triggerHaptic } from '../lib/audio';
import { formatRest } from '../lib/format';
import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  ExercisePreference,
  GymProfileId,
  MuscleGroup,
  StravaRunSummary,
  TrainingModifier,
  UserSettings,
  Workout,
} from '../types/workout';
import { CustomExerciseModal } from '../components/CustomExerciseModal';
import { MuscleMapSvg } from '../components/MuscleMapSvg';
import { SwapExerciseModal } from '../components/SwapExerciseModal';

interface Props {
  settings: UserSettings;
  completedWorkouts: Workout[];
  plannedWorkouts: PlannedWorkout[];
  preferences: Record<string, ExercisePreference>;
  customExercises: ExerciseDef[];
  stravaRuns: StravaRunSummary[];
  customMuscles: MuscleGroup[];
  requestedDayKey?: string | null;
  onConsumeRequestedDay?: () => void;
  onChangeCustomMuscles: (muscles: MuscleGroup[]) => void;
  onQuickSwitchGym: (profile: Exclude<GymProfileId, 'custom'>) => void;
  onChangeModifier: (modifier: TrainingModifier) => void;
  onUpdatePreference: (exerciseId: string, patch: Partial<ExercisePreference>) => void;
  onSaveCustomExercise: (exercise: ExerciseDef) => void;
  onStartWorkout: (workout: Workout) => void;
}

const ALL_MUSCLES = Object.keys(MUSCLE_LABELS) as MuscleGroup[];

const MODIFIERS: Array<{ id: TrainingModifier; label: string; hint: string }> = [
  { id: 'normal', label: 'Normal', hint: '' },
  {
    id: 'pre_long_run',
    label: 'Pre-Long-Run',
    hint: '2 sets on legs, low-DOMS concentric lifts & -7.5% lower load',
  },
  {
    id: 'deload',
    label: 'Deload',
    hint: 'Recovery week: 2 sets per lift & -15% working weight across all lifts',
  },
];

export function TrainView({
  settings,
  completedWorkouts,
  plannedWorkouts,
  preferences,
  customExercises,
  stravaRuns,
  customMuscles,
  requestedDayKey,
  onConsumeRequestedDay,
  onChangeCustomMuscles,
  onQuickSwitchGym,
  onChangeModifier,
  onUpdatePreference,
  onSaveCustomExercise,
  onStartWorkout,
}: Props) {
  const split = SPLITS[settings.activeSplit];
  const exerciseMap = useMemo(
    () => buildExerciseMap(customExercises),
    [customExercises]
  );
  const recommendedDay = useMemo(
    () =>
      recommendNextDay(
        settings.activeSplit,
        completedWorkouts,
        Date.now(),
        customExercises,
        stravaRuns
      ),
    [settings.activeSplit, completedWorkouts, customExercises, stravaRuns]
  );

  const runningLoad = useMemo(
    () => computeRunningLegFatigue(stravaRuns),
    [stravaRuns]
  );

  const todayDateStr = toLocalDateString();
  const hybridLookahead = useMemo(
    () =>
      settings.runnerFeaturesEnabled
        ? computeHybridLookahead(plannedWorkouts, todayDateStr)
        : {
            mode: 'none' as const,
            recommendedModifier: null,
            event: null,
            daysUntil: null,
            reason: null,
          },
    [settings.runnerFeaturesEnabled, plannedWorkouts, todayDateStr]
  );

  const [taperOverrideDate, setTaperOverrideDate] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(recommendedDay.key);

  useEffect(() => {
    if (!requestedDayKey) return;
    if (
      requestedDayKey === MOBILITY_DAY_KEY ||
      split.days.some((d) => d.key === requestedDayKey)
    ) {
      setEditedPreview(null);
      setSelectedDayKey(requestedDayKey);
    }
    onConsumeRequestedDay?.();
  }, [requestedDayKey, split.days, onConsumeRequestedDay]);
  const [variationSeed, setVariationSeed] = useState(0);
  const [editedPreview, setEditedPreview] = useState<Workout | null>(null);
  const [readinessView, setReadinessView] = useState<'bars' | 'map'>('bars');
  const [swapModal, setSwapModal] = useState<{ mode: 'swap' | 'add'; targetExRowId?: string } | null>(
    null
  );
  const [showCustomModal, setShowCustomModal] = useState(false);

  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const renderedOffsetYRef = useRef(0);
  renderedOffsetYRef.current = dragId ? dragOffsetY : 0;

  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const previewWorkoutRef = useRef<Workout>(null as unknown as Workout);

  const gestureRef = useRef<{
    holdTimer: number | null;
    pendingId: string | null;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastClientY: number;
    activeId: string | null;
    grabOffsetY: number;
    cardHeight: number;
    lastSwapAt: number;
  }>({
    holdTimer: null,
    pendingId: null,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastClientY: 0,
    activeId: null,
    grabOffsetY: 0,
    cardHeight: 72,
    lastSwapAt: 0,
  });

  const activeDay =
    selectedDayKey === MOBILITY_DAY_KEY
      ? MOBILITY_DAY_DEF
      : split.days.find((d) => d.key === selectedDayKey) ?? recommendedDay;
  const isMobilityDay = activeDay.key === MOBILITY_DAY_KEY;

  const freshness = useMemo(
    () => calculateMuscleFreshness(completedWorkouts, Date.now(), customExercises, stravaRuns),
    [completedWorkouts, customExercises, stravaRuns]
  );

  const visibleModifiers = settings.runnerFeaturesEnabled
    ? MODIFIERS
    : MODIFIERS.filter((m) => m.id !== 'pre_long_run');
  const taperAutoDeloadActive =
    settings.runnerFeaturesEnabled &&
    hybridLookahead.mode === 'auto_deload' &&
    taperOverrideDate !== todayDateStr;
  const effectiveModifier: TrainingModifier =
    !settings.runnerFeaturesEnabled && settings.trainingModifier === 'pre_long_run'
      ? 'normal'
      : taperAutoDeloadActive && settings.trainingModifier === 'normal'
      ? 'deload'
      : settings.trainingModifier;
  const effectiveSettings = useMemo(
    () =>
      effectiveModifier === settings.trainingModifier
        ? settings
        : { ...settings, trainingModifier: effectiveModifier },
    [settings, effectiveModifier]
  );
  const activeModifierMeta = visibleModifiers.find((m) => m.id === effectiveModifier);

  const generatedWorkout = useMemo(() => {
    return generateWorkout({
      splitId: settings.activeSplit,
      dayKey: activeDay.key,
      customMuscles,
      settings: effectiveSettings,
      completedWorkouts,
      preferences,
      customExercises,
      variationSeed,
    });
  }, [
    settings.activeSplit,
    effectiveSettings,
    activeDay.key,
    customMuscles,
    completedWorkouts,
    preferences,
    customExercises,
    variationSeed,
  ]);

  const previewWorkout = editedPreview ?? generatedWorkout;
  previewWorkoutRef.current = previewWorkout;

  const handleRegenerate = () => {
    setEditedPreview(null);
    setVariationSeed((s) => s + 1);
  };

  const handleSelectDay = (dayKey: string) => {
    setEditedPreview(null);
    setSelectedDayKey(dayKey);
  };

  const toggleCustomMuscle = (muscle: MuscleGroup) => {
    setEditedPreview(null);
    if (customMuscles.includes(muscle)) {
      if (customMuscles.length <= 1) return;
      onChangeCustomMuscles(customMuscles.filter((m) => m !== muscle));
    } else {
      onChangeCustomMuscles([...customMuscles, muscle]);
    }
  };

  const reorderByIndex = useCallback((fromIndex: number, toIndex: number) => {
    const base = previewWorkoutRef.current;
    const nextExercises = reorderWorkoutExercises(base.exercises, fromIndex, toIndex);
    if (nextExercises === base.exercises) return false;
    setEditedPreview({
      ...base,
      exercises: nextExercises,
    });
    return true;
  }, []);

  const syncDraggedOffset = useCallback((id: string, clientY: number) => {
    const el = itemRefs.current.get(id);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const untransformedTop = rect.top - renderedOffsetYRef.current;
    const nextOffset = clientY - gestureRef.current.grabOffsetY - untransformedTop;
    renderedOffsetYRef.current = nextOffset;
    setDragOffsetY(nextOffset);
  }, []);

  const endDrag = useCallback(() => {
    const g = gestureRef.current;
    if (g.holdTimer !== null) {
      window.clearTimeout(g.holdTimer);
      g.holdTimer = null;
    }
    g.pendingId = null;
    g.pointerId = null;
    if (g.activeId) {
      g.activeId = null;
      renderedOffsetYRef.current = 0;
      setDragId(null);
      setDragOffsetY(0);
    }
  }, []);

  const activateDrag = useCallback((id: string, clientY: number) => {
    const el = itemRefs.current.get(id);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const g = gestureRef.current;
    g.holdTimer = null;
    g.pendingId = null;
    g.activeId = id;
    g.grabOffsetY = clientY - rect.top;
    g.cardHeight = rect.height;
    g.lastClientY = clientY;
    renderedOffsetYRef.current = 0;
    triggerHaptic(30);
    setDragId(id);
    setDragOffsetY(0);
  }, []);

  // Keep dragged card glued under the pointer right after DOM swaps
  useLayoutEffect(() => {
    if (!dragId) return;
    syncDraggedOffset(dragId, gestureRef.current.lastClientY);
  }, [dragId, previewWorkout.exercises, syncDraggedOffset]);

  // Global pointer & touch-scroll lock listeners during hold/drag
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (g.pointerId !== null && e.pointerId !== g.pointerId) return;

      if (g.pendingId && !g.activeId) {
        const dx = Math.abs(e.clientX - g.startX);
        const dy = Math.abs(e.clientY - g.startY);
        if (dx > 10 || dy > 10) {
          endDrag();
        }
        return;
      }

      if (!g.activeId) return;
      g.lastClientY = e.clientY;
      syncDraggedOffset(g.activeId, e.clientY);

      if (e.clientY < 90) {
        window.scrollBy(0, -10);
      } else if (e.clientY > window.innerHeight - 110) {
        window.scrollBy(0, 10);
      }

      const now = Date.now();
      if (now - g.lastSwapAt < 70) return;

      const exercises = previewWorkoutRef.current.exercises;
      const activeIdx = exercises.findIndex((ex) => ex.id === g.activeId);
      if (activeIdx === -1) return;

      const dragCenterY = e.clientY - g.grabOffsetY + g.cardHeight / 2;

      if (activeIdx > 0) {
        const prevEl = itemRefs.current.get(exercises[activeIdx - 1].id);
        if (prevEl) {
          const prevRect = prevEl.getBoundingClientRect();
          if (dragCenterY < prevRect.top + prevRect.height * 0.52) {
            if (reorderByIndex(activeIdx, activeIdx - 1)) {
              g.lastSwapAt = now;
              triggerHaptic(12);
              return;
            }
          }
        }
      }

      if (activeIdx < exercises.length - 1) {
        const nextEl = itemRefs.current.get(exercises[activeIdx + 1].id);
        if (nextEl) {
          const nextRect = nextEl.getBoundingClientRect();
          if (dragCenterY > nextRect.top + nextRect.height * 0.48) {
            if (reorderByIndex(activeIdx, activeIdx + 1)) {
              g.lastSwapAt = now;
              triggerHaptic(12);
            }
          }
        }
      }
    };

    const onPointerUpOrCancel = () => {
      endDrag();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (gestureRef.current.activeId && e.cancelable) {
        e.preventDefault();
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUpOrCancel);
    window.addEventListener('pointercancel', onPointerUpOrCancel);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, [endDrag, reorderByIndex, syncDraggedOffset]);

  const startCardHold = (exId: string, e: ReactPointerEvent, immediate: boolean) => {
    if (previewWorkout.exercises.length <= 1) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!immediate && (e.target as HTMLElement | null)?.closest('button')) return;

    const g = gestureRef.current;
    endDrag();
    g.pointerId = e.pointerId;
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.lastClientY = e.clientY;

    if (immediate) {
      e.stopPropagation();
      activateDrag(exId, e.clientY);
      return;
    }

    g.pendingId = exId;
    g.holdTimer = window.setTimeout(() => {
      activateDrag(exId, g.lastClientY);
    }, 260);
  };

  const handleGripKeyDown = (idx: number, e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowUp' && idx > 0) {
      e.preventDefault();
      reorderByIndex(idx, idx - 1);
    } else if (
      e.key === 'ArrowDown' &&
      idx < previewWorkout.exercises.length - 1
    ) {
      e.preventDefault();
      reorderByIndex(idx, idx + 1);
    }
  };

  const handleSwapOrAdd = (selected: ExerciseDef) => {
    if (!swapModal) return;
    const base = previewWorkout;

    if (swapModal.mode === 'swap' && swapModal.targetExRowId) {
      const idx = base.exercises.findIndex((e) => e.id === swapModal.targetExRowId);
      if (idx === -1) return;
      const replacement = buildWorkoutExercise(
        selected,
        idx,
        completedWorkouts,
        effectiveSettings,
        idx === 0
      );
      replacement.supersetGroup = base.exercises[idx].supersetGroup;
      const next = [...base.exercises];
      next[idx] = replacement;
      setEditedPreview({ ...base, exercises: next });
    } else {
      const added = buildWorkoutExercise(
        selected,
        base.exercises.length,
        completedWorkouts,
        effectiveSettings,
        false
      );
      setEditedPreview({ ...base, exercises: [...base.exercises, added] });
    }
    setSwapModal(null);
  };

  const handleRemovePreviewEx = (exRowId: string) => {
    if (previewWorkout.exercises.length <= 1) return;
    setEditedPreview({
      ...previewWorkout,
      exercises: previewWorkout.exercises
        .filter((e) => e.id !== exRowId)
        .map((e, i) => ({ ...e, orderIndex: i })),
    });
  };

  const targetMuscles =
    settings.activeSplit === 'custom' ? customMuscles : activeDay.targetMuscles;

  return (
    <div className="space-y-4 pb-28">
      {/* Split, Modifier & Quick Gym Switcher */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              {split.shortName}
            </div>
            <h2 className="text-lg font-bold leading-tight mt-0.5">
              {activeDay.key === recommendedDay.key ? 'Next Up: ' : ''}
              {previewWorkout.title}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {activeDay.description}
            </p>
          </div>

          <button
            onClick={() =>
              onQuickSwitchGym(
                settings.activeGymProfile === 'school'
                  ? 'commercial'
                  : settings.activeGymProfile === 'commercial'
                  ? 'home'
                  : 'school'
              )
            }
            className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1.5 shrink-0 active:scale-95 transition"
            title="Switch Gym Equipment Profile"
          >
            <Building2 className="h-3.5 w-3.5 text-[var(--accent)]" />
            {formatGymProfileLabel(settings.activeGymProfile)}
          </button>
        </div>

        {/* Day Selector Pills (Split Days + Optional Mobility Routine) */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {split.days.map((d) => {
            const active = d.key === activeDay.key;
            const isRec = d.key === recommendedDay.key;
            return (
              <button
                key={d.key}
                onClick={() => handleSelectDay(d.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 border transition flex items-center gap-1.5 ${
                  active
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                    : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)]'
                }`}
              >
                {d.shortLabel}
                {isRec && !active && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--emerald)]" />
                )}
              </button>
            );
          })}
          <button
            onClick={() => handleSelectDay(MOBILITY_DAY_KEY)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 border transition flex items-center gap-1.5 ${
              isMobilityDay
                ? 'bg-[var(--emerald)] border-[var(--emerald)] text-white'
                : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)]'
            }`}
          >
            {MOBILITY_DAY_DEF.shortLabel}
          </button>
        </div>

        {/* Hybrid Upcoming Run / Race Lookahead Banner */}
        {settings.runnerFeaturesEnabled && hybridLookahead.mode !== 'none' && hybridLookahead.reason && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]">
            <div className="text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--accent)]">Hybrid Plan:</span>{' '}
              {hybridLookahead.reason}
            </div>
            {hybridLookahead.mode === 'auto_deload' ? (
              <button
                onClick={() => {
                  setEditedPreview(null);
                  if (taperAutoDeloadActive) {
                    setTaperOverrideDate(todayDateStr);
                  } else {
                    setTaperOverrideDate(null);
                  }
                }}
                className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] font-semibold shrink-0"
              >
                {taperAutoDeloadActive ? 'Override to Normal' : 'Re-apply Deload'}
              </button>
            ) : (
              effectiveModifier === 'normal' && (
                <button
                  onClick={() => {
                    setEditedPreview(null);
                    onChangeModifier('pre_long_run');
                  }}
                  className="px-2 py-1 rounded-lg bg-[var(--amber-soft)] text-[var(--amber)] font-semibold shrink-0"
                >
                  Use Pre-Long-Run
                </button>
              )
            )}
          </div>
        )}

        {/* Strava Running Load Banner */}
        {settings.runnerFeaturesEnabled && runningLoad.summaryText && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]">
            <div className="text-[var(--text-secondary)]">
              <span className="font-semibold text-[#FC4C02]">Powered by Strava · 7d:</span>{' '}
              {runningLoad.summaryText}
            </div>
            {runningLoad.suggestPreLongRun && effectiveModifier === 'normal' && (
              <button
                onClick={() => {
                  setEditedPreview(null);
                  onChangeModifier('pre_long_run');
                }}
                className="px-2 py-1 rounded-lg bg-[var(--amber-soft)] text-[var(--amber)] font-semibold shrink-0"
              >
                Use Pre-Long-Run
              </button>
            )}
          </div>
        )}

        {/* Session Training Modifier */}
        {!isMobilityDay && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-1.5">
              <span>Session Mode</span>
              {effectiveModifier !== 'normal' && (
                <span className="text-[var(--amber)] font-semibold">Active</span>
              )}
            </div>
            <div
              className={`grid ${
                visibleModifiers.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
              } gap-1.5 rounded-xl bg-[var(--bg-surface)] p-1`}
            >
              {visibleModifiers.map((mod) => {
                const active = effectiveModifier === mod.id;
                return (
                  <button
                    key={mod.id}
                    onClick={() => {
                      setEditedPreview(null);
                      if (mod.id === 'normal' && hybridLookahead.mode === 'auto_deload') {
                        setTaperOverrideDate(todayDateStr);
                      } else if (mod.id === 'deload') {
                        setTaperOverrideDate(null);
                      }
                      onChangeModifier(mod.id);
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-semibold transition ${
                      active
                        ? mod.id === 'normal'
                          ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                          : 'bg-[var(--amber)] text-slate-950 shadow-xs'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {mod.label}
                  </button>
                );
              })}
            </div>
            {activeModifierMeta?.hint && (
              <p className="text-[11px] text-[var(--amber)] mt-1.5">{activeModifierMeta.hint}</p>
            )}
          </div>
        )}

        {/* Custom Muscle Picker */}
        {settings.activeSplit === 'custom' && !isMobilityDay && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
            <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-2">
              Tap muscles to train today:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_MUSCLES.map((m) => {
                const selected = customMuscles.includes(m);
                return (
                  <button
                    key={m}
                    onClick={() => toggleCustomMuscle(m)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                      selected
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {MUSCLE_LABELS[m]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Target Muscle Readiness (Bars vs Visual Body Map) */}
        <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-2">
            <span>Target Muscle Readiness</span>
            <div className="flex items-center gap-2">
              <span>{previewWorkout.exercises.length} lifts</span>
              <div className="flex rounded-lg bg-[var(--bg-surface)] p-0.5 text-[10px] font-semibold">
                <button
                  onClick={() => setReadinessView('bars')}
                  className={`px-2 py-0.5 rounded ${
                    readinessView === 'bars'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Bars
                </button>
                <button
                  onClick={() => setReadinessView('map')}
                  className={`px-2 py-0.5 rounded ${
                    readinessView === 'map'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Map
                </button>
              </div>
            </div>
          </div>

          {readinessView === 'bars' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {targetMuscles.map((m) => {
                const f = freshness[m];
                const barColor =
                  f.freshnessPct >= 80
                    ? 'bg-[var(--emerald)]'
                    : f.freshnessPct >= 50
                    ? 'bg-[var(--amber)]'
                    : 'bg-[var(--accent)]';
                return (
                  <div key={m} className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5">
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-medium">{MUSCLE_LABELS[m]}</span>
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        {f.freshnessPct}%
                      </span>
                    </div>
                    <div className="h-1 rounded-full bg-[var(--bg-card)] overflow-hidden">
                      <div
                        className={`h-full ${barColor}`}
                        style={{ width: `${f.freshnessPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <MuscleMapSvg
              freshness={freshness}
              selectedMuscles={targetMuscles}
              onSelectMuscle={
                settings.activeSplit === 'custom' ? toggleCustomMuscle : undefined
              }
              compact
            />
          )}
        </div>
      </div>

      {/* Primary Start CTA + Regenerate */}
      <div className="flex gap-2">
        <button
          onClick={() =>
            onStartWorkout({
              ...previewWorkout,
              id: crypto.randomUUID(),
              startedAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            })
          }
          className="flex-1 h-13 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg shadow-[var(--accent)]/20 active:scale-[0.99] transition"
        >
          <Play className="h-5 w-5 fill-current" />
          Start Workout
        </button>
        <button
          onClick={handleRegenerate}
          className="h-13 px-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5 active:scale-95 transition"
          title="Generate a fresh variation"
        >
          <RefreshCw className="h-4 w-4 text-[var(--accent)]" />
          Shuffle
        </button>
      </div>

      {/* Generated Workout List */}
      <div
        data-no-ptr={dragId ? 'true' : undefined}
        className={`space-y-2.5 ${dragId ? 'select-none' : ''}`}
      >
        <div className="flex items-center justify-between px-1">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              {isMobilityDay
                ? 'Today’s Mobility Flow'
                : 'Today’s Lineup (Compounds → Isolations)'}
            </h3>
            {previewWorkout.exercises.length > 1 && (
              <p className="text-[10px] text-[var(--text-muted)] mt-0.5 pl-5">
                Hold &amp; drag any lift (or grip handle) to reorder
              </p>
            )}
          </div>
          <button
            onClick={() => setSwapModal({ mode: 'add' })}
            className="text-xs font-semibold text-[var(--accent)] flex items-center gap-1 shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Lift
          </button>
        </div>

        {previewWorkout.exercises.map((exRow, idx) => {
          const def = exerciseMap[exRow.exerciseId];
          if (!def) return null;
          const workingSets = exRow.sets.filter((s) => !s.isWarmup);
          const firstWorking = workingSets[0];
          const isPinned = Boolean(preferences[exRow.exerciseId]?.pinned);
          const isDragging = dragId === exRow.id;

          return (
            <div
              key={exRow.id}
              ref={(el) => {
                if (el) itemRefs.current.set(exRow.id, el);
                else itemRefs.current.delete(exRow.id);
              }}
              onPointerDown={(e) => startCardHold(exRow.id, e, false)}
              onContextMenu={(e) => {
                if (gestureRef.current.pendingId || gestureRef.current.activeId) {
                  e.preventDefault();
                }
              }}
              style={
                isDragging
                  ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)` }
                  : undefined
              }
              className={`rounded-2xl border bg-[var(--bg-card)] p-3.5 flex items-center justify-between gap-2 transition-shadow select-none ${
                exRow.supersetGroup
                  ? 'border-l-4 border-l-[var(--blue)] border-[var(--border-subtle)]'
                  : 'border-[var(--border-subtle)]'
              } ${
                isDragging
                  ? 'relative z-20 shadow-2xl border-[var(--accent)] ring-2 ring-[var(--accent)]/35 cursor-grabbing'
                  : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {previewWorkout.exercises.length > 1 && (
                  <button
                    type="button"
                    data-no-ptr="true"
                    onPointerDown={(e) => startCardHold(exRow.id, e, true)}
                    onKeyDown={(e) => handleGripKeyDown(idx, e)}
                    className={`h-10 w-6 -ml-1 rounded-lg flex items-center justify-center shrink-0 touch-none ${
                      isDragging
                        ? 'text-[var(--accent)] cursor-grabbing'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-grab'
                    }`}
                    aria-label={`Reorder ${def.name}`}
                    title="Hold & drag (or use Arrow Up/Down keys)"
                  >
                    <GripVertical className="h-4 w-4" />
                  </button>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    {exRow.supersetGroup && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--blue-soft)] text-[var(--blue)] flex items-center gap-1">
                        <Link2 className="h-2.5 w-2.5" />
                        SS {exRow.supersetGroup}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                        def.movementPattern === 'mobility'
                          ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                          : def.category === 'compound'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {def.movementPattern === 'mobility' ? 'mobility' : def.category}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {def.movementPattern === 'mobility'
                        ? `${workingSets.length} × ${exRow.targetRepMin}–${exRow.targetRepMax}s · ${formatRest(
                            exRow.restSec
                          )}`
                        : `${workingSets.length} × ${exRow.targetRepMin}–${exRow.targetRepMax} · ${formatRest(
                            exRow.restSec
                          )}`}
                    </span>
                  </div>

                  <div className="font-semibold text-sm truncate">{def.name}</div>
                  <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <Dumbbell className="h-3 w-3 text-[var(--text-muted)]" />
                      {def.movementPattern === 'mobility' ? (
                        `Hold: ${firstWorking?.reps ?? exRow.targetRepMin}s per set`
                      ) : (
                        <>
                          Target:{' '}
                          {formatWeightDisplay(
                            firstWorking?.weight ?? 0,
                            def.loadType,
                            settings.units,
                            def.dumbbellMode
                          )}{' '}
                          × {firstWorking?.reps ?? exRow.targetRepMin}
                        </>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() =>
                    onUpdatePreference(exRow.exerciseId, { pinned: !isPinned })
                  }
                  className={`h-9 w-8 rounded-xl flex items-center justify-center transition ${
                    isPinned
                      ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                  aria-label="Pin exercise"
                >
                  <Pin className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setSwapModal({ mode: 'swap', targetExRowId: exRow.id })}
                  className="h-9 w-8 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] flex items-center justify-center"
                  aria-label="Swap exercise"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </button>
                {previewWorkout.exercises.length > 1 && (
                  <button
                    onClick={() => handleRemovePreviewEx(exRow.id)}
                    className="h-9 w-8 rounded-xl bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-red-400 flex items-center justify-center"
                    aria-label="Remove exercise"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {swapModal && (
        <SwapExerciseModal
          mode={swapModal.mode}
          currentExerciseId={
            swapModal.targetExRowId
              ? previewWorkout.exercises.find((e) => e.id === swapModal.targetExRowId)?.exerciseId
              : undefined
          }
          excludeIds={previewWorkout.exercises.map((e) => e.exerciseId)}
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
    </div>
  );
}
