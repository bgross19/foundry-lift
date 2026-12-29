import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Bell,
  Bike,
  BookmarkPlus,
  Calculator,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Footprints,
  Link2,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Unlink,
  Users,
  Watch,
} from 'lucide-react';
import {
  addDaysToDateString,
  diffDaysDateString,
  formatShortCalendarDate,
  getWeekStartDateString,
  parseLocalDateNoon,
  toLocalDateString,
} from '../engine/hybridPlan';
import {
  applySavedWeekRoutineToWeek,
  buildSavedWeekRoutineFromWeek,
  computeBlockMileageSeries,
  copyPreviousWeekRuns,
  getActivePlanProgress,
  getMonthCalendarWeeks,
} from '../engine/runPlans';
import {
  BIKE_WORKOUT_TEMPLATES,
  estimateRunWorkoutTotals,
  formatDistanceMeters,
  formatPace,
  formatPaceRange,
  formatStepSummary,
  getEffectiveRunUnit,
  RUN_WORKOUT_TEMPLATES,
} from '../engine/runningZones';
import {
  getStravaActivitySport,
  isEndurancePlannedSport,
} from '../lib/enduranceSports';
import { downloadBinaryFile, formatDuration } from '../lib/format';
import {
  formatStravaActualSummary,
  getEnduranceActivityExternalUrl,
  getStravaRunsByDate,
  getUnlinkedStravaRunsForWeek,
  getWeeklyStravaMeters,
  isGarminActivityId,
  isGarminRunSummary,
} from '../lib/stravaPlanMatch';
import { cleanTempoHqWorkoutNotes } from '../lib/tempohqClient';
import type { CoachAthleteLink } from '../types/coach';
import type {
  PlannedWorkout,
  RunDistanceUnit,
  RunningPaceProfile,
} from '../types/running';
import type { StravaRunSummary, UserSettings, Workout } from '../types/workout';
import { PaceZonesModal } from '../components/PaceZonesModal';
import { RunPlansModal } from '../components/RunPlansModal';
import { RunWorkoutModal } from '../components/RunWorkoutModal';

interface Props {
  settings: UserSettings;
  plannedWorkouts: PlannedWorkout[];
  completedWorkouts: Workout[];
  activeCoaches?: CoachAthleteLink[];
  intervalsConnected?: boolean;
  garminConnected?: boolean;
  appleWatchSupported?: boolean;
  wahooConnected?: boolean;
  tempoHqConnected?: boolean;
  onSyncTempoHq?: () => Promise<void>;
  onSavePlannedWorkout: (workout: PlannedWorkout) => void;
  onDeletePlannedWorkout: (plannedId: string) => void;
  onBatchUpdatePlannedWorkouts?: (
    upserts: PlannedWorkout[],
    deleteIds: string[]
  ) => void;
  onUpdateSettings?: (patch: Partial<UserSettings>) => void;
  onSavePaceZones: (profile: RunningPaceProfile | null, unit: RunDistanceUnit) => void;
  onStartPrescribedLift?: (strengthDayKey?: string, plannedWorkoutId?: string) => void;
  onPushRunToIntervals?: (workout: PlannedWorkout) => Promise<void>;
  onPushRunToGarmin?: (workout: PlannedWorkout) => Promise<void>;
  onPushRunToAppleWatch?: (workout: PlannedWorkout) => Promise<void>;
  onPushRunToWahoo?: (workout: PlannedWorkout) => Promise<void>;
  stravaRuns?: StravaRunSummary[];
  stravaConnected?: boolean;
  onRefreshStravaRuns?: () => Promise<void>;
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const PRIORITY_BADGES: Record<string, { label: string; className: string }> = {
  race: {
    label: 'Race Day',
    className: 'bg-red-500/15 text-red-500',
  },
  long_run: {
    label: 'Long Run',
    className: 'bg-[var(--amber-soft)] text-[var(--amber)]',
  },
  key: {
    label: 'Key Workout',
    className: 'bg-[var(--accent-soft)] text-[var(--accent)]',
  },
  easy: {
    label: 'Easy',
    className: 'bg-[var(--bg-surface)] text-[var(--text-secondary)]',
  },
};

export function PlanView({
  settings,
  plannedWorkouts,
  completedWorkouts,
  activeCoaches = [],
  intervalsConnected = false,
  garminConnected = false,
  appleWatchSupported = false,
  wahooConnected = false,
  tempoHqConnected = false,
  onSyncTempoHq,
  onSavePlannedWorkout,
  onDeletePlannedWorkout,
  onBatchUpdatePlannedWorkouts,
  onUpdateSettings,
  onSavePaceZones,
  onStartPrescribedLift,
  onPushRunToIntervals,
  onPushRunToGarmin,
  onPushRunToAppleWatch,
  onPushRunToWahoo,
  stravaRuns = [],
  stravaConnected = false,
  onRefreshStravaRuns,
}: Props) {
  const todayStr = toLocalDateString();
  const unit = getEffectiveRunUnit(settings);
  const paceProfile = settings.runningPaceProfile ?? null;

  const showRun = Boolean(settings.runnerFeaturesEnabled);
  const showBike = Boolean(settings.cyclingFeaturesEnabled);
  const showBoth = showRun && showBike;
  const ftpWatts = settings.cyclingFtpWatts ?? null;

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [weekStart, setWeekStart] = useState<string>(() => getWeekStartDateString(todayStr));
  const [editingWorkout, setEditingWorkout] = useState<PlannedWorkout | null>(null);
  const [showRunModal, setShowRunModal] = useState(false);
  const [modalDefaultSport, setModalDefaultSport] = useState<'run' | 'bike'>(() =>
    showBike && !showRun ? 'bike' : 'run'
  );
  const [templateSport, setTemplateSport] = useState<'run' | 'bike'>(() =>
    showBike && !showRun ? 'bike' : 'run'
  );
  const [showZonesModal, setShowZonesModal] = useState(false);
  const [viewMode, setViewMode] = useState<'week' | 'month'>('week');
  const [dragWorkoutId, setDragWorkoutId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [plansModalTab, setPlansModalTab] = useState<'browse' | 'partner' | 'active' | null>(null);
  const [fitFeedback, setFitFeedback] = useState<string | null>(null);
  const [feedbackOpenId, setFeedbackOpenId] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [routinesOpen, setRoutinesOpen] = useState(false);
  const [routineNameDraft, setRoutineNameDraft] = useState('');
  const [confirmClearWeek, setConfirmClearWeek] = useState(false);
  const [rpeDraft, setRpeDraft] = useState<number>(6);
  const [commentDraft, setCommentDraft] = useState<string>('');
  const [pushingId, setPushingId] = useState<string | null>(null);
  const [syncingStrava, setSyncingStrava] = useState(false);
  const [syncingTempoHq, setSyncingTempoHq] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);

  const todayWeekStart = getWeekStartDateString(todayStr);
  const weekDates = useMemo(
    () => WEEKDAY_LABELS.map((_, idx) => addDaysToDateString(weekStart, idx)),
    [weekStart]
  );
  const weekEnd = weekDates[6];
  const linkedStravaRunIds = useMemo(
    () =>
      new Set(
        plannedWorkouts
          .map((p) => p.completedStravaActivityId)
          .filter((id): id is number => id != null)
      ),
    [plannedWorkouts]
  );

  const liftCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of completedWorkouts) {
      if (!w.completedAt) continue;
      const d = toLocalDateString(new Date(w.completedAt));
      map.set(d, (map.get(d) ?? 0) + 1);
    }
    return map;
  }, [completedWorkouts]);

  const plannedByDate = useMemo(() => {
    const map = new Map<string, PlannedWorkout[]>();
    for (const pw of plannedWorkouts) {
      const list = map.get(pw.scheduledDate) ?? [];
      list.push(pw);
      map.set(pw.scheduledDate, list);
    }
    return map;
  }, [plannedWorkouts]);

  const weekWorkouts = useMemo(
    () =>
      plannedWorkouts
        .filter((pw) => pw.scheduledDate >= weekStart && pw.scheduledDate <= weekEnd)
        .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)),
    [plannedWorkouts, weekStart, weekEnd]
  );

  const activeTemplateSport: 'run' | 'bike' = showBoth
    ? templateSport
    : showBike
    ? 'bike'
    : 'run';

  const weeklyPlannedMeters = useMemo(
    () =>
      weekWorkouts.reduce((sum, pw) => {
        if (!isEndurancePlannedSport(pw.sport)) return sum;
        const est = pw.steps?.length
          ? estimateRunWorkoutTotals(pw.steps, paceProfile, pw.sport).distanceMeters
          : pw.estimatedDistanceMeters ?? 0;
        return sum + (est || 0);
      }, 0),
    [weekWorkouts, paceProfile]
  );

  const activePlan = settings.activeRunPlan ?? null;
  const activePlanProgress = useMemo(
    () => (activePlan ? getActivePlanProgress(activePlan, todayStr) : null),
    [activePlan, todayStr]
  );
  const monthCalendar = useMemo(() => getMonthCalendarWeeks(weekStart), [weekStart]);
  const monthPhaseByMonday = useMemo(
    () => new Map((activePlan?.weekPhases ?? []).map((wp) => [wp.mondayDate, wp])),
    [activePlan]
  );
  const savedRoutines = settings.savedRunWeekRoutines ?? [];

  const blockMileageSeries = useMemo(
    () =>
      computeBlockMileageSeries({
        plannedWorkouts,
        stravaRuns,
        anchorWeekStart: weekStart,
        activePlan,
        paceProfile,
        windowWeeks: 6,
        sportFilter: activeTemplateSport,
      }),
    [plannedWorkouts, stravaRuns, weekStart, activePlan, paceProfile, activeTemplateSport]
  );
  const maxBlockMeters = useMemo(
    () =>
      Math.max(
        1,
        ...blockMileageSeries.map((pt) => Math.max(pt.plannedMeters, pt.actualMeters))
      ),
    [blockMileageSeries]
  );

  const applyBatchWorkouts = (upserts: PlannedWorkout[], deleteIds: string[]) => {
    if (onBatchUpdatePlannedWorkouts) {
      onBatchUpdatePlannedWorkouts(upserts, deleteIds);
      return;
    }
    for (const delId of deleteIds) {
      onDeletePlannedWorkout(delId);
    }
    for (const up of upserts) {
      onSavePlannedWorkout(up);
    }
  };

  const handleShiftViewedMonth = (deltaMonths: number) => {
    const dt = parseLocalDateNoon(weekStart);
    const nextFirst = new Date(dt.getFullYear(), dt.getMonth() + deltaMonths, 1, 12, 0, 0, 0);
    const nextDate = toLocalDateString(nextFirst);
    setWeekStart(getWeekStartDateString(nextDate));
    setSelectedDate(nextDate);
  };

  const handleDropWorkoutOnDate = (targetDate: string, droppedId?: string) => {
    const targetId = droppedId || dragWorkoutId;
    setDragWorkoutId(null);
    setDragOverDate(null);
    if (!targetId) return;
    const targetPw = plannedWorkouts.find((p) => p.id === targetId);
    if (!targetPw || targetPw.scheduledDate === targetDate) return;
    onSavePlannedWorkout({
      ...targetPw,
      scheduledDate: targetDate,
      updatedAt: new Date().toISOString(),
    });
    setSelectedDate(targetDate);
    setWeekStart(getWeekStartDateString(targetDate));
    setFitFeedback(`Moved "${targetPw.title}" to ${formatShortCalendarDate(targetDate)}.`);
  };

  const handleCopyPreviousWeek = (overrideTargetWeekStart?: string) => {
    const targetWs =
      typeof overrideTargetWeekStart === 'string' ? overrideTargetWeekStart : weekStart;
    const res = copyPreviousWeekRuns({
      plannedWorkouts,
      targetWeekStart: targetWs,
      overwriteConflicts: false,
    });
    if (res.copiedCount === 0) {
      setFitFeedback(
        res.skippedCount > 0
          ? 'Target week already has planned runs on those days.'
          : 'No runs found in the previous week to copy.'
      );
      return;
    }
    applyBatchWorkouts(res.workoutsToUpsert, res.workoutIdsToDelete);
    setFitFeedback(
      `Copied ${res.copiedCount} run${res.copiedCount === 1 ? '' : 's'} into week of ${formatShortCalendarDate(targetWs)}${
        res.skippedCount > 0 ? ` (${res.skippedCount} overlap skipped)` : ''
      }.`
    );
  };

  const handleSaveCurrentWeekRoutine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateSettings) return;
    const enduranceCount = weekWorkouts.filter((w) => isEndurancePlannedSport(w.sport)).length;
    if (enduranceCount === 0) {
      setFitFeedback('Add at least one run or ride to this week before saving a routine.');
      return;
    }
    const routine = buildSavedWeekRoutineFromWeek(
      routineNameDraft.trim() || `Week Routine (${formatDistanceMeters(weeklyPlannedMeters, unit)})`,
      weekWorkouts,
      weekStart
    );
    onUpdateSettings({
      savedRunWeekRoutines: [routine, ...savedRoutines].slice(0, 12),
    });
    setRoutineNameDraft('');
    setFitFeedback(`Saved "${routine.name}" (${routine.items.length} workouts) to Routines.`);
  };

  const handleClearCurrentWeek = () => {
    const removableIds = weekWorkouts
      .filter((w) => isEndurancePlannedSport(w.sport) && w.status === 'planned')
      .map((w) => w.id);
    if (removableIds.length === 0) {
      setConfirmClearWeek(false);
      setFitFeedback('No uncompleted planned workouts in this week to clear.');
      return;
    }
    applyBatchWorkouts([], removableIds);
    setConfirmClearWeek(false);
    setFitFeedback(
      `Cleared ${removableIds.length} uncompleted workout${
        removableIds.length === 1 ? '' : 's'
      } from this week.`
    );
  };

  const stravaRunsByDate = useMemo(
    () => getStravaRunsByDate(stravaRuns),
    [stravaRuns]
  );

  const weekUnlinkedStravaRuns = useMemo(
    () => getUnlinkedStravaRunsForWeek(stravaRuns, plannedWorkouts, weekStart, weekEnd),
    [stravaRuns, plannedWorkouts, weekStart, weekEnd]
  );

  const weeklyStravaMeters = useMemo(
    () => getWeeklyStravaMeters(stravaRuns, weekStart, weekEnd),
    [stravaRuns, weekStart, weekEnd]
  );

  const weekTimeline = useMemo(() => {
    const items: Array<
      | { kind: 'planned'; date: string; workout: PlannedWorkout }
      | { kind: 'strava'; date: string; run: StravaRunSummary }
    > = [
      ...weekWorkouts.map((workout) => ({
        kind: 'planned' as const,
        date: workout.scheduledDate,
        workout,
      })),
      ...weekUnlinkedStravaRuns.map((item) => ({
        kind: 'strava' as const,
        date: item.localDate,
        run: item.run,
      })),
    ];
    return items.sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      if (cmp !== 0) return cmp;
      if (a.kind === b.kind) return 0;
      return a.kind === 'planned' ? -1 : 1;
    });
  }, [weekWorkouts, weekUnlinkedStravaRuns]);

  const handleOpenTemplate = (templateId: string, sport: 'run' | 'bike' = activeTemplateSport) => {
    const list = sport === 'bike' ? BIKE_WORKOUT_TEMPLATES : RUN_WORKOUT_TEMPLATES;
    const tpl = list.find((t) => t.id === templateId);
    if (!tpl) return;
    const steps = tpl.buildSteps(unit);
    const est = estimateRunWorkoutTotals(steps, paceProfile, sport);
    setModalDefaultSport(sport);
    setEditingWorkout({
      id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      scheduledDate: selectedDate,
      sport,
      title: tpl.title,
      notes: '',
      status: 'planned',
      runCategory: tpl.runCategory,
      priority: tpl.priority,
      estimatedDistanceMeters: est.distanceMeters,
      estimatedDurationSec: est.durationSec,
      steps,
      updatedAt: new Date().toISOString(),
    });
    setShowRunModal(true);
  };

  const handleDownloadRunFit = async (workout: PlannedWorkout) => {
    setFitFeedback(null);
    const { encodePlannedRunToFitBytes } = await import('../engine/runFit');
    const bytes = encodePlannedRunToFitBytes(workout, paceProfile, ftpWatts);
    if (!bytes) {
      setFitFeedback('Add at least one step to export a watch .fit workout.');
      return;
    }
    const slug =
      workout.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'workout';
    downloadBinaryFile(`foundry-${workout.scheduledDate}-${slug}.fit`, bytes);
    setFitFeedback(`Exported ${slug}.fit (copy to Garmin/NEWFILES or compatible app).`);
  };

  const weekLabel = `${parseLocalDateNoon(weekStart).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })} – ${parseLocalDateNoon(weekEnd).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })}`;

  return (
    <div className="space-y-4 pb-28">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-xl font-bold">
            {showBoth ? 'Endurance Plan' : showBike ? 'Cycling' : 'Run'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {showBoth
              ? 'Plan running & cycling weeks, push to Garmin/Wahoo/Apple Watch & pull Strava'
              : showBike
              ? 'Schedule structured rides, FTP power blocks & sync to your bike computer'
              : 'Plan running weeks, import 5K–Marathon blocks & sync to your watch'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {showRun && (
            <button
              type="button"
              onClick={() => setPlansModalTab(activePlan ? 'active' : 'browse')}
              className="h-9 px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1"
              title="Browse 5K–Marathon race plans or import Partner JSON"
            >
              <Flag className="h-3.5 w-3.5 text-[var(--accent)]" />
              Plans
            </button>
          )}
          {tempoHqConnected && onSyncTempoHq && (
            <button
              type="button"
              disabled={syncingTempoHq}
              onClick={async () => {
                setSyncingTempoHq(true);
                setFitFeedback(null);
                try {
                  await onSyncTempoHq();
                  setFitFeedback('Synced latest runs from TempoHQ.');
                } catch (err) {
                  setFitFeedback(
                    err instanceof Error ? err.message : 'TempoHQ sync failed'
                  );
                } finally {
                  setSyncingTempoHq(false);
                }
              }}
              className="h-9 px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
              title="Pull latest scheduled runs from TempoHQ"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[var(--blue)] ${syncingTempoHq ? 'animate-spin' : ''}`}
              />
              TempoHQ
            </button>
          )}
          {stravaConnected && onRefreshStravaRuns && (
            <button
              type="button"
              disabled={syncingStrava}
              onClick={async () => {
                setSyncingStrava(true);
                setFitFeedback(null);
                try {
                  await onRefreshStravaRuns();
                } catch (err) {
                  setFitFeedback(
                    err instanceof Error ? err.message : 'Strava sync failed'
                  );
                } finally {
                  setSyncingStrava(false);
                }
              }}
              className="h-9 px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
              title="Sync Strava runs & auto-match planned workouts"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#FC4C02] ${syncingStrava ? 'animate-spin' : ''}`}
              />
              Sync
            </button>
          )}
          {showRun && (
            <button
              type="button"
              onClick={() => {
                setModalDefaultSport('run');
                setEditingWorkout(null);
                setShowRunModal(true);
              }}
              className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1 active:scale-95 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Run
            </button>
          )}
          {showBike && (
            <button
              type="button"
              onClick={() => {
                setModalDefaultSport('bike');
                setEditingWorkout(null);
                setShowRunModal(true);
              }}
              className="h-9 px-3 rounded-xl bg-[var(--blue)] text-white text-xs font-bold flex items-center gap-1 active:scale-95 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Ride
            </button>
          )}
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-5 lg:items-start space-y-4 lg:space-y-0">
      <div className="space-y-4">
      {/* Active Race Block Banner or Quick Plan Callout (Runners) */}
      {showRun && (activePlan && activePlanProgress ? (
        <section className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Flag className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
              <span className="text-xs font-extrabold truncate">{activePlan.raceName}</span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-card)] text-[var(--accent)] text-[10px] font-bold">
                {activePlanProgress.daysUntilRace === 0
                  ? 'Race Day!'
                  : activePlanProgress.daysUntilRace > 0
                  ? `${activePlanProgress.daysUntilRace}d to race`
                  : 'Block finished'}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
              Week {activePlanProgress.currentWeek} of {activePlanProgress.totalWeeks} ·{' '}
              <strong>{activePlanProgress.phase} Phase</strong> · {activePlan.provider.name}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPlansModalTab('active')}
            className="h-8 px-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-bold shrink-0"
          >
            Manage
          </button>
        </section>
      ) : (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
              <span>5K · 10K · Half · Marathon Training Plans</span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
              Set a Race Date or import a partner plan (<code>foundry-plan/v1</code>)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPlansModalTab('browse')}
            className="h-8 px-3 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold shrink-0"
          >
            Browse Plans
          </button>
        </section>
      ))}

      {/* Coach Active Banner */}
      {activeCoaches.length > 0 && (
        <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/35 px-3 py-2 text-xs flex items-center gap-2">
          <Users className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
          <span>
            Coached by{' '}
            <span className="font-bold">
              {activeCoaches
                .map((c) => c.coachProfile?.displayName || 'Your Coach')
                .join(', ')}
            </span>
          </span>
        </div>
      )}

      {/* Week / Month Calendar Section */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                viewMode === 'month'
                  ? handleShiftViewedMonth(-1)
                  : setWeekStart(addDaysToDateString(weekStart, -7))
              }
              className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center"
              aria-label={viewMode === 'month' ? 'Previous month' : 'Previous week'}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedDate(todayStr);
                setWeekStart(getWeekStartDateString(todayStr));
              }}
              className="px-2.5 h-8 rounded-lg bg-[var(--bg-surface)] text-xs font-bold flex items-center gap-1.5"
            >
              <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
              {viewMode === 'month' ? monthCalendar.monthLabel : weekLabel}
            </button>
            <button
              type="button"
              onClick={() =>
                viewMode === 'month'
                  ? handleShiftViewedMonth(1)
                  : setWeekStart(addDaysToDateString(weekStart, 7))
              }
              className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center"
              aria-label={viewMode === 'month' ? 'Next month' : 'Next week'}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            {weekStart !== todayWeekStart && (
              <button
                type="button"
                onClick={() => {
                  setWeekStart(todayWeekStart);
                  setSelectedDate(todayStr);
                }}
                className="h-8 px-2 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold"
              >
                Today
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
              {weeklyStravaMeters > 0 && weeklyPlannedMeters > 0
                ? `${formatDistanceMeters(weeklyStravaMeters, unit)} / ${formatDistanceMeters(weeklyPlannedMeters, unit)} planned`
                : weeklyStravaMeters > 0
                ? `${formatDistanceMeters(weeklyStravaMeters, unit)} run (Strava)`
                : `${formatDistanceMeters(weeklyPlannedMeters, unit)} planned`}
            </span>
            <div className="flex rounded-lg bg-[var(--bg-surface)] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={`px-2 py-1 rounded-md ${
                  viewMode === 'week'
                    ? 'bg-[var(--bg-card)] shadow-xs text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Week
              </button>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`px-2 py-1 rounded-md ${
                  viewMode === 'month'
                    ? 'bg-[var(--bg-card)] shadow-xs text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Month
              </button>
            </div>
          </div>
        </div>

        {viewMode === 'week' ? (
          <div className="grid grid-cols-7 gap-1.5">
            {weekDates.map((dStr, idx) => {
              const isSelected = dStr === selectedDate;
              const isToday = dStr === todayStr;
              const isDropTarget = dragOverDate === dStr;
              const dayNum = parseLocalDateNoon(dStr).getDate();
              const dayPlanned = plannedByDate.get(dStr) ?? [];
              const dayStravaRuns = stravaRunsByDate.get(dStr) ?? [];
              const dayLifts = liftCountByDate.get(dStr) ?? 0;

              return (
                <button
                  key={dStr}
                  type="button"
                  onClick={() => setSelectedDate(dStr)}
                  onDragOver={(e) => {
                    if (!dragWorkoutId) return;
                    e.preventDefault();
                    setDragOverDate(dStr);
                  }}
                  onDragLeave={() => {
                    if (dragOverDate === dStr) setDragOverDate(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.getData('text/plain');
                    handleDropWorkoutOnDate(dStr, dropped || undefined);
                  }}
                  className={`rounded-xl py-2 px-1 flex flex-col items-center gap-1 border transition ${
                    isDropTarget
                      ? 'bg-[var(--blue-soft)] border-[var(--blue)] ring-2 ring-[var(--blue)]/30'
                      : isSelected
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                      : isToday
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="text-[10px] font-semibold">{WEEKDAY_LABELS[idx]}</span>
                  <span className="text-xs font-bold tabular-nums">{dayNum}</span>
                  <div className="flex items-center gap-0.5 h-2">
                    {dayPlanned.length > 0 && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected
                            ? 'bg-white'
                            : dayPlanned.some((w) => w.priority === 'race')
                            ? 'bg-red-500'
                            : dayPlanned.some((w) => w.priority === 'long_run' || w.priority === 'key')
                            ? 'bg-[var(--amber)]'
                            : 'bg-[var(--accent)]'
                        }`}
                      />
                    )}
                    {dayStravaRuns.length > 0 && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-sky-200' : 'bg-[var(--blue)]'
                        }`}
                      />
                    )}
                    {dayLifts > 0 && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-emerald-200' : 'bg-[var(--emerald)]'
                        }`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="grid grid-cols-7 sm:grid-cols-8 gap-1 text-[10px] font-bold uppercase text-[var(--text-muted)] text-center">
              {WEEKDAY_LABELS.map((lbl) => (
                <div key={lbl} className="py-1">
                  {lbl}
                </div>
              ))}
              <div className="hidden sm:block py-1">Week</div>
            </div>

            {monthCalendar.weeks.map((weekRow) => {
              const rowMonday = weekRow[0];
              const rowEnd = weekRow[6];
              const isRowCurrentWeek = rowMonday === weekStart;
              const rowPlannedMeters = plannedWorkouts.reduce((sum, pw) => {
                if (
                  !isEndurancePlannedSport(pw.sport) ||
                  pw.scheduledDate < rowMonday ||
                  pw.scheduledDate > rowEnd
                ) {
                  return sum;
                }
                const est = pw.steps?.length
                  ? estimateRunWorkoutTotals(pw.steps, paceProfile, pw.sport).distanceMeters
                  : pw.estimatedDistanceMeters ?? 0;
                return sum + (est || 0);
              }, 0);
              const rowPhase = monthPhaseByMonday.get(rowMonday);

              return (
                <div key={rowMonday} className="grid grid-cols-7 sm:grid-cols-8 gap-1">
                  {weekRow.map((dStr) => {
                    const inMonth = dStr.startsWith(monthCalendar.monthKey);
                    const isSelected = dStr === selectedDate;
                    const isToday = dStr === todayStr;
                    const isDropTarget = dragOverDate === dStr;
                    const dayNum = parseLocalDateNoon(dStr).getDate();
                    const dayPlanned = plannedByDate.get(dStr) ?? [];
                    const dayStrava = stravaRunsByDate.get(dStr) ?? [];

                    return (
                      <div
                        key={dStr}
                        onClick={() => {
                          setSelectedDate(dStr);
                          setWeekStart(getWeekStartDateString(dStr));
                        }}
                        onDragOver={(e) => {
                          if (!dragWorkoutId) return;
                          e.preventDefault();
                          setDragOverDate(dStr);
                        }}
                        onDragLeave={() => {
                          if (dragOverDate === dStr) setDragOverDate(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const dropped = e.dataTransfer.getData('text/plain');
                          handleDropWorkoutOnDate(dStr, dropped || undefined);
                        }}
                        className={`min-h-[68px] sm:min-h-[82px] rounded-xl p-1 border cursor-pointer transition flex flex-col gap-1 ${
                          isDropTarget
                            ? 'bg-[var(--blue-soft)] border-[var(--blue)] ring-2 ring-[var(--blue)]/30'
                            : isSelected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                            : isToday
                            ? 'bg-[var(--bg-surface)] border-[var(--accent)]/40'
                            : 'bg-[var(--bg-surface)]/55 border-transparent hover:border-[var(--border-subtle)]'
                        } ${inMonth ? '' : 'opacity-45'}`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold tabular-nums px-0.5">
                          <span>{dayNum}</span>
                          {dayStrava.length > 0 && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--blue)]" />
                          )}
                        </div>
                        <div className="space-y-0.5 overflow-hidden">
                          {dayPlanned.slice(0, 2).map((pw) => (
                            <div
                              key={pw.id}
                              draggable={pw.status !== 'completed'}
                              onDragStart={(e) => {
                                e.stopPropagation();
                                setDragWorkoutId(pw.id);
                                e.dataTransfer.setData('text/plain', pw.id);
                              }}
                              onDragEnd={() => {
                                setDragWorkoutId(null);
                                setDragOverDate(null);
                              }}
                              className={`rounded px-1 py-0.5 text-[9px] font-bold truncate ${
                                pw.priority === 'race'
                                  ? 'bg-red-500/20 text-red-400'
                                  : pw.priority === 'long_run'
                                  ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                                  : pw.priority === 'key'
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                              }`}
                              title={pw.title}
                            >
                              {pw.title}
                            </div>
                          ))}
                          {dayPlanned.length > 2 && (
                            <div className="text-[9px] text-[var(--text-muted)] px-0.5 font-semibold">
                              +{dayPlanned.length - 2} more
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Desktop 8th Column: Weekly Total + Phase + Copy Down */}
                  <div
                    className={`hidden sm:flex flex-col justify-between rounded-xl p-1.5 border text-[10px] ${
                      isRowCurrentWeek
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40'
                        : 'bg-[var(--bg-surface)]/45 border-transparent'
                    }`}
                  >
                    <div>
                      <div className="font-extrabold tabular-nums">
                        {formatDistanceMeters(rowPlannedMeters, unit)}
                      </div>
                      {rowPhase && (
                        <div className="text-[9px] text-[var(--accent)] font-bold truncate">
                          W{rowPhase.weekNumber} · {rowPhase.phase}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyPreviousWeek(addDaysToDateString(rowMonday, 7));
                      }}
                      className="text-[9px] font-bold text-[var(--text-secondary)] hover:text-[var(--accent)] text-left"
                      title="Copy this week's runs into the next row"
                    >
                      Copy &darr;
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick-Add Templates for Selected Day */}
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
            <span>
              Quick add on <span className="font-semibold">{formatShortCalendarDate(selectedDate)}</span>:
            </span>
            {showBoth && (
              <div className="flex rounded-lg bg-[var(--bg-surface)] p-0.5 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setTemplateSport('run')}
                  className={`px-2 py-0.5 rounded-md ${
                    activeTemplateSport === 'run'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Run
                </button>
                <button
                  type="button"
                  onClick={() => setTemplateSport('bike')}
                  className={`px-2 py-0.5 rounded-md ${
                    activeTemplateSport === 'bike'
                      ? 'bg-[var(--blue)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Bike
                </button>
              </div>
            )}
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(activeTemplateSport === 'bike' ? BIKE_WORKOUT_TEMPLATES : RUN_WORKOUT_TEMPLATES).map(
              (tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleOpenTemplate(tpl.id, activeTemplateSport)}
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold shrink-0 hover:border-[var(--accent)]"
                >
                  + {tpl.label}
                </button>
              )
            )}
          </div>
        </div>

        {/* Week Routine & Copy Tools */}
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleCopyPreviousWeek()}
              className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1"
            >
              <Copy className="h-3 w-3 text-[var(--accent)]" />
              Copy Prev Week
            </button>
            <button
              type="button"
              onClick={() => setRoutinesOpen((o) => !o)}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 ${
                routinesOpen
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
              }`}
            >
              <BookmarkPlus className="h-3 w-3 text-[var(--accent)]" />
              Routines{savedRoutines.length > 0 ? ` (${savedRoutines.length})` : ''}
            </button>
            {weekWorkouts.some((w) => isEndurancePlannedSport(w.sport) && w.status === 'planned') &&
              (!confirmClearWeek ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearWeek(true)}
                  className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-muted)] hover:text-red-400 ml-auto"
                >
                  Clear Week
                </button>
              ) : (
                <div className="flex items-center gap-1 ml-auto text-[11px]">
                  <button
                    type="button"
                    onClick={() => setConfirmClearWeek(false)}
                    className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCurrentWeek}
                    className="h-8 px-2.5 rounded-lg bg-red-600 text-white font-bold"
                  >
                    Confirm Clear
                  </button>
                </div>
              ))}
          </div>

          {routinesOpen && (
            <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 space-y-2.5 text-xs">
              {onUpdateSettings && (
                <form onSubmit={handleSaveCurrentWeekRoutine} className="flex gap-1.5">
                  <input
                    type="text"
                    value={routineNameDraft}
                    onChange={(e) => setRoutineNameDraft(e.target.value)}
                    placeholder="Save this week (e.g. Base 30mpw)"
                    className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[11px]"
                  />
                  <button
                    type="submit"
                    className="h-8 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold shrink-0"
                  >
                    Save Week
                  </button>
                </form>
              )}

              {savedRoutines.length === 0 ? (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Save any week layout once, then stamp it onto any future week in 1 tap.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {savedRoutines.map((rt) => (
                    <div
                      key={rt.id}
                      className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[11px] truncate">{rt.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {rt.items.length} run{rt.items.length === 1 ? '' : 's'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const applied = applySavedWeekRoutineToWeek({
                              routine: rt,
                              targetWeekStart: weekStart,
                              existingWorkouts: plannedWorkouts,
                              paceProfile,
                              overwriteConflicts: false,
                            });
                            if (applied.appliedCount === 0) {
                              setFitFeedback(
                                'Target days already have planned runs this week.'
                              );
                              return;
                            }
                            applyBatchWorkouts(
                              applied.workoutsToUpsert,
                              applied.workoutIdsToDelete
                            );
                            setFitFeedback(
                              `Applied "${rt.name}" (${applied.appliedCount} runs added).`
                            );
                          }}
                          className="h-7 px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold"
                        >
                          Apply
                        </button>
                        {onUpdateSettings && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                savedRunWeekRoutines: savedRoutines.filter(
                                  (item) => item.id !== rt.id
                                ),
                              })
                            }
                            className="h-7 w-7 rounded-md bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                            aria-label="Delete routine"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 6-Week / Block Mileage Overview */}
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[var(--text-secondary)]">
              Block Volume Trend ({unit})
            </span>
            <span className="text-[10px] text-[var(--text-muted)]">
              Planned vs Strava · Tap week to jump
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {blockMileageSeries.map((pt) => {
              const plannedPct = Math.round((pt.plannedMeters / maxBlockMeters) * 100);
              const actualPct = Math.round((pt.actualMeters / maxBlockMeters) * 100);
              const valMeters = pt.actualMeters > 0 ? pt.actualMeters : pt.plannedMeters;
              const valLabel =
                valMeters > 0
                  ? unit === 'km'
                    ? `${Math.round(valMeters / 1000)}`
                    : `${Math.round(valMeters / 1609.344)}`
                  : '0';
              return (
                <button
                  key={pt.weekStart}
                  type="button"
                  onClick={() => {
                    setWeekStart(pt.weekStart);
                    setSelectedDate(pt.weekStart);
                  }}
                  className={`rounded-lg p-1.5 border text-center transition ${
                    pt.isCurrent
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)]/50'
                      : 'bg-[var(--bg-surface)]/70 border-transparent hover:border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="h-10 flex items-end justify-center gap-0.5">
                    <div
                      className="w-2 rounded-t bg-[var(--accent)]/45"
                      style={{ height: `${Math.max(pt.plannedMeters > 0 ? 12 : 4, plannedPct)}%` }}
                    />
                    {pt.actualMeters > 0 && (
                      <div
                        className="w-2 rounded-t bg-[var(--blue)]"
                        style={{ height: `${Math.max(12, actualPct)}%` }}
                      />
                    )}
                  </div>
                  <div className="text-[10px] font-bold tabular-nums mt-1">{valLabel}</div>
                  <div className="text-[9px] font-semibold text-[var(--text-muted)] truncate">
                    {pt.isRaceWeek ? 'Race' : pt.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
      </div>

      {/* Right Sticky Column on Desktop: Pace Zones & Week Schedule List */}
      <div className="space-y-3 lg:sticky lg:top-6">
        {showRun && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Calculator className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                <span>Training Pace Zones ({unit === 'km' ? '/km' : '/mi'})</span>
              </div>
              {paceProfile ? (
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate tabular-nums">
                  Threshold {formatPace(paceProfile.thresholdSecPerKm, unit)} · Easy{' '}
                  {formatPaceRange(
                    paceProfile.zones.easy.fastSecPerKm,
                    paceProfile.zones.easy.slowSecPerKm,
                    unit
                  )}
                  {' · '}Live-linked to plans
                </div>
              ) : (
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Enter a recent race time or threshold pace to auto-fill watch targets
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowZonesModal(true)}
              className="h-8 px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold shrink-0"
            >
              {paceProfile ? 'Edit Zones' : 'Set Zones'}
            </button>
          </section>
        )}
        {showBike && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Bike className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
                <span>Cycling FTP &amp; Power Zones</span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate tabular-nums">
                {ftpWatts
                  ? `FTP ${ftpWatts} W · Z2 Endurance ${Math.round(ftpWatts * 0.56)}–${Math.round(
                      ftpWatts * 0.75
                    )} W · Syncs to Garmin, Wahoo & Apple Watch`
                  : 'Set Cycling FTP in Settings -> Endurance Sports for watt targets'}
              </div>
            </div>
          </section>
        )}

      {fitFeedback && (
        <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-3 py-2 text-xs font-medium flex items-center justify-between gap-2">
          <span>{fitFeedback}</span>
          <button type="button" onClick={() => setFitFeedback(null)} className="underline">
            OK
          </button>
        </div>
      )}

      {/* Week Workouts List */}
      <section className="space-y-2.5">
        {weekTimeline.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center space-y-2">
            {showBike && !showRun ? (
              <Bike className="h-7 w-7 text-[var(--text-muted)] mx-auto" />
            ) : (
              <Footprints className="h-7 w-7 text-[var(--text-muted)] mx-auto" />
            )}
            <div className="text-sm font-bold">
              No {showBoth ? 'runs or rides' : showBike ? 'rides' : 'runs'} scheduled this week
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Pick a quick template above or tap Add {showBike && !showRun ? 'Ride' : 'Workout'}.
              Upcoming Long sessions, Key workouts, and Races automatically guide your lifting
              volume in Train.
            </p>
          </div>
        ) : (
          weekTimeline.map((item) => {
            if (item.kind === 'strava') {
              const isSelectedDay = item.date === selectedDate;
              const isStravaBike = getStravaActivitySport(item.run) === 'bike';
              const actualSummary = formatStravaActualSummary(item.run, unit);
              const isGarmin = isGarminRunSummary(item.run);
              const extLink = getEnduranceActivityExternalUrl(item.run);
              return (
                <div
                  key={`strava-${item.run.id}`}
                  className={`rounded-2xl border bg-[var(--bg-card)] p-4 space-y-2 transition ${
                    isSelectedDay
                      ? 'border-[var(--accent)]'
                      : 'border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-[var(--text-secondary)]">
                          {formatShortCalendarDate(item.date)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isGarmin
                              ? 'bg-sky-500/15 text-sky-400'
                              : 'bg-[#FC4C02]/15 text-[#FC4C02]'
                          }`}
                        >
                          {extLink.provider} {isStravaBike ? 'Ride' : 'Run'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--emerald-soft)] text-[var(--emerald)]">
                          Completed
                        </span>
                      </div>
                      <h3 className="text-sm font-bold mt-1">{item.run.name}</h3>
                    </div>
                    <a
                      href={extLink.url}
                      target="_blank"
                      rel="noreferrer"
                      className={`text-[11px] font-semibold flex items-center gap-1 shrink-0 hover:underline ${
                        isGarmin ? 'text-sky-400' : 'text-[#FC4C02]'
                      }`}
                    >
                      <span>View on {extLink.provider}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                    <span>{actualSummary.distanceLabel}</span>
                    <span>&middot;</span>
                    <span>{actualSummary.durationLabel}</span>
                    {actualSummary.paceLabel && (
                      <>
                        <span>&middot;</span>
                        <span>{actualSummary.paceLabel}</span>
                      </>
                    )}
                    {actualSummary.powerLabel && (
                      <>
                        <span>&middot;</span>
                        <span>{actualSummary.powerLabel}</span>
                      </>
                    )}
                    {actualSummary.hrLabel && (
                      <>
                        <span>&middot;</span>
                        <span>{actualSummary.hrLabel}</span>
                      </>
                    )}
                    {actualSummary.elevationLabel && (
                      <>
                        <span>&middot;</span>
                        <span>{actualSummary.elevationLabel}</span>
                      </>
                    )}
                  </div>
                </div>
              );
            }

            const pw = item.workout;
            const isSelectedDay = pw.scheduledDate === selectedDate;
            const isDone = pw.status === 'completed';
            const isEndurance = isEndurancePlannedSport(pw.sport);
            const isBike = pw.sport === 'bike';
            const badge = PRIORITY_BADGES[pw.priority ?? 'easy'] ?? PRIORITY_BADGES.easy;
            const est =
              pw.steps && pw.steps.length > 0
                ? estimateRunWorkoutTotals(pw.steps, paceProfile, isBike ? 'bike' : 'run')
                : pw.estimatedDistanceMeters != null && pw.estimatedDurationSec != null
                ? {
                    distanceMeters: pw.estimatedDistanceMeters,
                    durationSec: pw.estimatedDurationSec,
                  }
                : estimateRunWorkoutTotals([], paceProfile, isBike ? 'bike' : 'run');
            const linkedStravaRun = isEndurance
              ? pw.stravaActual ??
                (pw.completedStravaActivityId != null
                  ? stravaRuns.find((r) => r.id === pw.completedStravaActivityId) ?? null
                  : null)
              : null;
            const actualSummary = linkedStravaRun
              ? formatStravaActualSummary(linkedStravaRun, unit)
              : null;

            return (
              <div
                key={pw.id}
                draggable={pw.status !== 'completed'}
                onDragStart={(e) => {
                  setDragWorkoutId(pw.id);
                  e.dataTransfer.setData('text/plain', pw.id);
                }}
                onDragEnd={() => {
                  setDragWorkoutId(null);
                  setDragOverDate(null);
                }}
                className={`rounded-2xl border bg-[var(--bg-card)] p-4 space-y-2.5 transition ${
                  isSelectedDay
                    ? 'border-[var(--accent)]'
                    : 'border-[var(--border-subtle)]'
                } ${isDone ? 'opacity-75' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      {formatShortCalendarDate(pw.scheduledDate)}
                    </span>
                    {pw.coachId && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-bold text-[10px]">
                        Coach
                      </span>
                    )}
                    {pw.source === 'tempohq' && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--blue-soft)] text-[var(--blue)] font-bold text-[10px]">
                        TempoHQ
                      </span>
                    )}
                    {isEndurance ? (
                      <>
                        {isBike && (
                          <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-[var(--blue-soft)] text-[var(--blue)] inline-flex items-center gap-0.5">
                            <Bike className="h-2.5 w-2.5" />
                            Bike
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${badge.className}`}>
                          {isBike && badge.label === 'Long Run' ? 'Long Ride' : badge.label}
                        </span>
                      </>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                          pw.sport === 'physical_therapy'
                            ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                            : 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                        }`}
                      >
                        {pw.sport === 'physical_therapy' ? 'PT' : pw.sport}
                      </span>
                    )}
                    {pw.strengthSnapshot?.exercises?.length ? (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] text-[var(--text-secondary)] font-semibold text-[10px]">
                        {pw.strengthSnapshot.exercises.length}{' '}
                        {pw.sport === 'mobility' || pw.sport === 'physical_therapy'
                          ? 'drills'
                          : 'lifts'}
                      </span>
                    ) : null}
                    {pw.reminderEnabled && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-semibold text-[10px] inline-flex items-center gap-0.5">
                        <Bell className="h-2.5 w-2.5" />
                        {pw.reminderTime ?? '07:00'}
                      </span>
                    )}
                    {pw.athleteRpe != null && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--amber-soft)] text-[var(--amber)] font-bold text-[10px]">
                        RPE {pw.athleteRpe}/10
                      </span>
                    )}
                    {isDone && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] font-bold text-[10px]">
                        Completed
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isEndurance && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWorkout(pw);
                          setShowRunModal(true);
                        }}
                        className="h-7 w-7 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)]"
                        aria-label="Edit planned workout"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setMovingId(movingId === pw.id ? null : pw.id)
                      }
                      className={`h-7 w-7 rounded-lg flex items-center justify-center border ${
                        movingId === pw.id
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                      title="Move run to another day"
                      aria-label="Move planned run"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePlannedWorkout(pw.id)}
                      className="h-7 w-7 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                      aria-label="Delete planned run"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold leading-snug">{pw.title}</h3>
                  {isEndurance && (est.distanceMeters > 0 || est.durationSec > 0) && (
                    <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
                      ~{formatDistanceMeters(est.distanceMeters, unit)} ·{' '}
                      {formatDuration(est.durationSec)}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!isEndurance && onStartPrescribedLift && (
                    <button
                      type="button"
                      onClick={() => onStartPrescribedLift(pw.strengthDayKey, pw.id)}
                      className="h-8 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Start
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onSavePlannedWorkout({
                        ...pw,
                        status: isDone ? 'planned' : 'completed',
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-semibold border ${
                      isDone
                        ? 'bg-[var(--emerald)] border-[var(--emerald)] text-white'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                    title={isDone ? 'Mark planned' : 'Mark completed'}
                    aria-label={isDone ? 'Mark planned' : 'Mark completed'}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {isDone ? 'Done' : 'Complete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (feedbackOpenId === pw.id) {
                        setFeedbackOpenId(null);
                      } else {
                        setFeedbackOpenId(pw.id);
                        setRpeDraft(pw.athleteRpe ?? 6);
                        setCommentDraft(pw.athleteComment ?? '');
                      }
                    }}
                    className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1"
                    title="Log RPE & Athlete Feedback"
                  >
                    <MessageSquare className="h-3 w-3 text-[var(--accent)]" />
                    RPE
                  </button>
                  {(isEndurance ||
                    (pw.sport === 'strength' &&
                      Boolean(pw.strengthSnapshot?.exercises?.length || pw.strengthDayKey))) &&
                    garminConnected &&
                    onPushRunToGarmin && (
                    <button
                      type="button"
                      disabled={pushingId === `garmin:${pw.id}`}
                      onClick={async () => {
                        setPushingId(`garmin:${pw.id}`);
                        setFitFeedback(null);
                        try {
                          await onPushRunToGarmin(pw);
                          setFitFeedback(
                            `Synced "${pw.title}" directly to your Garmin Connect calendar.`
                          );
                        } catch (err) {
                          setFitFeedback(
                            err instanceof Error ? err.message : 'Garmin sync failed'
                          );
                        } finally {
                          setPushingId(null);
                        }
                      }}
                      className={`h-8 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50 ${
                        pw.garminScheduleId != null
                          ? 'bg-[var(--emerald-soft)] border-[var(--emerald)]/40 text-[var(--emerald)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                      }`}
                      title="Push structured workout straight to Garmin Connect"
                    >
                      <Watch className="h-3 w-3 text-[var(--blue)]" />
                      {pushingId === `garmin:${pw.id}`
                        ? 'Syncing'
                        : pw.garminScheduleId != null
                        ? 'Garmin ✓'
                        : 'Garmin'}
                    </button>
                  )}
                  {isEndurance && appleWatchSupported && onPushRunToAppleWatch && (
                    <button
                      type="button"
                      disabled={pushingId === `apple:${pw.id}`}
                      onClick={async () => {
                        setPushingId(`apple:${pw.id}`);
                        setFitFeedback(null);
                        try {
                          await onPushRunToAppleWatch(pw);
                          setFitFeedback(
                            `Scheduled "${pw.title}" straight to your Apple Watch Workout app.`
                          );
                        } catch (err) {
                          setFitFeedback(
                            err instanceof Error ? err.message : 'Apple Watch sync failed'
                          );
                        } finally {
                          setPushingId(null);
                        }
                      }}
                      className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50"
                      title="Send structured intervals to Apple Watch (WorkoutKit)"
                    >
                      <Watch className="h-3 w-3 text-[var(--accent)]" />
                      {pushingId === `apple:${pw.id}` ? 'Syncing' : 'Apple Watch'}
                    </button>
                  )}
                  {isEndurance && wahooConnected && onPushRunToWahoo && (
                    <button
                      type="button"
                      disabled={pushingId === `wahoo:${pw.id}`}
                      onClick={async () => {
                        setPushingId(`wahoo:${pw.id}`);
                        setFitFeedback(null);
                        try {
                          await onPushRunToWahoo(pw);
                          setFitFeedback(
                            `Synced "${pw.title}" directly to your Wahoo Cloud calendar.`
                          );
                        } catch (err) {
                          setFitFeedback(
                            err instanceof Error ? err.message : 'Wahoo sync failed'
                          );
                        } finally {
                          setPushingId(null);
                        }
                      }}
                      className={`h-8 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50 ${
                        pw.wahooPlanId != null
                          ? 'bg-[var(--emerald-soft)] border-[var(--emerald)]/40 text-[var(--emerald)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                      }`}
                      title="Push structured workout straight to Wahoo Cloud Plans API"
                    >
                      <Watch className="h-3 w-3 text-[var(--blue)]" />
                      {pushingId === `wahoo:${pw.id}`
                        ? 'Syncing'
                        : pw.wahooPlanId != null
                        ? 'Wahoo ✓'
                        : 'Wahoo'}
                    </button>
                  )}
                  {isEndurance && intervalsConnected && onPushRunToIntervals && (
                    <button
                      type="button"
                      disabled={pushingId === pw.id}
                      onClick={async () => {
                        setPushingId(pw.id);
                        setFitFeedback(null);
                        try {
                          await onPushRunToIntervals(pw);
                          setFitFeedback(
                            `Synced "${pw.title}" to Intervals.icu (pushes automatically to linked GPS watches & bike computers).`
                          );
                        } catch (err) {
                          setFitFeedback(
                            err instanceof Error ? err.message : 'Watch sync failed'
                          );
                        } finally {
                          setPushingId(null);
                        }
                      }}
                      className={`h-8 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50 ${
                        pw.intervalsEventId != null
                          ? 'bg-[var(--emerald-soft)] border-[var(--emerald)]/40 text-[var(--emerald)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                      }`}
                      title="Push structured workout to watch or bike computer via Intervals.icu"
                    >
                      <Watch className="h-3 w-3" />
                      {pushingId === pw.id
                        ? 'Syncing'
                        : pw.intervalsEventId != null
                        ? 'Watch ✓'
                        : 'Watch'}
                    </button>
                  )}
                  {isEndurance && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadRunFit(pw)}
                      className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1"
                      title="Download Garmin/Wahoo .fit workout"
                    >
                      <Download className="h-3 w-3 text-[var(--accent)]" />
                      .fit
                    </button>
                  )}
                </div>

                {movingId === pw.id && (
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--text-secondary)]">
                        Move to another day this week or pick a date:
                      </span>
                      <button
                        type="button"
                        onClick={() => setMovingId(null)}
                        className="text-[var(--text-muted)] underline"
                      >
                        Done
                      </button>
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                      {weekDates.map((dStr, idx) => (
                        <button
                          key={dStr}
                          type="button"
                          onClick={() => {
                            onSavePlannedWorkout({
                              ...pw,
                              scheduledDate: dStr,
                              updatedAt: new Date().toISOString(),
                            });
                            setSelectedDate(dStr);
                            setMovingId(null);
                          }}
                          className={`py-1.5 rounded-lg font-bold text-[10px] border ${
                            dStr === pw.scheduledDate
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                              : 'bg-[var(--bg-card)] border-[var(--border-subtle)]'
                          }`}
                        >
                          {WEEKDAY_LABELS[idx]}
                        </button>
                      ))}
                    </div>
                    <input
                      type="date"
                      value={pw.scheduledDate}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        onSavePlannedWorkout({
                          ...pw,
                          scheduledDate: e.target.value,
                          updatedAt: new Date().toISOString(),
                        });
                        setSelectedDate(e.target.value);
                        setWeekStart(getWeekStartDateString(e.target.value));
                        setMovingId(null);
                      }}
                      className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs"
                    />
                  </div>
                )}

                {pw.steps && pw.steps.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
                    {pw.steps.map((node) => (
                      <div key={node.id} className="text-[11px] text-[var(--text-secondary)]">
                        • {formatStepSummary(node, unit, paceProfile, ftpWatts)}
                      </div>
                    ))}
                  </div>
                )}

                {isEndurance && linkedStravaRun && actualSummary && (() => {
                  const isLinkedGarmin = isGarminRunSummary(linkedStravaRun);
                  const linkedExt = getEnduranceActivityExternalUrl(linkedStravaRun);
                  return (
                  <div
                    className={`rounded-xl px-3 py-2 space-y-1 text-[11px] border ${
                      isLinkedGarmin
                        ? 'bg-sky-500/10 border-sky-500/25'
                        : 'bg-[#FC4C02]/10 border-[#FC4C02]/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-bold truncate ${
                          isLinkedGarmin ? 'text-sky-400' : 'text-[#FC4C02]'
                        }`}
                      >
                        {linkedExt.provider} · {linkedStravaRun.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={linkedExt.url}
                          target="_blank"
                          rel="noreferrer"
                          className={`font-semibold flex items-center gap-0.5 hover:underline ${
                            isLinkedGarmin ? 'text-sky-400' : 'text-[#FC4C02]'
                          }`}
                        >
                          View
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            onSavePlannedWorkout({
                              ...pw,
                              completedStravaActivityId: null,
                              stravaActual: null,
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          className="text-[var(--text-muted)] hover:text-red-400 flex items-center gap-0.5 font-medium"
                          title={`Unlink ${linkedExt.provider} activity`}
                        >
                          <Unlink className="h-3 w-3" />
                          Unlink
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[var(--text-secondary)] tabular-nums">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {actualSummary.distanceLabel}
                      </span>
                      <span>·</span>
                      <span>{actualSummary.durationLabel}</span>
                      {actualSummary.paceLabel && (
                        <>
                          <span>·</span>
                          <span>{actualSummary.paceLabel}</span>
                        </>
                      )}
                      {actualSummary.powerLabel && (
                        <>
                          <span>·</span>
                          <span>{actualSummary.powerLabel}</span>
                        </>
                      )}
                      {actualSummary.hrLabel && (
                        <>
                          <span>·</span>
                          <span>{actualSummary.hrLabel}</span>
                        </>
                      )}
                      {actualSummary.elevationLabel && (
                        <>
                          <span>·</span>
                          <span>+{actualSummary.elevationLabel}</span>
                        </>
                      )}
                      {pw.estimatedDistanceMeters != null &&
                        pw.estimatedDistanceMeters > 0 &&
                        linkedStravaRun.distanceMeters > 0 && (() => {
                          const metersPerUnit = unit === 'km' ? 1000 : 1609.344;
                          const deltaUnits =
                            (linkedStravaRun.distanceMeters - pw.estimatedDistanceMeters) /
                            metersPerUnit;
                          const pct = Math.round(
                            (linkedStravaRun.distanceMeters / pw.estimatedDistanceMeters) * 100
                          );
                          const sign = deltaUnits >= 0.05 ? '+' : deltaUnits <= -0.05 ? '-' : '±';
                          return (
                            <span
                              className={`px-1.5 py-0.5 rounded bg-[var(--bg-card)]/70 border text-[10px] font-semibold text-[var(--text-primary)] ${
                                isLinkedGarmin ? 'border-sky-500/25' : 'border-[#FC4C02]/25'
                              }`}
                            >
                              {sign}
                              {Math.abs(deltaUnits).toFixed(1)} {unit} vs plan ({pct}%)
                            </span>
                          );
                        })()}
                    </div>
                  </div>
                  );
                })()}

                {isEndurance && !linkedStravaRun && pw.completedStravaActivityId != null && (() => {
                  const isLinkedGarminId = isGarminActivityId(pw.completedStravaActivityId);
                  const linkedExt = getEnduranceActivityExternalUrl(pw.completedStravaActivityId);
                  return (
                  <div
                    className={`rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] border ${
                      isLinkedGarminId
                        ? 'bg-sky-500/10 border-sky-500/25'
                        : 'bg-[#FC4C02]/10 border-[#FC4C02]/25'
                    }`}
                  >
                    <a
                      href={linkedExt.url}
                      target="_blank"
                      rel="noreferrer"
                      className={`font-semibold flex items-center gap-1 hover:underline ${
                        isLinkedGarminId ? 'text-sky-400' : 'text-[#FC4C02]'
                      }`}
                    >
                      Linked to {linkedExt.provider} Activity #{Math.abs(pw.completedStravaActivityId)}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onSavePlannedWorkout({
                          ...pw,
                          completedStravaActivityId: null,
                          stravaActual: null,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="text-[var(--text-muted)] hover:text-red-400 flex items-center gap-0.5 font-medium"
                    >
                      <Unlink className="h-3 w-3" />
                      Unlink
                    </button>
                  </div>
                  );
                })()}

                {isEndurance &&
                  pw.completedStravaActivityId == null &&
                  stravaRuns.filter((r) => getStravaActivitySport(r) === pw.sport).length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setLinkingId(linkingId === pw.id ? null : pw.id)
                        }
                        className="text-[11px] font-semibold text-[#FC4C02] flex items-center gap-1"
                      >
                        <Link2 className="h-3 w-3" />
                        {linkingId === pw.id
                          ? `Hide Strava ${isBike ? 'rides' : 'runs'}`
                          : `Link Strava ${isBike ? 'ride' : 'run'}`}
                      </button>
                      {linkingId === pw.id && (
                        <div className="mt-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2 space-y-1 max-h-40 overflow-y-auto">
                          {stravaRuns
                            .filter((r) => getStravaActivitySport(r) === pw.sport)
                            .sort(
                              (a, b) =>
                                Math.abs(
                                  diffDaysDateString(
                                    pw.scheduledDate,
                                    toLocalDateString(new Date(a.startDate))
                                  )
                                ) -
                                Math.abs(
                                  diffDaysDateString(
                                    pw.scheduledDate,
                                    toLocalDateString(new Date(b.startDate))
                                  )
                                )
                            )
                            .slice(0, 8)
                            .map((run) => {
                              const runSum = formatStravaActualSummary(run, unit);
                              const runDate = toLocalDateString(new Date(run.startDate));
                              const alreadyLinked = linkedStravaRunIds.has(run.id);
                              return (
                                <button
                                  key={run.id}
                                  type="button"
                                  onClick={() => {
                                    onSavePlannedWorkout({
                                      ...pw,
                                      status: 'completed',
                                      completedStravaActivityId: run.id,
                                      stravaActual: run,
                                      updatedAt: new Date().toISOString(),
                                    });
                                    setLinkingId(null);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-card)] flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <span className="truncate font-semibold flex items-center gap-1.5 min-w-0">
                                    <span className="truncate">
                                      {runDate} · {run.name}
                                    </span>
                                    {alreadyLinked && (
                                      <span className="px-1.5 py-0.5 rounded bg-[var(--emerald-soft)] text-[var(--emerald)] text-[9px] font-bold uppercase shrink-0">
                                        Linked
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-[var(--text-secondary)] tabular-nums shrink-0">
                                    {runSum.distanceLabel} ({runSum.durationLabel})
                                  </span>
                                </button>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  )}

                {pw.coachComment && (
                  <div className="rounded-xl bg-[var(--accent-soft)]/50 px-2.5 py-1.5 text-[11px]">
                    <span className="font-semibold">Coach Note:</span> {pw.coachComment}
                  </div>
                )}

                {pw.athleteComment && feedbackOpenId !== pw.id && (
                  <div className="rounded-xl bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px]">
                    <span className="font-semibold">Your Note:</span> {pw.athleteComment}
                  </div>
                )}

                {feedbackOpenId === pw.id && (
                  <div className="rounded-xl bg-[var(--bg-surface)] p-2.5 space-y-2 text-[11px] border border-[var(--border-subtle)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">Effort RPE (1–10)</span>
                      <div className="flex items-center gap-1">
                        {[3, 5, 6, 7, 8, 9].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setRpeDraft(val)}
                            className={`w-7 h-7 rounded-lg font-bold tabular-nums ${
                              rpeDraft === val
                                ? 'bg-[var(--accent)] text-white'
                                : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value)}
                        placeholder="How did it feel? Legs heavy, splits hit..."
                        className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onSavePlannedWorkout({
                            ...pw,
                            athleteRpe: rpeDraft,
                            athleteComment: commentDraft.trim(),
                            updatedAt: new Date().toISOString(),
                          });
                          setFeedbackOpenId(null);
                        }}
                        className="h-8 px-3 rounded-lg bg-[var(--accent)] text-white font-bold"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {(() => {
                  const displayNotes =
                    pw.source === 'tempohq'
                      ? cleanTempoHqWorkoutNotes(pw.notes)
                      : pw.notes;
                  return displayNotes && !pw.coachComment ? (
                    <p className="text-[11px] italic text-[var(--text-muted)] whitespace-pre-line">
                      {displayNotes}
                    </p>
                  ) : null;
                })()}
              </div>
            );
          })
        )}
        {weekWorkouts.length === 0 && weekUnlinkedStravaRuns.length > 0 && (
          <p className="text-[11px] text-center text-[var(--text-muted)] pt-1">
            Tap + Add Run or a template above to schedule upcoming Long Runs &amp; Key workouts so
            Train adapts leg volume automatically.
          </p>
        )}
      </section>
      </div>
      </div>

      {showRunModal && (
        <RunWorkoutModal
          initialWorkout={editingWorkout}
          defaultDate={selectedDate}
          defaultSport={modalDefaultSport}
          allowRun={showRun}
          allowBike={showBike}
          unit={unit}
          paceProfile={paceProfile}
          cyclingFtpWatts={ftpWatts}
          onSave={(saved) => {
            onSavePlannedWorkout(saved);
            setSelectedDate(saved.scheduledDate);
            setWeekStart(getWeekStartDateString(saved.scheduledDate));
            setShowRunModal(false);
            setEditingWorkout(null);
          }}
          onClose={() => {
            setShowRunModal(false);
            setEditingWorkout(null);
          }}
        />
      )}

      {showZonesModal && (
        <PaceZonesModal
          initialProfile={paceProfile}
          initialUnit={unit}
          onSave={(nextProfile, nextUnit) => {
            onSavePaceZones(nextProfile, nextUnit);
            setShowZonesModal(false);
          }}
          onClose={() => setShowZonesModal(false)}
        />
      )}

      {plansModalTab && (
        <RunPlansModal
          initialTab={plansModalTab}
          unit={unit}
          paceProfile={paceProfile}
          plannedWorkouts={plannedWorkouts}
          activePlan={activePlan}
          onApplyBatch={(upserts, deleteIds, nextActivePlan, msg) => {
            applyBatchWorkouts(upserts, deleteIds);
            if (onUpdateSettings) {
              onUpdateSettings({ activeRunPlan: nextActivePlan });
            }
            if (nextActivePlan) {
              setSelectedDate(todayStr);
              setWeekStart(getWeekStartDateString(todayStr));
            }
            setFitFeedback(msg);
          }}
          onClose={() => setPlansModalTab(null)}
        />
      )}
    </div>
  );
}
