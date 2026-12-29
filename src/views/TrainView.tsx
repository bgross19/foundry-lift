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
  Activity,
  ArrowLeftRight,
  Bell,
  Calendar,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Dumbbell,
  Flame,
  GripVertical,
  HeartPulse,
  Link2,
  Minus,
  Pin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Watch,
} from 'lucide-react';
import { buildExerciseMap } from '../data/exercises';
import { isEndurancePlannedSport } from '../lib/enduranceSports';
import {
  formatGymProfileLabel,
  MOBILITY_DAY_DEF,
  MOBILITY_DAY_KEY,
  MUSCLE_LABELS,
  PT_DAY_DEF,
  PT_DAY_KEY,
  SPLITS,
} from '../data/splits';
import { computePtProgress } from '../engine/physicalTherapy';
import {
  calculateMuscleFreshness,
  getLeastReadyMuscles,
  recommendNextDay,
} from '../engine/freshness';
import {
  applyWorkoutExerciseTargetOverride,
  buildWorkoutExercise,
  generateWorkout,
  reorderWorkoutExercises,
} from '../engine/generator';
import { formatWeightDisplay, getManualWeightStep } from '../engine/progression';
import {
  buildPreLongRunBannerState,
  computeHybridLookahead,
  toLocalDateString,
  workoutHasLegExercises,
} from '../engine/hybridPlan';
import { computeRunningLegFatigue } from '../engine/strava';
import { triggerHaptic } from '../lib/audio';
import { hasEnduranceFeatures } from '../lib/enduranceSports';
import { formatRest } from '../lib/format';
import { isTimedExercise } from '../lib/liftDetail';
import { getExercisePoseMedia } from '../lib/exerciseMedia';
import {
  computeSwipeOffset,
  DESKTOP_LINEUP_MEDIA_QUERY,
  formatLineupSwipeHint,
  LINEUP_SWIPE_OPTIONS,
  resolveLineupSwipeConfig,
  shouldUseDesktopLineupButtons,
  SWIPE_LOCK_PX,
} from '../lib/lineupSwipe';
import {
  buildLineupConfigSignature,
  clearTrainPreviewDraft,
  loadTrainPreviewDraft,
  saveTrainPreviewDraft,
} from '../lib/trainPreviewDraft';
import { computeDesktopStudioMetrics } from '../lib/workoutFocus';
import {
  computeWearableReadinessNote,
  formatRecoverySummaryBadge,
  shouldSuggestWearableRecoveryAction,
} from '../lib/wearablesClient';
import type { PlannedWorkout } from '../types/running';
import type { WearableRecoverySnapshot } from '../types/wearables';
import type {
  ExerciseDef,
  ExercisePreference,
  GymProfileId,
  LineupSwipeAction,
  MuscleGroup,
  StravaRunSummary,
  TrainingModifier,
  UserSettings,
  Workout,
  WorkoutExercise,
} from '../types/workout';
import { CustomExerciseModal } from '../components/CustomExerciseModal';
import { GymProfileIcon } from '../components/GymProfileIcon';
import { LiftDetailModal } from '../components/LiftDetailModal';
import { MuscleMapSvg } from '../components/MuscleMapSvg';
import { ScheduleWorkoutModal } from '../components/ScheduleWorkoutModal';
import { SwapExerciseModal } from '../components/SwapExerciseModal';

interface Props {
  settings: UserSettings;
  completedWorkouts: Workout[];
  plannedWorkouts: PlannedWorkout[];
  preferences: Record<string, ExercisePreference>;
  customExercises: ExerciseDef[];
  stravaRuns: StravaRunSummary[];
  customMuscles: MuscleGroup[];
  wearableRecovery?: WearableRecoverySnapshot | null;
  hasActiveDraft?: boolean;
  isSignedIn?: boolean;
  canUseCloudSync?: boolean;
  billingEnforced?: boolean;
  onOpenBilling?: () => void;
  requestedDayKey?: string | null;
  requestedPlannedWorkoutId?: string | null;
  requestedOpenSchedule?: boolean;
  onConsumeRequestedDay?: () => void;
  onConsumeRequestedPlannedWorkout?: () => void;
  onConsumeRequestedOpenSchedule?: () => void;
  onEditPtSettings?: () => void;
  onSavePlannedWorkout?: (planned: PlannedWorkout) => void;
  onBatchSavePlannedWorkouts?: (plannedList: PlannedWorkout[]) => void;
  onDeletePlannedWorkout?: (plannedId: string) => void;
  onChangeCustomMuscles: (muscles: MuscleGroup[]) => void;
  onQuickSwitchGym: (profile: Exclude<GymProfileId, 'custom'>) => void;
  onChangeModifier: (modifier: TrainingModifier) => void;
  onUpdatePreference: (exerciseId: string, patch: Partial<ExercisePreference>) => void;
  onUpdateSwipeActions?: (
    patch: Pick<UserSettings, 'lineupSwipeLeftAction' | 'lineupSwipeRightAction'>
  ) => void;
  onSaveCustomExercise: (exercise: ExerciseDef) => void;
  onStartWorkout: (workout: Workout) => void;
  garminConnected?: boolean;
  onPushPreviewToGarmin?: (previewWorkout: Workout) => Promise<void>;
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

const GYM_POPOVER_OPTIONS: Array<{
  id: Exclude<GymProfileId, 'custom'>;
  sub: string;
}> = [
  { id: 'commercial', sub: 'Barbells, racks, DBs, cables & machines' },
  { id: 'school', sub: 'Racks, barbells, trap bar & pull-up bars' },
  { id: 'home', sub: 'Dumbbells, bench, kettlebells & bands' },
  { id: 'bodyweight', sub: 'Zero equipment / travel workout' },
];

export function TrainView({
  settings,
  completedWorkouts,
  plannedWorkouts,
  preferences,
  customExercises,
  stravaRuns,
  customMuscles,
  wearableRecovery = null,
  hasActiveDraft = false,
  isSignedIn = false,
  canUseCloudSync = true,
  billingEnforced = false,
  onOpenBilling,
  requestedDayKey,
  requestedPlannedWorkoutId,
  requestedOpenSchedule,
  onConsumeRequestedDay,
  onConsumeRequestedPlannedWorkout,
  onConsumeRequestedOpenSchedule,
  onEditPtSettings,
  onSavePlannedWorkout,
  onBatchSavePlannedWorkouts,
  onDeletePlannedWorkout,
  onChangeCustomMuscles,
  onQuickSwitchGym,
  onChangeModifier,
  onUpdatePreference,
  onUpdateSwipeActions,
  onSaveCustomExercise,
  onStartWorkout,
  garminConnected = false,
  onPushPreviewToGarmin,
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

  const enduranceEnabled = hasEnduranceFeatures(settings);
  const todayDateStr = toLocalDateString();
  const hybridLookahead = useMemo(
    () =>
      enduranceEnabled
        ? computeHybridLookahead(plannedWorkouts, todayDateStr)
        : {
            mode: 'none' as const,
            recommendedModifier: null,
            event: null,
            daysUntil: null,
            reason: null,
          },
    [enduranceEnabled, plannedWorkouts, todayDateStr]
  );

  const ptConfig = settings.physicalTherapy;
  const ptEnabled = Boolean(ptConfig?.enabled);
  const lineupConfigSignature = useMemo(
    () => buildLineupConfigSignature(settings),
    [
      settings.activeGymProfile,
      settings.activeSplit,
      settings.equipment,
      settings.defaultLineupMode,
    ]
  );
  const initialDraft = useMemo(
    () => loadTrainPreviewDraft(todayDateStr, lineupConfigSignature),
    // Read once on mount so cloud sync object churn never resets local preview state
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const initialValidDayKey =
    initialDraft &&
    (initialDraft.selectedDayKey === MOBILITY_DAY_KEY ||
      (ptEnabled && initialDraft.selectedDayKey === PT_DAY_KEY) ||
      split.days.some((d) => d.key === initialDraft.selectedDayKey))
      ? initialDraft.selectedDayKey
      : null;

  const [taperOverrideDate, setTaperOverrideDate] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(
    () => initialValidDayKey ?? recommendedDay.key
  );
  const [variationSeed, setVariationSeed] = useState<number>(
    () => initialDraft?.variationSeed ?? 0
  );
  const [editedPreview, setEditedPreview] = useState<Workout | null>(
    () => initialDraft?.editedPreview ?? null
  );
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [loadedScheduledId, setLoadedScheduledId] = useState<string | null>(
    () => initialDraft?.loadedScheduledId ?? null
  );
  const [scheduledToast, setScheduledToast] = useState<string | null>(null);
  const [garminPushing, setGarminPushing] = useState(false);

  useEffect(() => {
    if (!ptEnabled && selectedDayKey === PT_DAY_KEY) {
      setSelectedDayKey(recommendedDay.key);
    }
  }, [ptEnabled, selectedDayKey, recommendedDay.key]);

  useEffect(() => {
    if (!requestedOpenSchedule) return;
    setShowScheduleModal(true);
    onConsumeRequestedOpenSchedule?.();
  }, [requestedOpenSchedule, onConsumeRequestedOpenSchedule]);

  useEffect(() => {
    if (!requestedPlannedWorkoutId) return;
    const match = plannedWorkouts.find((pw) => pw.id === requestedPlannedWorkoutId);
    if (match) {
      if (
        match.strengthDayKey &&
        (match.strengthDayKey === MOBILITY_DAY_KEY ||
          (ptEnabled && match.strengthDayKey === PT_DAY_KEY) ||
          split.days.some((d) => d.key === match.strengthDayKey))
      ) {
        setSelectedDayKey(match.strengthDayKey);
      }
      setVariationSeed(0);
      setEditedPreview(match.strengthSnapshot ?? null);
      setLoadedScheduledId(match.id);
    }
    onConsumeRequestedPlannedWorkout?.();
  }, [
    requestedPlannedWorkoutId,
    plannedWorkouts,
    split.days,
    ptEnabled,
    onConsumeRequestedPlannedWorkout,
  ]);

  useEffect(() => {
    if (!requestedDayKey || requestedPlannedWorkoutId) return;
    if (
      requestedDayKey === MOBILITY_DAY_KEY ||
      (ptEnabled && requestedDayKey === PT_DAY_KEY) ||
      split.days.some((d) => d.key === requestedDayKey)
    ) {
      setEditedPreview(null);
      setLoadedScheduledId(null);
      setVariationSeed(0);
      setSelectedDayKey(requestedDayKey);
    }
    onConsumeRequestedDay?.();
  }, [
    requestedDayKey,
    requestedPlannedWorkoutId,
    split.days,
    ptEnabled,
    onConsumeRequestedDay,
  ]);

  useEffect(() => {
    if (!scheduledToast) return;
    const t = window.setTimeout(() => setScheduledToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [scheduledToast]);

  const scheduledStrengthToday = useMemo(
    () =>
      plannedWorkouts.find(
        (pw) =>
          pw.status === 'planned' &&
          !isEndurancePlannedSport(pw.sport) &&
          pw.scheduledDate === todayDateStr
      ) ?? null,
    [plannedWorkouts, todayDateStr]
  );

  const upcomingScheduledStrength = useMemo(
    () =>
      plannedWorkouts
        .filter(
          (pw) =>
            pw.status === 'planned' &&
            !isEndurancePlannedSport(pw.sport) &&
            pw.scheduledDate >= todayDateStr
        )
        .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
        .slice(0, 4),
    [plannedWorkouts, todayDateStr]
  );

  const prevLineupConfigSigRef = useRef(lineupConfigSignature);
  useEffect(() => {
    if (prevLineupConfigSigRef.current === lineupConfigSignature) return;
    prevLineupConfigSigRef.current = lineupConfigSignature;
    setEditedPreview(null);
    setEditingTargetExId(null);
    setTargetInputDraft(null);
    setRemovedUndo(null);
    setVariationSeed(0);
    setLoadedScheduledId(null);
    clearTrainPreviewDraft();
  }, [lineupConfigSignature]);
  const [readinessView, setReadinessView] = useState<'bars' | 'map'>(
    () => settings.defaultReadinessView ?? 'bars'
  );
  const [swapModal, setSwapModal] = useState<{ mode: 'swap' | 'add'; targetExRowId?: string } | null>(
    null
  );
  const [detailExRowId, setDetailExRowId] = useState<string | null>(null);
  const [editingTargetExId, setEditingTargetExId] = useState<string | null>(null);
  const [targetInputDraft, setTargetInputDraft] = useState<{
    exerciseId: string;
    weight: string;
    reps: string;
  } | null>(null);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [showGymMenu, setShowGymMenu] = useState(false);
  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleGroup | null>(null);
  const gymMenuRef = useRef<HTMLDivElement | null>(null);
  const desktopGymMenuRef = useRef<HTMLDivElement | null>(null);
  const suppressClickUntilRef = useRef(0);

  useEffect(() => {
    if (!showGymMenu) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      const inMobile = gymMenuRef.current?.contains(target) ?? false;
      const inDesktop = desktopGymMenuRef.current?.contains(target) ?? false;
      if (!inMobile && !inDesktop) {
        setShowGymMenu(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGymMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [showGymMenu]);

  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const renderedOffsetYRef = useRef(0);
  renderedOffsetYRef.current = dragId ? dragOffsetY : 0;

  const [swipeState, setSwipeState] = useState<{
    id: string;
    offsetX: number;
    direction: 'left' | 'right' | null;
    action: LineupSwipeAction;
    isBlocked: boolean;
    isArmed: boolean;
  } | null>(null);
  const [showSwipeConfig, setShowSwipeConfig] = useState(false);
  const [removedUndo, setRemovedUndo] = useState<{
    exercise: WorkoutExercise;
    index: number;
    name: string;
  } | null>(null);

  const swipeConfig = useMemo(
    () => resolveLineupSwipeConfig(settings),
    [settings.lineupSwipeLeftAction, settings.lineupSwipeRightAction]
  );

  const [useDesktopActions, setUseDesktopActions] = useState<boolean>(() =>
    shouldUseDesktopLineupButtons()
  );
  const useDesktopActionsRef = useRef(useDesktopActions);
  useDesktopActionsRef.current = useDesktopActions;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(DESKTOP_LINEUP_MEDIA_QUERY);
    const update = () => setUseDesktopActions(shouldUseDesktopLineupButtons());
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const previewWorkoutRef = useRef<Workout>(null as unknown as Workout);
  const swipeConfigRef = useRef(swipeConfig);
  swipeConfigRef.current = swipeConfig;
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const exerciseMapRef = useRef(exerciseMap);
  exerciseMapRef.current = exerciseMap;

  const gestureRef = useRef<{
    mode: 'idle' | 'pending' | 'drag' | 'swipe' | 'scroll';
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
    swipeId: string | null;
    swipeOffsetX: number;
    swipeAction: LineupSwipeAction;
    swipeArmed: boolean;
    swipeBlocked: boolean;
  }>({
    mode: 'idle',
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
    swipeId: null,
    swipeOffsetX: 0,
    swipeAction: 'none',
    swipeArmed: false,
    swipeBlocked: false,
  });

  useEffect(() => {
    if (!removedUndo) return;
    const t = window.setTimeout(() => setRemovedUndo(null), 5000);
    return () => window.clearTimeout(t);
  }, [removedUndo]);

  const activeDay =
    selectedDayKey === MOBILITY_DAY_KEY
      ? MOBILITY_DAY_DEF
      : ptEnabled && selectedDayKey === PT_DAY_KEY
      ? PT_DAY_DEF
      : split.days.find((d) => d.key === selectedDayKey) ?? recommendedDay;
  const isMobilityDay = activeDay.key === MOBILITY_DAY_KEY;
  const isPtDay = activeDay.key === PT_DAY_KEY;
  const isNonSplitDay = isMobilityDay || isPtDay;

  const ptProgress = useMemo(
    () =>
      ptConfig?.enabled ? computePtProgress(ptConfig, completedWorkouts) : null,
    [ptConfig, completedWorkouts]
  );

  const freshness = useMemo(
    () => calculateMuscleFreshness(completedWorkouts, Date.now(), customExercises, stravaRuns),
    [completedWorkouts, customExercises, stravaRuns]
  );

  const leastReadyMuscles = useMemo(
    () => getLeastReadyMuscles(freshness, 6),
    [freshness]
  );

  const visibleModifiers = enduranceEnabled
    ? MODIFIERS
    : MODIFIERS.filter((m) => m.id !== 'pre_long_run');
  const taperAutoDeloadActive =
    enduranceEnabled &&
    hybridLookahead.mode === 'auto_deload' &&
    taperOverrideDate !== todayDateStr;
  const effectiveModifier: TrainingModifier =
    !enduranceEnabled && settings.trainingModifier === 'pre_long_run'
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
      muscleFreshness: freshness,
      stravaRuns,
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
    freshness,
    stravaRuns,
  ]);

  const previewWorkout = editedPreview ?? generatedWorkout;
  previewWorkoutRef.current = previewWorkout;

  useEffect(() => {
    saveTrainPreviewDraft({
      dateStr: todayDateStr,
      configSignature: lineupConfigSignature,
      selectedDayKey: activeDay.key,
      variationSeed,
      loadedScheduledId,
      editedPreview,
    });
  }, [
    todayDateStr,
    lineupConfigSignature,
    activeDay.key,
    variationSeed,
    loadedScheduledId,
    editedPreview,
  ]);

  const hasPreviousDayHistory = useMemo(
    () =>
      completedWorkouts.some((w) => {
        if (!w.completedAt) return false;
        if (activeDay.key === MOBILITY_DAY_KEY) {
          return w.dayKey === MOBILITY_DAY_KEY;
        }
        if (activeDay.key === PT_DAY_KEY) {
          return w.dayKey === PT_DAY_KEY;
        }
        return w.splitId === settings.activeSplit && w.dayKey === activeDay.key;
      }),
    [completedWorkouts, activeDay.key, settings.activeSplit]
  );
  const isRepeatingLast =
    !(isMobilityDay && leastReadyMuscles.length > 0) &&
    !isPtDay &&
    (settings.defaultLineupMode ?? 'shuffle') === 'repeat' &&
    variationSeed === 0 &&
    !editedPreview &&
    hasPreviousDayHistory;

  const workoutHasLegs = useMemo(
    () => workoutHasLegExercises(previewWorkout.exercises, exerciseMap),
    [previewWorkout.exercises, exerciseMap]
  );
  const bannerState = useMemo(
    () =>
      buildPreLongRunBannerState({
        hybridLookahead,
        runningLoad,
        workoutHasLegs,
        effectiveModifier,
      }),
    [hybridLookahead, runningLoad, workoutHasLegs, effectiveModifier]
  );

  const handleRegenerate = () => {
    setRemovedUndo(null);
    setEditedPreview(null);
    setEditingTargetExId(null);
    setTargetInputDraft(null);
    setVariationSeed((s) => s + 1);
  };

  const handleSelectDay = (dayKey: string) => {
    setRemovedUndo(null);
    setEditedPreview(null);
    setEditingTargetExId(null);
    setTargetInputDraft(null);
    setVariationSeed(0);
    setSelectedDayKey(dayKey);
  };

  const toggleCustomMuscle = (muscle: MuscleGroup) => {
    setEditedPreview(null);
    setEditingTargetExId(null);
    setTargetInputDraft(null);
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

  const endGesture = useCallback(() => {
    const g = gestureRef.current;
    if (g.holdTimer !== null) {
      window.clearTimeout(g.holdTimer);
      g.holdTimer = null;
    }
    g.mode = 'idle';
    g.pendingId = null;
    g.pointerId = null;
    if (g.activeId) {
      g.activeId = null;
      renderedOffsetYRef.current = 0;
      setDragId(null);
      setDragOffsetY(0);
    }
    if (g.swipeId) {
      g.swipeId = null;
      g.swipeOffsetX = 0;
      g.swipeAction = 'none';
      g.swipeArmed = false;
      g.swipeBlocked = false;
      setSwipeState(null);
    }
  }, []);

  const executeSwipeAction = useCallback(
    (exRowId: string, action: LineupSwipeAction) => {
      if (action === 'swap') {
        triggerHaptic(12);
        setSwapModal({ mode: 'swap', targetExRowId: exRowId });
        return;
      }
      if (action === 'remove') {
        const base = previewWorkoutRef.current;
        if (base.exercises.length <= 1) return;
        const removedIdx = base.exercises.findIndex((e) => e.id === exRowId);
        if (removedIdx === -1) return;
        const removedEx = base.exercises[removedIdx];
        const exName = exerciseMapRef.current[removedEx.exerciseId]?.name ?? 'Lift';
        triggerHaptic(20);
        const filtered = base.exercises.filter((e) => e.id !== exRowId);
        const removedGroup = removedEx.supersetGroup;
        const remainingInGroup = removedGroup
          ? filtered.filter((e) => e.supersetGroup === removedGroup).length
          : 0;
        setEditedPreview({
          ...base,
          exercises: filtered.map((e, i) => ({
            ...e,
            orderIndex: i,
            supersetGroup:
              removedGroup && remainingInGroup <= 1 && e.supersetGroup === removedGroup
                ? null
                : e.supersetGroup,
          })),
        });
        setRemovedUndo({ exercise: removedEx, index: removedIdx, name: exName });
        return;
      }
      if (action === 'pin') {
        const exRow = previewWorkoutRef.current.exercises.find((e) => e.id === exRowId);
        if (!exRow) return;
        const currentlyPinned = Boolean(preferencesRef.current[exRow.exerciseId]?.pinned);
        triggerHaptic(14);
        onUpdatePreference(exRow.exerciseId, { pinned: !currentlyPinned });
      }
    },
    [onUpdatePreference]
  );

  const activateDrag = useCallback((id: string, clientY: number) => {
    const el = itemRefs.current.get(id);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const g = gestureRef.current;
    g.holdTimer = null;
    g.mode = 'drag';
    g.pendingId = null;
    g.activeId = id;
    g.grabOffsetY = clientY - rect.top;
    g.cardHeight = rect.height;
    g.lastClientY = clientY;
    renderedOffsetYRef.current = 0;
    suppressClickUntilRef.current = Date.now() + 350;
    triggerHaptic(30);
    setDragId(id);
    setDragOffsetY(0);
  }, []);

  // Keep dragged card glued under the pointer right after DOM swaps
  useLayoutEffect(() => {
    if (!dragId) return;
    syncDraggedOffset(dragId, gestureRef.current.lastClientY);
  }, [dragId, previewWorkout.exercises, syncDraggedOffset]);

  // Global pointer & touch-scroll lock listeners during hold/drag/swipe
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (g.pointerId !== null && e.pointerId !== g.pointerId) return;

      if (g.mode === 'pending' && g.pendingId) {
        const dx = e.clientX - g.startX;
        const dy = e.clientY - g.startY;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        if ((absX > 10 || absY > 10) && g.holdTimer !== null) {
          window.clearTimeout(g.holdTimer);
          g.holdTimer = null;
        }

        if (absX >= SWIPE_LOCK_PX && absX > absY * 1.35) {
          suppressClickUntilRef.current = Date.now() + 350;
          const cfg = swipeConfigRef.current;
          if (useDesktopActionsRef.current || (cfg.left === 'none' && cfg.right === 'none')) {
            g.mode = 'scroll';
            g.pendingId = null;
            return;
          }
          g.mode = 'swipe';
          g.swipeId = g.pendingId;
          g.pendingId = null;
          g.swipeArmed = false;
        } else if (absY >= SWIPE_LOCK_PX && absY >= absX) {
          suppressClickUntilRef.current = Date.now() + 350;
          g.mode = 'scroll';
          g.pendingId = null;
          return;
        } else {
          return;
        }
      }

      if (g.mode === 'swipe' && g.swipeId) {
        const canRemove = previewWorkoutRef.current.exercises.length > 1;
        const res = computeSwipeOffset(
          e.clientX - g.startX,
          swipeConfigRef.current,
          canRemove
        );
        if (res.isArmed && !g.swipeArmed) {
          triggerHaptic(18);
        }
        g.swipeOffsetX = res.offsetX;
        g.swipeAction = res.action;
        g.swipeArmed = res.isArmed;
        g.swipeBlocked = res.isBlocked;
        setSwipeState({ id: g.swipeId, ...res });
        return;
      }

      if (g.mode !== 'drag' || !g.activeId) return;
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

    const onPointerUpOrCancel = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (g.mode === 'swipe' || g.mode === 'drag') {
        suppressClickUntilRef.current = Date.now() + 350;
      }
      if (g.mode === 'swipe' && g.swipeId) {
        const targetId = g.swipeId;
        const shouldCommit =
          e.type === 'pointerup' &&
          g.swipeArmed &&
          !g.swipeBlocked &&
          g.swipeAction !== 'none';
        const action = g.swipeAction;
        endGesture();
        if (shouldCommit) {
          executeSwipeAction(targetId, action);
        }
        return;
      }
      endGesture();
    };

    const onTouchMove = (e: TouchEvent) => {
      const mode = gestureRef.current.mode;
      if ((mode === 'drag' || mode === 'swipe') && e.cancelable) {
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
  }, [endGesture, executeSwipeAction, reorderByIndex, syncDraggedOffset]);

  const startCardHold = (exId: string, e: ReactPointerEvent, immediate: boolean) => {
    const canReorder = previewWorkout.exercises.length > 1;
    const hasSwipe =
      !useDesktopActions && (swipeConfig.left !== 'none' || swipeConfig.right !== 'none');
    if (immediate && !canReorder) return;
    if (!immediate && !canReorder && !hasSwipe) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (
      !immediate &&
      (e.target as HTMLElement | null)?.closest(
        'button, input, label, [data-no-card-open="true"]'
      )
    ) {
      return;
    }

    const g = gestureRef.current;
    endGesture();
    g.pointerId = e.pointerId;
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.lastClientY = e.clientY;

    if (immediate) {
      e.stopPropagation();
      activateDrag(exId, e.clientY);
      return;
    }

    g.mode = 'pending';
    g.pendingId = exId;
    if (canReorder) {
      g.holdTimer = window.setTimeout(() => {
        activateDrag(exId, g.lastClientY);
      }, 260);
    }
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

  const handleUndoRemove = () => {
    if (!removedUndo) return;
    const base = previewWorkout;
    if (base.exercises.some((e) => e.id === removedUndo.exercise.id)) {
      setRemovedUndo(null);
      return;
    }
    const next = [...base.exercises];
    const insertAt = Math.min(Math.max(0, removedUndo.index), next.length);
    next.splice(insertAt, 0, removedUndo.exercise);
    setEditedPreview({
      ...base,
      exercises: next.map((e, i) => ({ ...e, orderIndex: i })),
    });
    setRemovedUndo(null);
  };

  const targetMuscles =
    isMobilityDay && leastReadyMuscles.length > 0
      ? leastReadyMuscles.map((m) => m.muscle)
      : settings.activeSplit === 'custom'
      ? customMuscles
      : activeDay.targetMuscles;
  const studioMetrics = useMemo(
    () =>
      computeDesktopStudioMetrics({
        previewWorkout,
        targetMuscles,
        freshness,
        completedWorkouts,
        weeklySessionGoal: settings.weeklySessionGoal ?? 4,
      }),
    [previewWorkout, targetMuscles, freshness, completedWorkouts, settings.weeklySessionGoal]
  );
  const lastMatchingWorkout = useMemo(
    () =>
      completedWorkouts.find((w) => {
        if (!w.completedAt) return false;
        if (isMobilityDay) return w.dayKey === MOBILITY_DAY_KEY;
        if (isPtDay) return w.dayKey === PT_DAY_KEY;
        return w.splitId === settings.activeSplit && w.dayKey === activeDay.key;
      }) ??
      completedWorkouts.find((w) => Boolean(w.completedAt)) ??
      null,
    [completedWorkouts, isMobilityDay, isPtDay, settings.activeSplit, activeDay.key]
  );
  const inspectedMuscle = hoveredMuscle ?? targetMuscles[0] ?? null;
  const inspectedFreshness = inspectedMuscle ? freshness[inspectedMuscle] : null;
  const todayFullLabel = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }),
    []
  );
  const detailExRow = detailExRowId
    ? previewWorkout.exercises.find((e) => e.id === detailExRowId) ?? null
    : null;
  const detailDef = detailExRow ? exerciseMap[detailExRow.exerciseId] ?? null : null;

  const handleStartCurrentPreview = () => {
    if (
      hasActiveDraft &&
      !window.confirm('You have an active workout in progress. Replace it and start a new one?')
    ) {
      return;
    }
    clearTrainPreviewDraft();
    onStartWorkout({
      ...previewWorkout,
      id: crypto.randomUUID(),
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const wearableNote = wearableRecovery
    ? computeWearableReadinessNote(wearableRecovery)
    : null;
  const showWearableRecoveryActions =
    shouldSuggestWearableRecoveryAction(wearableRecovery) &&
    ((!isNonSplitDay && effectiveModifier !== 'deload') || !isMobilityDay);

  const wearableRecoveryBanner = wearableRecovery ? (
    <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold flex items-center gap-1.5 text-[var(--text-primary)]">
          <HeartPulse className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0" />
          {formatRecoverySummaryBadge(wearableRecovery)}
        </span>
        <span className="text-[10px] text-[var(--text-muted)] shrink-0">
          {wearableRecovery.recordedDate}
        </span>
      </div>
      {wearableNote && (
        <p
          className={`text-[11px] ${
            wearableNote.level === 'low'
              ? 'text-[var(--amber)] font-medium'
              : wearableNote.level === 'high'
              ? 'text-[var(--emerald)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          {wearableNote.message}
        </p>
      )}
      {showWearableRecoveryActions && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {!isNonSplitDay && effectiveModifier !== 'deload' && (
            <button
              type="button"
              onClick={() => {
                setEditedPreview(null);
                setTaperOverrideDate(null);
                onChangeModifier('deload');
              }}
              className="px-2.5 py-1 rounded-lg bg-[var(--amber-soft)] text-[var(--amber)] text-[11px] font-bold hover:brightness-105 transition"
            >
              Switch to Deload (-15%)
            </button>
          )}
          {!isMobilityDay && (
            <button
              type="button"
              onClick={() => handleSelectDay(MOBILITY_DAY_KEY)}
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-[11px] font-semibold hover:bg-[var(--bg-card-hover)] transition"
            >
              Swap to Mobility
            </button>
          )}
        </div>
      )}
    </div>
  ) : null;

  return (
    <div className="space-y-5 pb-28">
      {/* ================= DESKTOP COMMAND CENTER HERO (>= 1024px) ================= */}
      <section className="hidden lg:block rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden relative shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[var(--accent)]/8 via-transparent to-emerald-500/5"
        />
        <div className="relative">
          {/* Hero Top Bar: Date + Headline + Split Day Pills + Gym Switcher */}
          <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-2">
                <span>{todayFullLabel}</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span>{split.name}</span>
              </div>
              <div className="flex items-baseline gap-3 mt-0.5 flex-wrap">
                <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
                  {activeDay.key === recommendedDay.key ? 'Next Up: ' : ''}
                  {previewWorkout.title}
                </h1>
                <span className="text-xs text-[var(--text-secondary)]">
                  {activeDay.description}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-1.5 rounded-2xl bg-[var(--bg-surface)] p-1 border border-[var(--border-subtle)]">
                {split.days.map((d) => {
                  const active = d.key === activeDay.key;
                  const isRec = d.key === recommendedDay.key;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => handleSelectDay(d.key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
                        active
                          ? 'bg-[var(--accent)] text-white shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                  type="button"
                  onClick={() => handleSelectDay(MOBILITY_DAY_KEY)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    isMobilityDay
                      ? 'bg-[var(--emerald)] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {MOBILITY_DAY_DEF.shortLabel}
                </button>
                {ptEnabled && (
                  <button
                    type="button"
                    onClick={() => handleSelectDay(PT_DAY_KEY)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1 ${
                      isPtDay
                        ? 'bg-[var(--blue)] text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <HeartPulse className="h-3.5 w-3.5" />
                    {PT_DAY_DEF.shortLabel}
                  </button>
                )}
              </div>

              <div ref={desktopGymMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowGymMenu((prev) => !prev)}
                  aria-expanded={showGymMenu}
                  aria-haspopup="menu"
                  className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5 hover:border-[var(--accent)]/50 transition"
                  title="Switch Gym Equipment Profile"
                >
                  <GymProfileIcon
                    profile={settings.activeGymProfile}
                    className="h-3.5 w-3.5 text-[var(--accent)]"
                  />
                  <span>{formatGymProfileLabel(settings.activeGymProfile)}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform ${
                      showGymMenu ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showGymMenu && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-64 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xl p-1.5 z-30 space-y-0.5"
                  >
                    {GYM_POPOVER_OPTIONS.map((opt) => {
                      const active = settings.activeGymProfile === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            onQuickSwitchGym(opt.id);
                            setShowGymMenu(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 transition ${
                            active
                              ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'hover:bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <GymProfileIcon
                              profile={opt.id}
                              className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${
                                active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">
                                {formatGymProfileLabel(opt.id)}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)] truncate">
                                {opt.sub}
                              </div>
                            </div>
                          </div>
                          {active && <Check className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Hero Main Grid: Prominent Body Readiness Map Left + Studio Telemetry & Start CTA Right */}
          <div className="p-6 grid grid-cols-[minmax(360px,450px)_minmax(0,1fr)] gap-6 items-center">
            {/* Body Readiness Map Showcase */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Live Body Readiness
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                    studioMetrics.avgTargetReadinessPct >= 80
                      ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                      : studioMetrics.avgTargetReadinessPct >= 50
                      ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                      : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  }`}
                >
                  {studioMetrics.avgTargetReadinessPct}% Target Ready
                </span>
              </div>

              <MuscleMapSvg
                freshness={freshness}
                selectedMuscles={targetMuscles}
                highlightedMuscle={hoveredMuscle}
                onHoverMuscle={setHoveredMuscle}
                onSelectMuscle={
                  settings.activeSplit === 'custom' ? toggleCustomMuscle : undefined
                }
                size="hero"
              />

              <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                {inspectedMuscle && inspectedFreshness ? (
                  <>
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--text-primary)]">
                        {MUSCLE_LABELS[inspectedMuscle]}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] ml-2">
                        {hoveredMuscle ? 'Hovering' : 'Primary Target'} ·{' '}
                        {inspectedFreshness.weeklyWorkingSets} sets (7d)
                      </span>
                    </div>
                    <span className="font-extrabold tabular-nums text-[var(--accent)] shrink-0">
                      {inspectedFreshness.freshnessPct}%
                    </span>
                  </>
                ) : (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Hover any muscle group to inspect recovery &amp; 7d set volume
                  </span>
                )}
              </div>
            </div>

            {/* Right Studio Telemetry + Controls + Start CTA */}
            <div className="space-y-4 min-w-0">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-semibold uppercase tracking-wider">
                    <span>Target Readiness</span>
                    <Activity className="h-3.5 w-3.5 text-[var(--emerald)]" />
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums mt-1">
                    {studioMetrics.avgTargetReadinessPct}%
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                    {targetMuscles.slice(0, 3).map((m) => MUSCLE_LABELS[m]).join(' · ') ||
                      'Full-body flow'}
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-semibold uppercase tracking-wider">
                    <span>Est. Session</span>
                    <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums mt-1">
                    ~{studioMetrics.estimatedMinutes} min
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                    {previewWorkout.exercises.length} {isNonSplitDay ? 'drills' : 'lifts'} ·{' '}
                    {studioMetrics.totalWorkingSets} working sets
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-semibold uppercase tracking-wider">
                    <span>Weekly Rhythm</span>
                    <Flame className="h-3.5 w-3.5 text-[var(--amber)]" />
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums mt-1">
                    {studioMetrics.sessionsThisWeek}/{studioMetrics.weeklyGoal}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    Sessions logged in last 7 days
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-semibold uppercase tracking-wider">
                    <span>Recovery Watch</span>
                    <TrendingUp className="h-3.5 w-3.5 text-[var(--blue)]" />
                  </div>
                  {studioMetrics.mostFatiguedMuscle ? (
                    <>
                      <div className="text-2xl font-extrabold tabular-nums mt-1 text-[var(--amber)]">
                        {studioMetrics.mostFatiguedMuscle.pct}%
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                        {MUSCLE_LABELS[studioMetrics.mostFatiguedMuscle.muscle]} recovering
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-2xl font-extrabold mt-1 text-[var(--emerald)]">
                        All Prime
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                        Every muscle group &ge; 80% ready
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Contextual Alerts (Mobility / Hybrid Taper / Pre-Long-Run / Strava) */}
              {isMobilityDay && (
                <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  {leastReadyMuscles.length > 0 ? (
                    <span>
                      <span className="font-semibold text-[var(--emerald)]">Least-Ready Focus:</span>{' '}
                      Prioritizing drills for{' '}
                      {leastReadyMuscles
                        .slice(0, 4)
                        .map((m) => `${MUSCLE_LABELS[m.muscle]} (${m.freshnessPct}%)`)
                        .join(', ')}
                      .
                    </span>
                  ) : (
                    <span>
                      <span className="font-semibold text-[var(--emerald)]">Balanced Recovery:</span>{' '}
                      All muscles are 100% recovered — showing a balanced full-body mobility flow.
                    </span>
                  )}
                </div>
              )}

              {isPtDay && ptConfig && ptProgress && (
                <div className="rounded-xl bg-[var(--blue-soft)]/50 border border-[var(--blue)]/35 px-3.5 py-2.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                      <HeartPulse className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
                      <span>
                        {ptConfig.programName} · Week {ptProgress.currentWeek} of{' '}
                        {ptProgress.totalWeeks}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold text-[var(--blue)] tabular-nums">
                        {ptProgress.completedThisWeek}/{ptProgress.sessionsPerWeek} this wk ·{' '}
                        {ptProgress.totalCompleted}/{ptProgress.totalTarget} total
                      </span>
                      {onEditPtSettings && (
                        <button
                          type="button"
                          onClick={onEditPtSettings}
                          className="underline font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          Edit PT Plan
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--bg-card)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--blue)] transition-all"
                      style={{ width: `${ptProgress.completionPct}%` }}
                    />
                  </div>
                  {ptConfig.notes && (
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Clinician note: {ptConfig.notes}
                    </p>
                  )}
                </div>
              )}

              {enduranceEnabled &&
                !isNonSplitDay &&
                bannerState.showTaperBanner &&
                hybridLookahead.reason && (
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--accent)]">Hybrid Plan:</span>{' '}
                      {hybridLookahead.reason}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditedPreview(null);
                        setTaperOverrideDate(taperAutoDeloadActive ? todayDateStr : null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] text-[var(--text-secondary)] font-semibold shrink-0"
                    >
                      {taperAutoDeloadActive ? 'Override to Normal' : 'Re-apply Deload'}
                    </button>
                  </div>
                )}

              {enduranceEnabled &&
                !isNonSplitDay &&
                bannerState.showPreLongRunBanner &&
                bannerState.combinedReason && (
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--accent)]">Pre-Long-Run Tip:</span>{' '}
                      {bannerState.combinedReason}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditedPreview(null);
                        onChangeModifier('pre_long_run');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--amber-soft)] text-[var(--amber)] font-semibold shrink-0"
                    >
                      Use Pre-Long-Run
                    </button>
                  </div>
                )}

              {enduranceEnabled &&
                bannerState.showPassiveStravaSummary &&
                bannerState.passiveStravaText && (
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
                    <span className="font-semibold text-[#FC4C02]">Powered by Strava · 7d:</span>{' '}
                    {bannerState.passiveStravaText}
                  </div>
                )}

              {wearableRecoveryBanner}

              {/* Session Mode + Custom Muscle Selector */}
              {!isNonSplitDay && (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span className="font-semibold uppercase tracking-wider">Session Mode</span>
                    {activeModifierMeta?.hint && (
                      <span className="text-[var(--amber)] font-medium truncate ml-2">
                        {activeModifierMeta.hint}
                      </span>
                    )}
                  </div>
                  <div
                    className={`grid ${
                      visibleModifiers.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                    } gap-1.5 rounded-xl bg-[var(--bg-card)] p-1 border border-[var(--border-subtle)]`}
                  >
                    {visibleModifiers.map((mod) => {
                      const active = effectiveModifier === mod.id;
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => {
                            setEditedPreview(null);
                            if (mod.id === 'normal' && hybridLookahead.mode === 'auto_deload') {
                              setTaperOverrideDate(todayDateStr);
                            } else if (mod.id === 'deload') {
                              setTaperOverrideDate(null);
                            }
                            onChangeModifier(mod.id);
                          }}
                          className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                            active
                              ? mod.id === 'normal'
                                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                                : 'bg-[var(--amber)] text-slate-950 shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {mod.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {settings.activeSplit === 'custom' && !isNonSplitDay && (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
                    Tap muscles on body map or pills to customize today
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_MUSCLES.map((m) => {
                      const selected = customMuscles.includes(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => toggleCustomMuscle(m)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                            selected
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                          }`}
                        >
                          {MUSCLE_LABELS[m]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {scheduledStrengthToday && (
                <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                      <Calendar className="h-3 w-3" />
                      Scheduled for Today
                      {(scheduledStrengthToday.coachId ||
                        scheduledStrengthToday.source === 'coach') && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-white text-[9px] font-extrabold">
                          Assigned by Coach
                        </span>
                      )}
                      {scheduledStrengthToday.reminderEnabled && (
                        <span className="inline-flex items-center gap-0.5 ml-1">
                          <Bell className="h-3 w-3" />
                          {scheduledStrengthToday.reminderTime ?? '07:00'}
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-sm text-[var(--text-primary)] truncate mt-0.5">
                      {scheduledStrengthToday.title}
                    </div>
                    {(scheduledStrengthToday.coachComment || scheduledStrengthToday.notes) && (
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {scheduledStrengthToday.coachComment || scheduledStrengthToday.notes}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const target =
                          loadedScheduledId === scheduledStrengthToday.id && editedPreview
                            ? editedPreview
                            : scheduledStrengthToday.strengthSnapshot ?? previewWorkout;
                        if (
                          hasActiveDraft &&
                          !window.confirm(
                            'You have an active workout in progress. Replace it and start this scheduled workout?'
                          )
                        ) {
                          return;
                        }
                        clearTrainPreviewDraft();
                        onStartWorkout({
                          ...target,
                          id: crypto.randomUUID(),
                          startedAt: new Date().toISOString(),
                          updatedAt: new Date().toISOString(),
                        });
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white font-bold text-[11px] flex items-center gap-1"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Start Scheduled
                    </button>
                    {loadedScheduledId === scheduledStrengthToday.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditedPreview(null);
                          setLoadedScheduledId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)]"
                      >
                        Refresh Targets
                      </button>
                    ) : (
                      scheduledStrengthToday.strengthSnapshot && (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              scheduledStrengthToday.strengthDayKey &&
                              (scheduledStrengthToday.strengthDayKey === MOBILITY_DAY_KEY ||
                                (ptEnabled &&
                                  scheduledStrengthToday.strengthDayKey === PT_DAY_KEY) ||
                                split.days.some(
                                  (d) => d.key === scheduledStrengthToday.strengthDayKey
                                ))
                            ) {
                              setSelectedDayKey(scheduledStrengthToday.strengthDayKey);
                            }
                            setEditedPreview(scheduledStrengthToday.strengthSnapshot ?? null);
                            setLoadedScheduledId(scheduledStrengthToday.id);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)]"
                        >
                          Load Lineup
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Primary Desktop Start Workout Action Bar */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleStartCurrentPreview}
                  className="flex-1 h-13 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg shadow-[var(--accent)]/20 active:scale-[0.99] transition"
                >
                  <Play className="h-5 w-5 fill-current" />
                  Start Workout
                </button>
                {onSavePlannedWorkout && (
                  <button
                    type="button"
                    onClick={() => setShowScheduleModal(true)}
                    className="h-13 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-lg shadow-blue-600/20 text-sm flex items-center gap-1.5 transition"
                    title="Schedule this workout for a chosen day"
                  >
                    <CalendarPlus className="h-4 w-4" />
                    Schedule
                  </button>
                )}
                {garminConnected &&
                  onPushPreviewToGarmin &&
                  selectedDayKey !== MOBILITY_DAY_KEY &&
                  selectedDayKey !== PT_DAY_KEY && (
                    <button
                      type="button"
                      disabled={garminPushing}
                      onClick={async () => {
                        setGarminPushing(true);
                        setScheduledToast(null);
                        try {
                          await onPushPreviewToGarmin(previewWorkout);
                          setScheduledToast(
                            `Sent "${previewWorkout.title}" to your Garmin Watch for today!`
                          );
                        } catch (err) {
                          setScheduledToast(
                            err instanceof Error
                              ? err.message
                              : 'Unable to send workout to Garmin Watch.'
                          );
                        } finally {
                          setGarminPushing(false);
                        }
                      }}
                      className="h-13 px-4 rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5 transition disabled:opacity-50"
                      title="Send this strength workout straight to your Garmin Watch for today"
                    >
                      <Watch className="h-4 w-4 text-[var(--blue)]" />
                      {garminPushing ? 'Syncing...' : 'Garmin'}
                    </button>
                  )}
                <button
                  type="button"
                  onClick={handleRegenerate}
                  className="h-13 px-4 rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5 transition"
                  title="Generate a fresh variation"
                >
                  <RefreshCw className="h-4 w-4 text-[var(--accent)]" />
                  Shuffle
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= MOBILE CONTROLS & START CTA (< 1024px) ================= */}
      <div className="lg:hidden space-y-4">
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

          <div ref={gymMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowGymMenu((prev) => !prev)}
              aria-expanded={showGymMenu}
              aria-haspopup="menu"
              className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1.5 active:scale-95 transition"
              title="Switch Gym Equipment Profile"
            >
              <GymProfileIcon
                profile={settings.activeGymProfile}
                className="h-3.5 w-3.5 text-[var(--accent)]"
              />
              <span>{formatGymProfileLabel(settings.activeGymProfile)}</span>
              <ChevronDown
                className={`h-3 w-3 text-[var(--text-muted)] transition-transform ${
                  showGymMenu ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showGymMenu && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-64 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xl p-1.5 z-30 space-y-0.5"
              >
                {GYM_POPOVER_OPTIONS.map((opt) => {
                  const active = settings.activeGymProfile === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        onQuickSwitchGym(opt.id);
                        setShowGymMenu(false);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 transition ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <GymProfileIcon
                          profile={opt.id}
                          className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${
                            active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {formatGymProfileLabel(opt.id)}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">
                            {opt.sub}
                          </div>
                        </div>
                      </div>
                      {active && <Check className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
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
          {ptEnabled && (
            <button
              onClick={() => handleSelectDay(PT_DAY_KEY)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 border transition flex items-center gap-1.5 ${
                isPtDay
                  ? 'bg-[var(--blue)] border-[var(--blue)] text-white'
                  : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)]'
              }`}
            >
              <HeartPulse className="h-3.5 w-3.5" />
              {PT_DAY_DEF.shortLabel}
            </button>
          )}
        </div>

        {/* Mobility Least-Ready Recovery Banner */}
        {isMobilityDay && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
            {leastReadyMuscles.length > 0 ? (
              <span>
                <span className="font-semibold text-[var(--emerald)]">Least-Ready Focus:</span>{' '}
                Prioritizing drills for your most fatigued muscles —{' '}
                {leastReadyMuscles
                  .slice(0, 4)
                  .map((m) => `${MUSCLE_LABELS[m.muscle]} (${m.freshnessPct}%)`)
                  .join(', ')}
                .
              </span>
            ) : (
              <span>
                <span className="font-semibold text-[var(--emerald)]">Balanced Recovery:</span>{' '}
                All muscles are 100% recovered — showing a balanced full-body mobility flow.
              </span>
            )}
          </div>
        )}

        {/* PT Prescribed Program & Adherence Banner (Mobile) */}
        {isPtDay && ptConfig && ptProgress && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--blue)]">
                {ptConfig.programName} · Week {ptProgress.currentWeek}/{ptProgress.totalWeeks}
              </span>
              <span className="tabular-nums text-[var(--text-secondary)] font-semibold">
                {ptProgress.completedThisWeek}/{ptProgress.sessionsPerWeek} this wk ·{' '}
                {ptProgress.totalCompleted}/{ptProgress.totalTarget}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
              <div
                className="h-full bg-[var(--blue)] transition-all"
                style={{ width: `${ptProgress.completionPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
              <span className="truncate">
                {ptConfig.notes
                  ? `Clinician note: ${ptConfig.notes}`
                  : `${ptConfig.sessionsPerWeek}×/wk · ${ptConfig.durationWeeks} weeks`}
              </span>
              {onEditPtSettings && (
                <button
                  type="button"
                  onClick={onEditPtSettings}
                  className="underline text-[var(--text-secondary)] shrink-0"
                >
                  Edit PT Plan
                </button>
              )}
            </div>
          </div>
        )}

        {/* Hybrid Race Taper Banner */}
        {enduranceEnabled &&
          !isNonSplitDay &&
          bannerState.showTaperBanner &&
          hybridLookahead.reason && (
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]">
              <div className="text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--accent)]">Hybrid Plan:</span>{' '}
                {hybridLookahead.reason}
              </div>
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
            </div>
          )}

        {/* Combined Leg-Aware Pre-Long-Run Banner */}
        {enduranceEnabled &&
          !isNonSplitDay &&
          bannerState.showPreLongRunBanner &&
          bannerState.combinedReason && (
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]">
              <div className="text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--accent)]">Pre-Long-Run Tip:</span>{' '}
                {bannerState.combinedReason}
              </div>
              <button
                onClick={() => {
                  setEditedPreview(null);
                  onChangeModifier('pre_long_run');
                }}
                className="px-2 py-1 rounded-lg bg-[var(--amber-soft)] text-[var(--amber)] font-semibold shrink-0"
              >
                Use Pre-Long-Run
              </button>
            </div>
          )}

        {/* Passive Strava 7d Summary (when no Pre-Long-Run suggestion needed) */}
        {enduranceEnabled &&
          bannerState.showPassiveStravaSummary &&
          bannerState.passiveStravaText && (
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]">
              <div className="text-[var(--text-secondary)]">
                <span className="font-semibold text-[#FC4C02]">Powered by Strava · 7d:</span>{' '}
                {bannerState.passiveStravaText}
              </div>
            </div>
          )}

        {/* Session Training Modifier */}
        {!isNonSplitDay && (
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
        {settings.activeSplit === 'custom' && !isNonSplitDay && (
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
        {wearableRecoveryBanner && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
            {wearableRecoveryBanner}
          </div>
        )}
        <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-2">
            <span>
              {isMobilityDay
                ? leastReadyMuscles.length > 0
                  ? 'Recovery Focus · Least Ready'
                  : 'Full-Body Mobility Readiness'
                : isPtDay
                ? 'Prescribed Rehab Targets'
                : 'Target Muscle Readiness'}
            </span>
            <div className="flex items-center gap-2">
              <span>
                {previewWorkout.exercises.length} {isNonSplitDay ? 'drills' : 'lifts'}
              </span>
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

      {scheduledStrengthToday && (
          <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                <Calendar className="h-3 w-3" />
                Scheduled for Today
                {(scheduledStrengthToday.coachId ||
                  scheduledStrengthToday.source === 'coach') && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-white text-[9px] font-extrabold">
                    Assigned by Coach
                  </span>
                )}
                {scheduledStrengthToday.reminderEnabled && (
                  <span className="inline-flex items-center gap-0.5 ml-1">
                    <Bell className="h-3 w-3" />
                    {scheduledStrengthToday.reminderTime ?? '07:00'}
                  </span>
                )}
              </div>
              <div className="font-bold text-sm text-[var(--text-primary)] truncate mt-0.5">
                {scheduledStrengthToday.title}
              </div>
              {(scheduledStrengthToday.coachComment || scheduledStrengthToday.notes) && (
                <div className="text-[11px] text-[var(--text-secondary)] truncate">
                  {scheduledStrengthToday.coachComment || scheduledStrengthToday.notes}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const target =
                    loadedScheduledId === scheduledStrengthToday.id && editedPreview
                      ? editedPreview
                      : scheduledStrengthToday.strengthSnapshot ?? previewWorkout;
                  if (
                    hasActiveDraft &&
                    !window.confirm(
                      'You have an active workout in progress. Replace it and start this scheduled workout?'
                    )
                  ) {
                    return;
                  }
                  clearTrainPreviewDraft();
                  onStartWorkout({
                    ...target,
                    id: crypto.randomUUID(),
                    startedAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  });
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white font-bold text-[11px] flex items-center gap-1"
              >
                <Play className="h-3 w-3 fill-current" />
                Start Scheduled
              </button>
              {loadedScheduledId === scheduledStrengthToday.id ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditedPreview(null);
                    setLoadedScheduledId(null);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)]"
                  title="Recalculate fresh weights from progression engine"
                >
                  Refresh Targets
                </button>
              ) : (
                scheduledStrengthToday.strengthSnapshot && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        scheduledStrengthToday.strengthDayKey &&
                        (scheduledStrengthToday.strengthDayKey === MOBILITY_DAY_KEY ||
                          (ptEnabled &&
                            scheduledStrengthToday.strengthDayKey === PT_DAY_KEY) ||
                          split.days.some(
                            (d) => d.key === scheduledStrengthToday.strengthDayKey
                          ))
                      ) {
                        setSelectedDayKey(scheduledStrengthToday.strengthDayKey);
                      }
                      setEditedPreview(scheduledStrengthToday.strengthSnapshot ?? null);
                      setLoadedScheduledId(scheduledStrengthToday.id);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)]"
                  >
                    Load Lineup
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {/* Primary Mobile Start CTA + Schedule + Shuffle */}
      <div className="flex gap-2">
        <button
          onClick={handleStartCurrentPreview}
          className="flex-1 h-13 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg shadow-[var(--accent)]/20 active:scale-[0.99] transition"
        >
          <Play className="h-5 w-5 fill-current" />
          Start Workout
        </button>
        {onSavePlannedWorkout && (
          <button
            type="button"
            onClick={() => setShowScheduleModal(true)}
            className="h-13 px-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-lg shadow-blue-600/20 text-sm flex items-center gap-1.5 active:scale-95 transition"
            title="Schedule this workout for a chosen day"
          >
            <CalendarPlus className="h-4 w-4" />
            <span className="hidden sm:inline">Schedule</span>
          </button>
        )}
        {garminConnected &&
          onPushPreviewToGarmin &&
          selectedDayKey !== MOBILITY_DAY_KEY &&
          selectedDayKey !== PT_DAY_KEY && (
            <button
              type="button"
              disabled={garminPushing}
              onClick={async () => {
                setGarminPushing(true);
                setScheduledToast(null);
                try {
                  await onPushPreviewToGarmin(previewWorkout);
                  setScheduledToast(
                    `Sent "${previewWorkout.title}" to your Garmin Watch for today!`
                  );
                } catch (err) {
                  setScheduledToast(
                    err instanceof Error
                      ? err.message
                      : 'Unable to send workout to Garmin Watch.'
                  );
                } finally {
                  setGarminPushing(false);
                }
              }}
              className="h-13 px-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5 active:scale-95 transition disabled:opacity-50"
              title="Send this strength workout straight to your Garmin Watch for today"
              aria-label="Send to Garmin Watch"
            >
              <Watch className="h-4 w-4 text-[var(--blue)]" />
              <span className="hidden sm:inline">{garminPushing ? 'Syncing...' : 'Garmin'}</span>
            </button>
          )}
        <button
          onClick={handleRegenerate}
          className="h-13 px-3.5 sm:px-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5 active:scale-95 transition"
          title="Generate a fresh variation"
        >
          <RefreshCw className="h-4 w-4 text-[var(--accent)]" />
          <span className="hidden xs:inline sm:inline">Shuffle</span>
        </button>
      </div>
      </div>

      {/* ================= LOWER WORKSPACE: LINEUP + DESKTOP RIGHT RAIL ================= */}
      {scheduledToast && (
        <div className="rounded-xl border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--emerald)] flex items-center justify-between">
          <span>{scheduledToast}</span>
          <button
            type="button"
            onClick={() => setScheduledToast(null)}
            className="underline text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5 lg:items-start space-y-4 lg:space-y-0">
      {/* Generated Workout List */}
      <div
        data-no-ptr={dragId || swipeState ? 'true' : undefined}
        className={`space-y-2.5 ${dragId || swipeState ? 'select-none' : ''}`}
      >
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
              <span className="truncate">
                {isMobilityDay
                  ? 'Today’s Mobility Flow'
                  : isPtDay
                  ? settings.physicalTherapy?.programName?.trim() || 'Today’s PT Routine'
                  : 'Today’s Lineup (Compounds → Isolations)'}
              </span>
              {isRepeatingLast && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--blue-soft)] text-[var(--blue)] shrink-0">
                  Repeating Last
                </span>
              )}
            </h3>
            <p className="text-[10px] text-[var(--text-muted)] mt-0.5 pl-5 leading-snug">
              {useDesktopActions
                ? `Click lift for guide${
                    previewWorkout.exercises.length > 1 ? ' · Drag handle to reorder' : ''
                  }`
                : `Tap lift for guide · ${formatLineupSwipeHint(
                    swipeConfig,
                    previewWorkout.exercises.length > 1
                  )}`}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!useDesktopActions && onUpdateSwipeActions && (
              <button
                type="button"
                onClick={() => setShowSwipeConfig((prev) => !prev)}
                className={`text-xs font-semibold px-2 py-1 rounded-lg flex items-center gap-1 transition ${
                  showSwipeConfig
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
                aria-expanded={showSwipeConfig}
              >
                <SlidersHorizontal className="h-3 w-3" />
                Swipes
              </button>
            )}
            <button
              onClick={() => setSwapModal({ mode: 'add' })}
              className="text-xs font-semibold text-[var(--accent)] flex items-center gap-1 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Lift
            </button>
          </div>
        </div>

        {!useDesktopActions && showSwipeConfig && onUpdateSwipeActions && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-secondary)]">
                Customize Card Swipes
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSwipeActions({
                    lineupSwipeLeftAction: swipeConfig.right,
                    lineupSwipeRightAction: swipeConfig.left,
                  })
                }
                className="px-2 py-0.5 rounded-lg bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--accent)]"
              >
                Flip
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-muted)]">Swipe Left ←</span>
                <select
                  value={swipeConfig.left}
                  onChange={(e) =>
                    onUpdateSwipeActions({
                      lineupSwipeLeftAction: e.target.value as LineupSwipeAction,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                >
                  {LINEUP_SWIPE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-muted)]">Swipe Right →</span>
                <select
                  value={swipeConfig.right}
                  onChange={(e) =>
                    onUpdateSwipeActions({
                      lineupSwipeRightAction: e.target.value as LineupSwipeAction,
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                >
                  {LINEUP_SWIPE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        {removedUndo && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-secondary)] truncate">
              Removed <strong className="text-[var(--text-primary)]">{removedUndo.name}</strong>
            </span>
            <button
              type="button"
              onClick={handleUndoRemove}
              className="px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-semibold flex items-center gap-1 shrink-0"
            >
              <RotateCcw className="h-3 w-3" />
              Undo
            </button>
          </div>
        )}

        {previewWorkout.exercises.map((exRow, idx) => {
          const def = exerciseMap[exRow.exerciseId];
          if (!def) return null;
          const workingSets = exRow.sets.filter((s) => !s.isWarmup);
          const firstWorking = workingSets[0];
          const genEx = generatedWorkout.exercises.find(
            (g) => g.id === exRow.id || g.exerciseId === exRow.exerciseId
          );
          const genWorking = genEx?.sets.find((s) => !s.isWarmup);
          const currentWeight = firstWorking?.weight ?? 0;
          const currentReps = firstWorking?.reps ?? exRow.targetRepMin;
          const isTimed = isTimedExercise(def);
          const isTargetCustomized = Boolean(
            genWorking &&
              (genWorking.weight !== currentWeight || genWorking.reps !== currentReps)
          );
          const isEditingTarget = editingTargetExId === exRow.exerciseId;
          const activeTargetDraft =
            targetInputDraft?.exerciseId === exRow.exerciseId ? targetInputDraft : null;
          const weightStep = getManualWeightStep(def, settings.units);
          const repStep = isTimed ? 5 : 1;
          const repMinFloor = isTimed ? 5 : 1;
          const weightUnitLabel =
            def.loadType === 'bodyweight_plus'
              ? `+${settings.units} BW`
              : def.loadType === 'dumbbell'
              ? `${settings.units} ${def.dumbbellMode === 'single' ? '(1 DB)' : 'ea'}`
              : settings.units;
          const applyTargetUpdate = (
            patch: { weight?: number; reps?: number },
            syncDraft = false
          ) => {
            setEditedPreview((prev) =>
              applyWorkoutExerciseTargetOverride({
                workout: prev ?? generatedWorkout,
                exRowId: exRow.id,
                weight: patch.weight,
                reps: patch.reps,
                exerciseMap,
                settings: effectiveSettings,
              })
            );
            if (syncDraft) {
              setTargetInputDraft({
                exerciseId: exRow.exerciseId,
                weight: String(patch.weight !== undefined ? patch.weight : currentWeight),
                reps: String(patch.reps !== undefined ? patch.reps : currentReps),
              });
            }
          };
          const handleResetTarget = () => {
            if (!genEx) return;
            const resetWeight = genWorking?.weight ?? 0;
            const resetReps = genWorking?.reps ?? genEx.targetRepMin;
            setEditedPreview((prev) => {
              const base = prev ?? generatedWorkout;
              const nextExercises = base.exercises.map((e) =>
                e.id === exRow.id || e.exerciseId === exRow.exerciseId
                  ? {
                      ...e,
                      targetRepMin: genEx.targetRepMin,
                      targetRepMax: genEx.targetRepMax,
                      sets: genEx.sets.map((s) => ({ ...s })),
                      updatedAt: new Date().toISOString(),
                    }
                  : e
              );
              return { ...base, exercises: nextExercises };
            });
            setTargetInputDraft({
              exerciseId: exRow.exerciseId,
              weight: String(resetWeight),
              reps: String(resetReps),
            });
          };
          const isPinned = Boolean(preferences[exRow.exerciseId]?.pinned);
          const isDragging = dragId === exRow.id;
          const activeSwipe = swipeState?.id === exRow.id ? swipeState : null;
          const isSwiping = Boolean(activeSwipe);

          const renderSwipeBadge = () => {
            if (!activeSwipe || activeSwipe.action === 'none') return null;
            if (activeSwipe.action === 'swap') {
              return (
                <span
                  className={`flex items-center gap-1.5 text-xs font-bold transition-transform ${
                    activeSwipe.isArmed ? 'scale-105' : ''
                  }`}
                >
                  <ArrowLeftRight className="h-4 w-4" />
                  Exchange
                </span>
              );
            }
            if (activeSwipe.action === 'remove') {
              return (
                <span
                  className={`flex items-center gap-1.5 text-xs font-bold transition-transform ${
                    activeSwipe.isArmed ? 'scale-105' : ''
                  }`}
                >
                  <Trash2 className="h-4 w-4" />
                  {activeSwipe.isBlocked ? 'Keep 1 lift' : 'Remove'}
                </span>
              );
            }
            return (
              <span
                className={`flex items-center gap-1.5 text-xs font-bold transition-transform ${
                  activeSwipe.isArmed ? 'scale-105' : ''
                }`}
              >
                <Pin className="h-4 w-4" />
                {isPinned ? 'Unpin' : 'Pin'}
              </span>
            );
          };

          const backdropColor = !activeSwipe || activeSwipe.action === 'none'
            ? ''
            : activeSwipe.isBlocked
            ? 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
            : activeSwipe.action === 'remove'
            ? 'bg-red-500 text-white'
            : activeSwipe.action === 'pin'
            ? 'bg-[var(--blue)] text-white'
            : 'bg-amber-400 text-slate-950';

          return (
            <div
              key={exRow.id}
              className={`relative rounded-2xl ${isDragging ? '' : 'overflow-hidden'}`}
            >
              {activeSwipe && activeSwipe.direction && activeSwipe.action !== 'none' && (
                <div
                  className={`absolute inset-0 flex items-center px-4 ${
                    activeSwipe.direction === 'left' ? 'justify-end' : 'justify-start'
                  } ${backdropColor}`}
                >
                  {renderSwipeBadge()}
                </div>
              )}
              <div
                ref={(el) => {
                  if (el) itemRefs.current.set(exRow.id, el);
                  else itemRefs.current.delete(exRow.id);
                }}
                role="button"
                tabIndex={0}
                aria-label={`View form guide and history for ${def.name}`}
                onClick={(e) => {
                  if (
                    (e.target as HTMLElement | null)?.closest(
                      'button, input, label, [data-no-card-open="true"]'
                    )
                  ) {
                    return;
                  }
                  if (Date.now() < suppressClickUntilRef.current) return;
                  setDetailExRowId(exRow.id);
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setDetailExRowId(exRow.id);
                  }
                }}
                onPointerDown={(e) => startCardHold(exRow.id, e, false)}
                onContextMenu={(e) => {
                  if (
                    gestureRef.current.pendingId ||
                    gestureRef.current.activeId ||
                    gestureRef.current.swipeId
                  ) {
                    e.preventDefault();
                  }
                }}
                style={
                  isDragging
                    ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)` }
                    : isSwiping && activeSwipe
                    ? { transform: `translate3d(${activeSwipe.offsetX}px, 0, 0)` }
                    : undefined
                }
                className={`relative rounded-2xl border bg-[var(--bg-card)] p-3.5 lg:p-4 flex flex-col touch-pan-y select-none ${
                  isSwiping ? '' : 'transition-[transform,box-shadow] duration-200 ease-out'
                } ${
                  exRow.supersetGroup
                    ? 'border-l-4 border-l-[var(--blue)] border-[var(--border-subtle)]'
                    : 'border-[var(--border-subtle)]'
                } ${
                  isDragging
                    ? 'z-20 shadow-2xl border-[var(--accent)] ring-2 ring-[var(--accent)]/35 cursor-grabbing'
                    : 'cursor-pointer hover:border-[var(--accent)]/40'
                }`}
              >
              <div className="flex items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="hidden lg:flex h-6 w-6 rounded-lg bg-[var(--bg-surface)] text-[10px] font-bold tabular-nums text-[var(--text-muted)] items-center justify-center shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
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

                {(() => {
                  const poseMedia = getExercisePoseMedia(
                    def.id,
                    settings.showExerciseImages ?? true
                  );
                  return poseMedia ? (
                    <img
                      src={poseMedia.src}
                      alt={poseMedia.alt}
                      loading="lazy"
                      className="h-12 w-16 rounded-lg object-cover border border-[var(--border-subtle)] bg-[#F4F6FA] shrink-0"
                    />
                  ) : null;
                })()}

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
                          : def.movementPattern === 'physical_therapy'
                          ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                          : def.category === 'compound'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {def.movementPattern === 'mobility'
                        ? 'mobility'
                        : def.movementPattern === 'physical_therapy'
                        ? 'PT'
                        : def.category}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {isTimedExercise(def)
                        ? `${workingSets.length} × ${exRow.targetRepMin}–${exRow.targetRepMax}s · ${formatRest(
                            exRow.restSec
                          )}`
                        : `${workingSets.length} × ${exRow.targetRepMin}–${exRow.targetRepMax} · ${formatRest(
                            exRow.restSec
                          )}`}
                    </span>
                  </div>

                  <div className="font-semibold text-sm truncate">{def.name}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <button
                      type="button"
                      data-no-card-open="true"
                      aria-expanded={isEditingTarget}
                      aria-label={`Adjust target weight and reps for ${def.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isEditingTarget) {
                          setEditingTargetExId(null);
                          setTargetInputDraft(null);
                        } else {
                          setEditedPreview((prev) => prev ?? generatedWorkout);
                          setEditingTargetExId(exRow.exerciseId);
                          setTargetInputDraft({
                            exerciseId: exRow.exerciseId,
                            weight: String(currentWeight),
                            reps: String(currentReps),
                          });
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs tabular-nums border transition ${
                        isEditingTarget || isTargetCustomized
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)] font-semibold'
                          : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)] hover:border-[var(--accent)]/40 hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Dumbbell className="h-3 w-3 shrink-0 opacity-80" />
                      <span>
                        {isTimed
                          ? `Hold: ${currentReps}s per set`
                          : def.movementPattern === 'physical_therapy' && currentWeight === 0
                          ? `Prescribed: ${workingSets.length} × ${currentReps} reps`
                          : `Target: ${formatWeightDisplay(
                              currentWeight,
                              def.loadType,
                              settings.units,
                              def.dumbbellMode
                            )} × ${currentReps}`}
                      </span>
                      {isTargetCustomized && (
                        <span className="text-[10px] font-bold uppercase tracking-wide">
                          Edited
                        </span>
                      )}
                      <SlidersHorizontal className="h-3 w-3 shrink-0 opacity-70" />
                    </button>
                    {exRow.targetRangeLabel && !isMobilityDay && !isPtDay && (
                      <span
                        className={`text-[11px] tabular-nums ${
                          exRow.progressionBadge === 'up_weight'
                            ? 'text-[var(--emerald)] font-medium'
                            : exRow.progressionBadge === 'up_reps'
                            ? 'text-[var(--blue)] font-medium'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        Shoot for {exRow.targetRangeLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {useDesktopActions && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSwapModal({ mode: 'swap', targetExRowId: exRow.id })}
                      className="h-9 w-8 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] flex items-center justify-center shrink-0 transition"
                      aria-label={`Exchange ${def.name}`}
                      title="Exchange exercise"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={previewWorkout.exercises.length <= 1}
                      onClick={() => executeSwipeAction(exRow.id, 'remove')}
                      className="h-9 w-8 rounded-xl bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center shrink-0 transition"
                      aria-label={`Delete ${def.name}`}
                      title={
                        previewWorkout.exercises.length > 1
                          ? 'Remove exercise'
                          : 'Keep at least 1 exercise'
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePreference(exRow.exerciseId, { pinned: !isPinned })
                  }
                  className={`h-9 w-8 rounded-xl flex items-center justify-center shrink-0 transition ${
                    isPinned
                      ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                  aria-label={isPinned ? `Unpin ${def.name}` : `Pin ${def.name}`}
                  title={isPinned ? 'Unpin staple exercise' : 'Pin as staple exercise'}
                >
                  <Pin className="h-3.5 w-3.5" />
                </button>
              </div>
              </div>

              {isEditingTarget && (
                <div
                  data-no-card-open="true"
                  className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2.5 cursor-default"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    {def.movementPattern !== 'mobility' && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                          Weight
                        </span>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              applyTargetUpdate(
                                {
                                  weight: Math.max(
                                    0,
                                    Math.round((currentWeight - weightStep) * 100) / 100
                                  ),
                                },
                                true
                              )
                            }
                            className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-95"
                            aria-label={`Decrease target weight by ${weightStep} ${settings.units}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step={weightStep}
                            aria-label={`Target weight for ${def.name}`}
                            value={activeTargetDraft ? activeTargetDraft.weight : String(currentWeight)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setTargetInputDraft({
                                exerciseId: exRow.exerciseId,
                                weight: raw,
                                reps: activeTargetDraft?.reps ?? String(currentReps),
                              });
                              if (raw.trim() !== '' && !raw.endsWith('.')) {
                                const parsed = Number(raw);
                                if (Number.isFinite(parsed) && parsed >= 0) {
                                  applyTargetUpdate({ weight: parsed });
                                }
                              }
                            }}
                            onBlur={() => {
                              const raw = activeTargetDraft?.weight ?? String(currentWeight);
                              const parsed = Number(raw);
                              if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
                                setTargetInputDraft({
                                  exerciseId: exRow.exerciseId,
                                  weight: String(currentWeight),
                                  reps: activeTargetDraft?.reps ?? String(currentReps),
                                });
                              } else {
                                const normalized = Math.round(parsed * 100) / 100;
                                applyTargetUpdate({ weight: normalized }, true);
                              }
                            }}
                            className="w-16 h-8 text-center rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-bold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              applyTargetUpdate(
                                {
                                  weight: Math.round((currentWeight + weightStep) * 100) / 100,
                                },
                                true
                              )
                            }
                            className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-95"
                            aria-label={`Increase target weight by ${weightStep} ${settings.units}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {weightUnitLabel}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                        {isTimed ? 'Hold' : 'Reps'}
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            applyTargetUpdate(
                              { reps: Math.max(repMinFloor, currentReps - repStep) },
                              true
                            )
                          }
                          className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-95"
                          aria-label={`Decrease target ${isTimed ? 'seconds' : 'reps'} by ${repStep}`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={repMinFloor}
                          max={300}
                          step={repStep}
                          aria-label={`Target ${isTimed ? 'seconds' : 'reps'} for ${def.name}`}
                          value={activeTargetDraft ? activeTargetDraft.reps : String(currentReps)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setTargetInputDraft({
                              exerciseId: exRow.exerciseId,
                              weight: activeTargetDraft?.weight ?? String(currentWeight),
                              reps: raw,
                            });
                            if (raw.trim() !== '') {
                              const parsed = Number(raw);
                              if (Number.isFinite(parsed) && parsed >= 1) {
                                applyTargetUpdate({
                                  reps: Math.min(300, Math.round(parsed)),
                                });
                              }
                            }
                          }}
                          onBlur={() => {
                            const raw = activeTargetDraft?.reps ?? String(currentReps);
                            const parsed = Number(raw);
                            if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 1) {
                              const clamped = Math.max(repMinFloor, currentReps);
                              setTargetInputDraft({
                                exerciseId: exRow.exerciseId,
                                weight: activeTargetDraft?.weight ?? String(currentWeight),
                                reps: String(clamped),
                              });
                            } else {
                              const clamped = Math.max(
                                repMinFloor,
                                Math.min(300, Math.round(parsed))
                              );
                              applyTargetUpdate({ reps: clamped }, true);
                            }
                          }}
                          className="w-14 h-8 text-center rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-bold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            applyTargetUpdate(
                              { reps: Math.min(300, currentReps + repStep) },
                              true
                            )
                          }
                          className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-95"
                          aria-label={`Increase target ${isTimed ? 'seconds' : 'reps'} by ${repStep}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {isTimed ? 'sec' : 'reps'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isTimed &&
                      exRow.suggestedWeightMax !== undefined &&
                      genWorking &&
                      exRow.suggestedWeightMax > genWorking.weight &&
                      [genWorking.weight, exRow.suggestedWeightMax].map((presetW) => {
                        const activePreset = currentWeight === presetW;
                        return (
                          <button
                            key={presetW}
                            type="button"
                            onClick={() => applyTargetUpdate({ weight: presetW }, true)}
                            className={`h-7 px-2 rounded-lg text-[11px] font-semibold tabular-nums border transition ${
                              activePreset
                                ? 'bg-[var(--emerald-soft)] border-[var(--emerald)]/40 text-[var(--emerald)]'
                                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {formatWeightDisplay(
                              presetW,
                              def.loadType,
                              settings.units,
                              def.dumbbellMode
                            )}
                          </button>
                        );
                      })}
                    {isTargetCustomized && genEx && (
                      <button
                        type="button"
                        onClick={handleResetTarget}
                        className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTargetExId(null);
                        setTargetInputDraft(null);
                      }}
                      className="h-7 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-semibold"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Studio Right Rail: Target Readiness Bars + Upcoming Scheduled + Last Session */}
      <aside className="hidden lg:flex lg:flex-col gap-4 lg:sticky lg:top-6">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-secondary)]">
              Target Muscle Readiness
            </span>
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {targetMuscles.length} groups
            </span>
          </div>
          <div className="space-y-2">
            {targetMuscles.map((m) => {
              const f = freshness[m];
              const isHov = hoveredMuscle === m;
              const barColor =
                f.freshnessPct >= 80
                  ? 'bg-[var(--emerald)]'
                  : f.freshnessPct >= 50
                  ? 'bg-[var(--amber)]'
                  : 'bg-[var(--accent)]';
              return (
                <div
                  key={m}
                  onMouseEnter={() => setHoveredMuscle(m)}
                  onMouseLeave={() => setHoveredMuscle(null)}
                  className={`rounded-xl px-3 py-2 border transition cursor-default ${
                    isHov
                      ? 'bg-[var(--bg-input)] border-[var(--accent)]/60'
                      : 'bg-[var(--bg-surface)] border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold">{MUSCLE_LABELS[m]}</span>
                    <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                      {f.freshnessPct}% · {f.weeklyWorkingSets} sets/7d
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--bg-card)] overflow-hidden">
                    <div
                      className={`h-full ${barColor} transition-all`}
                      style={{ width: `${f.freshnessPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
              Scheduled Workouts
            </span>
            {onSavePlannedWorkout && (
              <button
                type="button"
                onClick={() => setShowScheduleModal(true)}
                className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
              >
                + Schedule
              </button>
            )}
          </div>
          {upcomingScheduledStrength.length > 0 ? (
            <div className="space-y-1.5">
              {upcomingScheduledStrength.map((pw) => {
                const isToday = pw.scheduledDate === todayDateStr;
                const isLoaded = loadedScheduledId === pw.id;
                return (
                  <div
                    key={pw.id}
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                      isLoaded
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/40'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate flex items-center gap-1.5">
                        <span>{pw.title}</span>
                        {pw.reminderEnabled && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold shrink-0"
                            title={`Reminder at ${pw.reminderTime ?? '07:00'}`}
                          >
                            <Bell className="h-2.5 w-2.5" />
                            {pw.reminderTime ?? '07:00'}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {isToday
                          ? 'Today'
                          : new Date(`${pw.scheduledDate}T12:00:00`).toLocaleDateString('en-US', {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                            })}
                        {pw.strengthSnapshot?.exercises?.length
                          ? ` · ${pw.strengthSnapshot.exercises.length} ${
                              pw.sport === 'mobility' || pw.sport === 'physical_therapy'
                                ? 'drills'
                                : 'lifts'
                            } saved`
                          : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            pw.strengthDayKey &&
                            (pw.strengthDayKey === MOBILITY_DAY_KEY ||
                              (ptEnabled && pw.strengthDayKey === PT_DAY_KEY) ||
                              split.days.some((d) => d.key === pw.strengthDayKey))
                          ) {
                            setSelectedDayKey(pw.strengthDayKey);
                          }
                          setEditedPreview(pw.strengthSnapshot ?? null);
                          setLoadedScheduledId(pw.id);
                        }}
                        className="px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)]"
                      >
                        {isLoaded ? 'Loaded' : 'Load'}
                      </button>
                      {onDeletePlannedWorkout && (
                        <button
                          type="button"
                          onClick={() => {
                            if (loadedScheduledId === pw.id) {
                              setLoadedScheduledId(null);
                              setEditedPreview(null);
                            }
                            onDeletePlannedWorkout(pw.id);
                          }}
                          className="h-7 w-7 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400"
                          aria-label={`Remove ${pw.title}`}
                          title="Remove scheduled workout"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Assign this lineup to any upcoming date with an optional reminder notification.
            </p>
          )}
        </div>

        {lastMatchingWorkout && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-secondary)]">
                Last Benchmark
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {new Date(
                  lastMatchingWorkout.completedAt ?? lastMatchingWorkout.startedAt
                ).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </span>
            </div>
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                {lastMatchingWorkout.title}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                {Math.max(1, Math.round((lastMatchingWorkout.durationSec || 0) / 60))}m ·{' '}
                {Math.round(lastMatchingWorkout.totalVolume || 0).toLocaleString()}{' '}
                {settings.units}
              </div>
            </div>
            <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)] text-[11px]">
              {lastMatchingWorkout.exercises.slice(0, 3).map((ex) => {
                const d = exerciseMap[ex.exerciseId];
                const done = ex.sets.filter((s) => !s.isWarmup && s.completed);
                const top = done[0];
                if (!d || !top) return null;
                return (
                  <div key={ex.id} className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)] truncate">{d.name}</span>
                    <span className="font-semibold tabular-nums shrink-0 text-[var(--text-primary)]">
                      {formatWeightDisplay(top.weight, d.loadType, settings.units, d.dumbbellMode)}{' '}
                      × {top.reps}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </aside>
      </div>

      {/* Mobile-only Scheduled Workouts Card */}
      {upcomingScheduledStrength.length > 0 && (
        <div className="lg:hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
              Scheduled Workouts
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {upcomingScheduledStrength.length} upcoming
            </span>
          </div>
          <div className="space-y-1.5">
            {upcomingScheduledStrength.map((pw) => {
              const isToday = pw.scheduledDate === todayDateStr;
              const isLoaded = loadedScheduledId === pw.id;
              return (
                <div
                  key={pw.id}
                  className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                    isLoaded
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/40'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate flex items-center gap-1.5">
                      <span>{pw.title}</span>
                      {pw.reminderEnabled && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold shrink-0">
                          <Bell className="h-2.5 w-2.5" />
                          {pw.reminderTime ?? '07:00'}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {isToday
                        ? 'Today'
                        : new Date(`${pw.scheduledDate}T12:00:00`).toLocaleDateString('en-US', {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                          })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          pw.strengthDayKey &&
                          (pw.strengthDayKey === MOBILITY_DAY_KEY ||
                            (ptEnabled && pw.strengthDayKey === PT_DAY_KEY) ||
                            split.days.some((d) => d.key === pw.strengthDayKey))
                        ) {
                          setSelectedDayKey(pw.strengthDayKey);
                        }
                        setEditedPreview(pw.strengthSnapshot ?? null);
                        setLoadedScheduledId(pw.id);
                      }}
                      className="px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)]"
                    >
                      {isLoaded ? 'Loaded' : 'Load'}
                    </button>
                    {onDeletePlannedWorkout && (
                      <button
                        type="button"
                        onClick={() => {
                          if (loadedScheduledId === pw.id) {
                            setLoadedScheduledId(null);
                            setEditedPreview(null);
                          }
                          onDeletePlannedWorkout(pw.id);
                        }}
                        className="h-7 w-7 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400"
                        aria-label={`Remove ${pw.title}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {detailExRow && detailDef && (
        <LiftDetailModal
          exercise={detailDef}
          workoutExercise={detailExRow}
          settings={settings}
          completedWorkouts={completedWorkouts}
          preference={preferences[detailDef.id]}
          onUpdatePreference={onUpdatePreference}
          onSwap={() => {
            const id = detailExRow.id;
            setDetailExRowId(null);
            setSwapModal({ mode: 'swap', targetExRowId: id });
          }}
          onRemove={
            previewWorkout.exercises.length > 1
              ? () => {
                  const id = detailExRow.id;
                  setDetailExRowId(null);
                  executeSwipeAction(id, 'remove');
                }
              : undefined
          }
          onClose={() => setDetailExRowId(null)}
        />
      )}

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

      {showScheduleModal && onSavePlannedWorkout && (
        <ScheduleWorkoutModal
          previewWorkout={previewWorkout}
          isMobilityDay={isMobilityDay}
          isPtDay={isPtDay}
          exerciseMap={exerciseMap}
          existingPlannedWorkouts={plannedWorkouts}
          settings={settings}
          completedWorkouts={completedWorkouts}
          preferences={preferences}
          customExercises={customExercises}
          muscleFreshness={freshness}
          stravaRuns={stravaRuns}
          isSignedIn={isSignedIn}
          canUseCloudSync={canUseCloudSync}
          billingEnforced={billingEnforced}
          onOpenBilling={onOpenBilling}
          onSchedule={(planned) => {
            onSavePlannedWorkout(planned);
            const dateLabel = new Date(`${planned.scheduledDate}T12:00:00`).toLocaleDateString(
              'en-US',
              { weekday: 'short', month: 'short', day: 'numeric' }
            );
            setScheduledToast(
              planned.reminderEnabled
                ? `Scheduled "${planned.title}" for ${dateLabel} with a ${planned.reminderTime ?? '07:00'} reminder.`
                : `Scheduled "${planned.title}" for ${dateLabel}.`
            );
          }}
          onScheduleBatch={(items) => {
            if (onBatchSavePlannedWorkouts) {
              onBatchSavePlannedWorkouts(items);
            } else {
              for (const item of items) onSavePlannedWorkout(item);
            }
            const hasDeload = items.some((i) => i.title.includes('(Deload)'));
            setScheduledToast(
              `Scheduled ${items.length} recurring workouts${hasDeload ? ' (with every-4-week deload recovery weeks)' : ''}.`
            );
          }}
          onClose={() => setShowScheduleModal(false)}
        />
      )}
    </div>
  );
}
