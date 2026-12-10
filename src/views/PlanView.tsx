import { useMemo, useState } from 'react';
import {
  Calculator,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Footprints,
  Link2,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  RefreshCw,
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
  estimateRunWorkoutTotals,
  formatDistanceMeters,
  formatPace,
  formatPaceRange,
  formatStepSummary,
  getEffectiveRunUnit,
  RUN_WORKOUT_TEMPLATES,
} from '../engine/runningZones';
import { downloadBinaryFile, formatDuration } from '../lib/format';
import {
  formatStravaActualSummary,
  getStravaRunsByDate,
  getUnlinkedStravaRunsForWeek,
  getWeeklyStravaMeters,
} from '../lib/stravaPlanMatch';
import type { CoachAthleteLink } from '../types/coach';
import type {
  PlannedWorkout,
  RunDistanceUnit,
  RunningPaceProfile,
} from '../types/running';
import type { StravaRunSummary, UserSettings, Workout } from '../types/workout';
import { PaceZonesModal } from '../components/PaceZonesModal';
import { RunWorkoutModal } from '../components/RunWorkoutModal';

interface Props {
  settings: UserSettings;
  plannedWorkouts: PlannedWorkout[];
  completedWorkouts: Workout[];
  activeCoaches?: CoachAthleteLink[];
  intervalsConnected?: boolean;
  garminConnected?: boolean;
  onSavePlannedWorkout: (workout: PlannedWorkout) => void;
  onDeletePlannedWorkout: (plannedId: string) => void;
  onSavePaceZones: (profile: RunningPaceProfile | null, unit: RunDistanceUnit) => void;
  onStartPrescribedLift?: (strengthDayKey?: string) => void;
  onPushRunToIntervals?: (workout: PlannedWorkout) => Promise<void>;
  onPushRunToGarmin?: (workout: PlannedWorkout) => Promise<void>;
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
  onSavePlannedWorkout,
  onDeletePlannedWorkout,
  onSavePaceZones,
  onStartPrescribedLift,
  onPushRunToIntervals,
  onPushRunToGarmin,
  stravaRuns = [],
  stravaConnected = false,
  onRefreshStravaRuns,
}: Props) {
  const todayStr = toLocalDateString();
  const unit = getEffectiveRunUnit(settings);
  const paceProfile = settings.runningPaceProfile ?? null;

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [weekStart, setWeekStart] = useState<string>(() => getWeekStartDateString(todayStr));
  const [editingWorkout, setEditingWorkout] = useState<PlannedWorkout | null>(null);
  const [showRunModal, setShowRunModal] = useState(false);
  const [showZonesModal, setShowZonesModal] = useState(false);
  const [fitFeedback, setFitFeedback] = useState<string | null>(null);
  const [feedbackOpenId, setFeedbackOpenId] = useState<string | null>(null);
  const [rpeDraft, setRpeDraft] = useState<number>(6);
  const [commentDraft, setCommentDraft] = useState<string>('');
  const [pushingId, setPushingId] = useState<string | null>(null);
  const [syncingStrava, setSyncingStrava] = useState(false);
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

  const weeklyPlannedMeters = useMemo(
    () =>
      weekWorkouts.reduce((sum, pw) => {
        if (pw.sport !== 'run') return sum;
        const est =
          pw.estimatedDistanceMeters ??
          estimateRunWorkoutTotals(pw.steps ?? [], paceProfile).distanceMeters;
        return sum + (est || 0);
      }, 0),
    [weekWorkouts, paceProfile]
  );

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

  const handleOpenTemplate = (templateId: string) => {
    const tpl = RUN_WORKOUT_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const steps = tpl.buildSteps(unit);
    const est = estimateRunWorkoutTotals(steps, paceProfile);
    setEditingWorkout({
      id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      scheduledDate: selectedDate,
      sport: 'run',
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
    const bytes = encodePlannedRunToFitBytes(workout, paceProfile);
    if (!bytes) {
      setFitFeedback('Add at least one step to export a watch .fit workout.');
      return;
    }
    const slug =
      workout.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'run-workout';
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
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">Hybrid Run Plan</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Schedule runs, compute pace zones &amp; export watch .fit workouts
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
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
              Sync Strava
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingWorkout(null);
              setShowRunModal(true);
            }}
            className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1 active:scale-95 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Run
          </button>
        </div>
      </div>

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

      {/* Pace Zones Card */}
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

      {/* Week Calendar Strip */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWeekStart(addDaysToDateString(weekStart, -7))}
              className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center"
              aria-label="Previous week"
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
              {weekLabel}
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(addDaysToDateString(weekStart, 7))}
              className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center"
              aria-label="Next week"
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
          <span className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
            {weeklyStravaMeters > 0 && weeklyPlannedMeters > 0
              ? `${formatDistanceMeters(weeklyStravaMeters, unit)} / ${formatDistanceMeters(weeklyPlannedMeters, unit)} planned`
              : weeklyStravaMeters > 0
              ? `${formatDistanceMeters(weeklyStravaMeters, unit)} run (Strava)`
              : `${formatDistanceMeters(weeklyPlannedMeters, unit)} planned`}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {weekDates.map((dStr, idx) => {
            const isSelected = dStr === selectedDate;
            const isToday = dStr === todayStr;
            const dayNum = parseLocalDateNoon(dStr).getDate();
            const dayPlanned = plannedByDate.get(dStr) ?? [];
            const dayStravaRuns = stravaRunsByDate.get(dStr) ?? [];
            const dayLifts = liftCountByDate.get(dStr) ?? 0;

            return (
              <button
                key={dStr}
                type="button"
                onClick={() => setSelectedDate(dStr)}
                className={`rounded-xl py-2 px-1 flex flex-col items-center gap-1 border transition ${
                  isSelected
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

        {/* Quick-Add Templates for Selected Day */}
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
          <div className="text-[11px] text-[var(--text-secondary)]">
            Quick add on <span className="font-semibold">{formatShortCalendarDate(selectedDate)}</span>:
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {RUN_WORKOUT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleOpenTemplate(tpl.id)}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold shrink-0 hover:border-[var(--accent)]"
              >
                + {tpl.label}
              </button>
            ))}
          </div>
        </div>
      </section>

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
            <Footprints className="h-7 w-7 text-[var(--text-muted)] mx-auto" />
            <div className="text-sm font-bold">No runs scheduled this week</div>
            <p className="text-xs text-[var(--text-secondary)]">
              Pick a quick template above or tap Add Run. Upcoming Long Runs, Key workouts, and
              Races automatically guide your lifting volume in Train.
            </p>
          </div>
        ) : (
          weekTimeline.map((item) => {
            if (item.kind === 'strava') {
              const isSelectedDay = item.date === selectedDate;
              const actualSummary = formatStravaActualSummary(item.run, unit);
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
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FC4C02]/15 text-[#FC4C02]">
                          Strava
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--emerald-soft)] text-[var(--emerald)]">
                          Completed
                        </span>
                      </div>
                      <h3 className="text-sm font-bold mt-1">{item.run.name}</h3>
                    </div>
                    <a
                      href={`https://www.strava.com/activities/${item.run.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-[#FC4C02] flex items-center gap-1 shrink-0 hover:underline"
                    >
                      <span>View on Strava</span>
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
            const badge = PRIORITY_BADGES[pw.priority ?? 'easy'] ?? PRIORITY_BADGES.easy;
            const est =
              pw.estimatedDistanceMeters != null && pw.estimatedDurationSec != null
                ? {
                    distanceMeters: pw.estimatedDistanceMeters,
                    durationSec: pw.estimatedDurationSec,
                  }
                : estimateRunWorkoutTotals(pw.steps ?? [], paceProfile);
            const linkedStravaRun =
              pw.sport === 'run'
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
                className={`rounded-2xl border bg-[var(--bg-card)] p-4 space-y-2.5 transition ${
                  isSelectedDay
                    ? 'border-[var(--accent)]'
                    : 'border-[var(--border-subtle)]'
                } ${isDone ? 'opacity-75' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[var(--text-secondary)]">
                        {formatShortCalendarDate(pw.scheduledDate)}
                      </span>
                      {pw.coachId && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-bold text-[10px]">
                          Coach
                        </span>
                      )}
                      {pw.sport === 'run' ? (
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${badge.className}`}>
                          {badge.label}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] font-bold text-[10px] uppercase">
                          {pw.sport}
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
                    <h3 className="text-sm font-bold mt-1">{pw.title}</h3>
                    {pw.sport === 'run' && (
                      <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                        ~{formatDistanceMeters(est.distanceMeters, unit)} ·{' '}
                        {formatDuration(est.durationSec)}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {pw.sport !== 'run' && onStartPrescribedLift && (
                      <button
                        type="button"
                        onClick={() => onStartPrescribedLift(pw.strengthDayKey)}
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
                      className={`h-8 w-8 rounded-lg flex items-center justify-center border ${
                        isDone
                          ? 'bg-[var(--emerald)] border-[var(--emerald)] text-white'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                      title={isDone ? 'Mark planned' : 'Mark completed'}
                      aria-label={isDone ? 'Mark planned' : 'Mark completed'}
                    >
                      <Check className="h-3.5 w-3.5" />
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
                    {pw.sport === 'run' && garminConnected && onPushRunToGarmin && (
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
                    {pw.sport === 'run' && intervalsConnected && onPushRunToIntervals && (
                      <button
                        type="button"
                        disabled={pushingId === pw.id}
                        onClick={async () => {
                          setPushingId(pw.id);
                          setFitFeedback(null);
                          try {
                            await onPushRunToIntervals(pw);
                            setFitFeedback(
                              `Synced "${pw.title}" to Intervals.icu (pushes automatically to linked GPS watches).`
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
                        title="Push structured workout to watch via Intervals.icu"
                      >
                        <Watch className="h-3 w-3" />
                        {pushingId === pw.id
                          ? 'Syncing'
                          : pw.intervalsEventId != null
                          ? 'Watch ✓'
                          : 'Watch'}
                      </button>
                    )}
                    {pw.sport === 'run' && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadRunFit(pw)}
                        className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1"
                        title="Download Garmin/watch .fit workout"
                      >
                        <Download className="h-3 w-3 text-[var(--accent)]" />
                        .fit
                      </button>
                    )}
                    {pw.sport === 'run' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWorkout(pw);
                          setShowRunModal(true);
                        }}
                        className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
                        aria-label="Edit planned run"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeletePlannedWorkout(pw.id)}
                      className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                      aria-label="Delete planned run"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {pw.steps && pw.steps.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-[var(--border-subtle)]">
                    {pw.steps.map((node) => (
                      <div key={node.id} className="text-[11px] text-[var(--text-secondary)]">
                        • {formatStepSummary(node, unit, paceProfile)}
                      </div>
                    ))}
                  </div>
                )}

                {pw.sport === 'run' && linkedStravaRun && actualSummary && (
                  <div className="rounded-xl bg-[#FC4C02]/10 border border-[#FC4C02]/25 px-3 py-2 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#FC4C02] truncate">
                        Strava · {linkedStravaRun.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={`https://www.strava.com/activities/${linkedStravaRun.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-[#FC4C02] flex items-center gap-0.5 hover:underline"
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
                          title="Unlink Strava run"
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
                            <span className="px-1.5 py-0.5 rounded bg-[var(--bg-card)]/70 border border-[#FC4C02]/25 text-[10px] font-semibold text-[var(--text-primary)]">
                              {sign}
                              {Math.abs(deltaUnits).toFixed(1)} {unit} vs plan ({pct}%)
                            </span>
                          );
                        })()}
                    </div>
                  </div>
                )}

                {pw.sport === 'run' && !linkedStravaRun && pw.completedStravaActivityId != null && (
                  <div className="rounded-xl bg-[#FC4C02]/10 border border-[#FC4C02]/25 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <a
                      href={`https://www.strava.com/activities/${pw.completedStravaActivityId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-[#FC4C02] flex items-center gap-1 hover:underline"
                    >
                      Linked to Strava Activity #{pw.completedStravaActivityId}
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
                )}

                {pw.sport === 'run' &&
                  pw.completedStravaActivityId == null &&
                  stravaRuns.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setLinkingId(linkingId === pw.id ? null : pw.id)
                        }
                        className="text-[11px] font-semibold text-[#FC4C02] flex items-center gap-1"
                      >
                        <Link2 className="h-3 w-3" />
                        {linkingId === pw.id ? 'Hide Strava runs' : 'Link Strava run'}
                      </button>
                      {linkingId === pw.id && (
                        <div className="mt-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2 space-y-1 max-h-40 overflow-y-auto">
                          {[...stravaRuns]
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

                {pw.notes && !pw.coachComment && (
                  <p className="text-[11px] italic text-[var(--text-muted)]">{pw.notes}</p>
                )}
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

      {showRunModal && (
        <RunWorkoutModal
          initialWorkout={editingWorkout}
          defaultDate={selectedDate}
          unit={unit}
          paceProfile={paceProfile}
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
    </div>
  );
}
