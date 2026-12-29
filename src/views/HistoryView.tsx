import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  Bike,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Dumbbell,
  ExternalLink,
  Flame,
  HeartPulse,
  Mountain,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { buildExerciseMap } from '../data/exercises';
import { formatGymProfileLabel, MUSCLE_LABELS, SPLITS } from '../data/splits';
import { calculateWorkoutMuscleImpact } from '../engine/freshness';
import { getDumbbellMode } from '../engine/progression';
import { formatDistanceMeters, formatPace } from '../engine/runningZones';
import { formatCyclingSpeed } from '../lib/enduranceSports';
import { isTimedExercise } from '../lib/liftDetail';
import {
  getEffortRatingMeta,
  getSessionRpeMeta,
  isMobilityContext,
  SESSION_RPE_VALUES,
} from '../lib/effortRating';
import {
  computeWorkoutVolume,
  downloadBinaryFile,
  formatDateShort,
  formatDuration,
  formatVolume,
} from '../lib/format';
import {
  buildUnifiedHistoryItems,
  extractUnifiedHistoryMonths,
  filterHistoryFeed,
  formatMonthKeyLabel,
  isHistoryWorkoutItem,
  type HistoryActivityKind,
  type HistoryFeedItem,
} from '../lib/historyFilter';
import {
  getEnduranceActivityExternalUrl,
  isGarminActivityId,
} from '../lib/stravaPlanMatch';
import type { PlannedWorkout, RunDistanceUnit } from '../types/running';
import type {
  ExerciseDef,
  MuscleGroup,
  StravaRunSummary,
  Units,
  Workout,
} from '../types/workout';
import { GymProfileIcon } from '../components/GymProfileIcon';
import { MuscleImpactCard } from '../components/MuscleImpactCard';
import { useBackHandler } from '../lib/useBackHandler';

function getWorkoutTopMuscles(
  workout: Workout,
  exerciseMap: Record<string, ExerciseDef>,
  max = 4
): Array<{ muscle: MuscleGroup; label: string; sets: number }> {
  const counts = new Map<MuscleGroup, number>();
  for (const ex of workout.exercises) {
    const def = exerciseMap[ex.exerciseId];
    if (!def) continue;
    const workingCount = ex.sets.filter((s) => !s.isWarmup && s.completed).length;
    if (workingCount <= 0) continue;
    for (const m of def.primaryMuscles) {
      counts.set(m, (counts.get(m) ?? 0) + workingCount);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([muscle, sets]) => ({
      muscle,
      label: MUSCLE_LABELS[muscle] ?? muscle,
      sets,
    }));
}

interface Props {
  workouts: Workout[];
  units: Units;
  customExercises: ExerciseDef[];
  stravaConnected: boolean;
  stravaRuns?: StravaRunSummary[];
  plannedWorkouts?: PlannedWorkout[];
  runDistanceUnit?: RunDistanceUnit;
  hasActiveDraft: boolean;
  onPostToStrava: (workout: Workout) => Promise<void>;
  onRepeatWorkout: (source: Workout) => void;
  onUpdateWorkout: (updated: Workout) => void;
  onDeleteWorkout: (workoutId: string) => void;
}

export function HistoryView({
  workouts,
  units,
  customExercises,
  stravaConnected,
  stravaRuns = [],
  plannedWorkouts = [],
  runDistanceUnit = units === 'kg' ? 'km' : 'mi',
  hasActiveDraft,
  onPostToStrava,
  onRepeatWorkout,
  onUpdateWorkout,
  onDeleteWorkout,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Workout | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRepeat, setConfirmRepeat] = useState(false);
  const [cardConfirmDeleteId, setCardConfirmDeleteId] = useState<string | null>(null);
  const [postingStrava, setPostingStrava] = useState(false);
  const [stravaError, setStravaError] = useState<string | null>(null);
  const [fitDownloadStatus, setFitDownloadStatus] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<HistoryActivityKind[]>([]);
  const [prsOnly, setPrsOnly] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});
  const [desktopPreviewId, setDesktopPreviewId] = useState<string | null>(null);

  const exerciseMap = useMemo(
    () => buildExerciseMap(customExercises),
    [customExercises]
  );

  const unifiedItems = useMemo(
    () =>
      buildUnifiedHistoryItems({
        workouts,
        exerciseMap,
        stravaRuns,
        plannedWorkouts,
      }),
    [workouts, exerciseMap, stravaRuns, plannedWorkouts]
  );

  const typeCounts = useMemo(() => {
    let lift = 0;
    let run = 0;
    let bike = 0;
    let mobility = 0;
    let physical_therapy = 0;
    let prs = 0;
    for (const item of unifiedItems) {
      if (item.kind === 'lift') lift++;
      else if (item.kind === 'run') run++;
      else if (item.kind === 'bike') bike++;
      else if (item.kind === 'physical_therapy') physical_therapy++;
      else mobility++;
      if (isHistoryWorkoutItem(item) && item.prCount > 0) prs++;
    }
    return { total: unifiedItems.length, lift, run, bike, mobility, physical_therapy, prs };
  }, [unifiedItems]);

  const monthOptions = useMemo(() => extractUnifiedHistoryMonths(unifiedItems), [unifiedItems]);

  const filteredItems = useMemo(
    () =>
      filterHistoryFeed(unifiedItems, exerciseMap, {
        query: searchQuery,
        monthKey: selectedMonth,
        fromDate,
        toDate,
        activityTypes: selectedTypes,
        prsOnly,
      }),
    [unifiedItems, exerciseMap, searchQuery, selectedMonth, fromDate, toDate, selectedTypes, prsOnly]
  );

  const hasActiveFilter = Boolean(
    searchQuery.trim() ||
      selectedMonth !== 'all' ||
      fromDate ||
      toDate ||
      selectedTypes.length > 0 ||
      prsOnly
  );

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedMonth('all');
    setFromDate('');
    setToDate('');
    setSelectedTypes([]);
    setPrsOnly(false);
  };

  const toggleActivityType = (kind: HistoryActivityKind) => {
    setSelectedTypes((prev) =>
      prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]
    );
  };

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; items: HistoryFeedItem[] }>();
    for (const item of filteredItems) {
      const existing = map.get(item.monthKey);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.monthKey, { label: formatMonthKeyLabel(item.monthKey), items: [item] });
      }
    }
    return Array.from(map.entries());
  }, [filteredItems]);

  const previewItem =
    filteredItems.find((item) => item.id === desktopPreviewId) ?? filteredItems[0] ?? null;

  const activeDetail = workouts.find((w) => w.id === selectedId) ?? null;

  const openDetail = (w: Workout) => {
    setSelectedId(w.id);
    setEditing(structuredClone(w));
    setConfirmDelete(false);
    setConfirmRepeat(false);
    setStravaError(null);
    setFitDownloadStatus(null);
  };

  const handleDownloadFit = async (workout: Workout) => {
    try {
      setFitDownloadStatus(null);
      const { encodeWorkoutToFitBytes } = await import('../engine/stravaFit');
      const bytes = encodeWorkoutToFitBytes(workout, exerciseMap, units);
      if (!bytes) {
        setFitDownloadStatus('No completed working sets to export.');
        return;
      }
      const dateSlug = (workout.completedAt ?? workout.startedAt).slice(0, 10);
      const titleSlug =
        workout.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || 'workout';
      downloadBinaryFile(`foundry-${dateSlug}-${titleSlug}.fit`, bytes);
      setFitDownloadStatus('Saved .fit workout file.');
    } catch {
      setFitDownloadStatus('Could not build .fit file.');
    }
  };

  const handleSaveEdit = () => {
    if (!editing) return;
    const now = new Date().toISOString();
    const updated: Workout = {
      ...editing,
      stravaActivityId: activeDetail?.stravaActivityId ?? editing.stravaActivityId,
      totalVolume: computeWorkoutVolume(editing),
      updatedAt: now,
    };
    onUpdateWorkout(updated);
    setSelectedId(null);
    setEditing(null);
  };

  const handleRequestCloseDetail = () => {
    if (
      editing &&
      activeDetail &&
      JSON.stringify({
        title: editing.title,
        notes: editing.notes,
        exercises: editing.exercises,
      }) !==
        JSON.stringify({
          title: activeDetail.title,
          notes: activeDetail.notes,
          exercises: activeDetail.exercises,
        }) &&
      !window.confirm('Discard unsaved edits to this workout?')
    ) {
      return;
    }
    setSelectedId(null);
    setEditing(null);
  };

  const closeDetailRef = useRef(handleRequestCloseDetail);
  closeDetailRef.current = handleRequestCloseDetail;
  const isDetailOpen = Boolean(activeDetail && editing);
  useBackHandler(handleRequestCloseDetail, isDetailOpen);

  useEffect(() => {
    if (!isDetailOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDetailRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDetailOpen]);

  const filteredSummary = useMemo(() => {
    let totalVolume = 0;
    let totalPrs = 0;
    let totalRunMeters = 0;
    let totalBikeMeters = 0;
    for (const item of filteredItems) {
      if (item.kind === 'run') {
        totalRunMeters += item.distanceMeters || 0;
      } else if (item.kind === 'bike') {
        totalBikeMeters += item.distanceMeters || 0;
      } else if (isHistoryWorkoutItem(item)) {
        totalVolume += item.workout.totalVolume || 0;
        totalPrs += item.prCount;
      }
    }
    return { totalVolume, totalPrs, totalRunMeters, totalBikeMeters };
  }, [filteredItems]);

  return (
    <div className="space-y-5 pb-28">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">Workout History</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {hasActiveFilter
              ? `${filteredItems.length} of ${typeCounts.total} sessions match · select any to inspect`
              : `${typeCounts.total} logged sessions · lifts, runs & mobility`}
          </p>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-6 lg:items-start space-y-5 lg:space-y-0">
      <div className="space-y-4">
      {typeCounts.total > 0 && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workouts, lifts, runs, muscles..."
                className="w-full h-9 pl-8 pr-8 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowDateFilter((prev) => !prev)}
              className={`h-9 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 shrink-0 ${
                showDateFilter || fromDate || toDate
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Dates
            </button>
          </div>

          {/* Activity Type Filter Toggles */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter history by activity type"
          >
            <button
              type="button"
              onClick={() => setSelectedTypes([])}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                selectedTypes.length === 0
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              All ({typeCounts.total})
            </button>
            <button
              type="button"
              onClick={() => toggleActivityType('lift')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition ${
                selectedTypes.includes('lift')
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Dumbbell className="h-3 w-3" />
              Lifts ({typeCounts.lift})
            </button>
            <button
              type="button"
              onClick={() => toggleActivityType('run')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition ${
                selectedTypes.includes('run')
                  ? 'bg-[var(--blue)] border-[var(--blue)] text-white'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Activity className="h-3 w-3" />
              Runs ({typeCounts.run})
            </button>
            {typeCounts.bike > 0 && (
              <button
                type="button"
                onClick={() => toggleActivityType('bike')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition ${
                  selectedTypes.includes('bike')
                    ? 'bg-[var(--blue)] border-[var(--blue)] text-white'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Bike className="h-3 w-3" />
                Rides ({typeCounts.bike})
              </button>
            )}
            <button
              type="button"
              onClick={() => toggleActivityType('mobility')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition ${
                selectedTypes.includes('mobility')
                  ? 'bg-[var(--amber)] border-[var(--amber)] text-white'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Mobility ({typeCounts.mobility})
            </button>
            {typeCounts.physical_therapy > 0 && (
              <button
                type="button"
                onClick={() => toggleActivityType('physical_therapy')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition ${
                  selectedTypes.includes('physical_therapy')
                    ? 'bg-[var(--blue)] border-[var(--blue)] text-white'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <HeartPulse className="h-3 w-3" />
                PT ({typeCounts.physical_therapy})
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrsOnly((prev) => !prev)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition ${
                prsOnly
                  ? 'bg-[var(--amber-soft)] border-[var(--amber)] text-[var(--amber)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Only show sessions containing personal records"
            >
              <Award className="h-3 w-3" />
              PRs ({typeCounts.prs})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Filter by month"
              className="flex-1 h-8 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-semibold"
            >
              <option value="all">All Months ({typeCounts.total})</option>
              {monthOptions.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label} ({m.count})
                </option>
              ))}
            </select>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="h-8 px-2.5 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold text-[var(--accent)] shrink-0"
              >
                Reset
              </button>
            )}
          </div>

          {showDateFilter && (
            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">From date</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-medium"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-muted)] block">To date</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-medium"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {filteredItems.length > 0 && (
        <div className="rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
          <span className="font-semibold text-[var(--text-primary)]">
            {filteredItems.length} session{filteredItems.length === 1 ? '' : 's'}
          </span>
          <span className="text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5">
            {filteredSummary.totalVolume > 0 && (
              <span>{formatVolume(filteredSummary.totalVolume, units)}</span>
            )}
            {filteredSummary.totalRunMeters > 0 && (
              <span>
                {filteredSummary.totalVolume > 0 ? '· ' : ''}
                {formatDistanceMeters(filteredSummary.totalRunMeters, runDistanceUnit)} run
              </span>
            )}
            {filteredSummary.totalBikeMeters > 0 && (
              <span>
                {filteredSummary.totalVolume > 0 || filteredSummary.totalRunMeters > 0 ? '· ' : ''}
                {formatDistanceMeters(filteredSummary.totalBikeMeters, runDistanceUnit)} ride
              </span>
            )}
            {filteredSummary.totalPrs > 0 && (
              <span className="text-[var(--amber)] font-semibold">
                · {filteredSummary.totalPrs} PR{filteredSummary.totalPrs === 1 ? '' : 's'}
              </span>
            )}
          </span>
        </div>
      )}

      {grouped.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center space-y-2">
          <Calendar className="h-8 w-8 text-[var(--text-muted)] mx-auto" />
          <div className="font-semibold text-sm">
            {typeCounts.total === 0 ? 'No workouts logged yet' : 'No matching sessions'}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {typeCounts.total === 0
              ? 'Finish your first lift, run, or mobility session and it will appear here and sync to the cloud.'
              : 'Try clearing your search or switching activity type / date filters.'}
          </p>
          {typeCounts.total > 0 && hasActiveFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-1 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-bold"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        grouped.map(([monthKey, group], monthIdx) => {
          const isCollapsed = hasActiveFilter
            ? false
            : collapsedMonths[monthKey] ?? monthIdx >= 2;
          return (
            <div key={monthKey} className="space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  setCollapsedMonths((prev) => ({
                    ...prev,
                    [monthKey]: !isCollapsed,
                  }))
                }
                aria-expanded={!isCollapsed}
                className="w-full flex items-center justify-between px-1 py-0.5 text-left"
              >
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {group.label}
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] tabular-nums">
                  {group.items.length}
                  {isCollapsed ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5" />
                  )}
                </span>
              </button>
              {!isCollapsed &&
                group.items.map((item) => {
                  const isSelectedOnDesktop = previewItem?.id === item.id;

                  if (!isHistoryWorkoutItem(item)) {
                    const isBike = item.kind === 'bike';
                    const paceLabel = isBike
                      ? formatCyclingSpeed(item.distanceMeters, item.durationSec, runDistanceUnit)
                      : item.distanceMeters > 50 && item.durationSec > 0
                      ? formatPace(
                          item.durationSec / (item.distanceMeters / 1000),
                          runDistanceUnit
                        )
                      : null;

                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setDesktopPreviewId(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDesktopPreviewId(item.id);
                          }
                        }}
                        className={`w-full text-left rounded-2xl bg-[var(--bg-card)] p-4 hover:border-[var(--accent)]/60 transition cursor-pointer border ${
                          isSelectedOnDesktop
                            ? 'lg:border-2 lg:border-[var(--accent)] lg:ring-2 lg:ring-[var(--accent)]/25 lg:bg-[var(--accent-soft)]/25 lg:shadow-md border-[var(--border-subtle)]'
                            : 'border-[var(--border-subtle)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap">
                              <span>
                                {formatDateShort(new Date(item.timestampMs).toISOString())}
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-[var(--blue)] font-semibold">
                                {isBike ? (
                                  <Bike className="h-3 w-3 shrink-0" />
                                ) : (
                                  <Activity className="h-3 w-3 shrink-0" />
                                )}
                                {item.sportType}
                              </span>
                            </div>
                            <div className="text-base font-bold mt-0.5">{item.title}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isSelectedOnDesktop && (
                              <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold uppercase tracking-wide">
                                Selected
                              </span>
                            )}
                            {item.stravaActivityId && (() => {
                              const isGarmin = isGarminActivityId(item.stravaActivityId);
                              return (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    isGarmin
                                      ? 'bg-sky-500/15 text-sky-400'
                                      : 'bg-[#FC4C02]/15 text-[#FC4C02]'
                                  }`}
                                >
                                  {isGarmin ? 'Garmin' : 'Strava'}
                                </span>
                              );
                            })()}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)] tabular-nums">
                          {item.distanceMeters > 0 && (
                            <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                              {formatDistanceMeters(item.distanceMeters, runDistanceUnit)}
                            </span>
                          )}
                          {item.durationSec > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-[var(--blue)]" />
                              {formatDuration(item.durationSec)}
                            </span>
                          )}
                          {paceLabel && (
                            <span>{isBike ? paceLabel : `${paceLabel} avg`}</span>
                          )}
                          {isBike && item.averageWatts && (
                            <span className="font-semibold text-[var(--text-primary)]">
                              {Math.round(item.averageWatts)} W
                            </span>
                          )}
                          {item.averageHeartrate && (
                            <span className="inline-flex items-center gap-1">
                              <HeartPulse className="h-3.5 w-3.5 text-[var(--accent)]" />
                              {Math.round(item.averageHeartrate)} bpm
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }

                  const w = item.workout;
                  const prCount = item.prCount;
                  const workingCount = w.exercises.reduce(
                    (acc, e) => acc + e.sets.filter((s) => !s.isWarmup && s.completed).length,
                    0
                  );
                  const isCardDeleting = cardConfirmDeleteId === w.id;

                  return (
                    <div
                      key={w.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setDesktopPreviewId(w.id);
                        if (typeof window === 'undefined' || window.innerWidth < 1024) {
                          openDetail(w);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDesktopPreviewId(w.id);
                          if (typeof window === 'undefined' || window.innerWidth < 1024) {
                            openDetail(w);
                          }
                        }
                      }}
                      className={`w-full text-left rounded-2xl bg-[var(--bg-card)] p-4 hover:border-[var(--accent)]/60 transition cursor-pointer border ${
                        isSelectedOnDesktop
                          ? 'lg:border-2 lg:border-[var(--accent)] lg:ring-2 lg:ring-[var(--accent)]/25 lg:bg-[var(--accent-soft)]/25 lg:shadow-md border-[var(--border-subtle)]'
                          : 'border-[var(--border-subtle)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div>
                          <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap">
                            <span>{formatDateShort(w.completedAt ?? w.startedAt)}</span>
                            <span>·</span>
                            {item.kind === 'mobility' ? (
                              <span className="inline-flex items-center gap-1 text-[var(--amber)] font-semibold">
                                <Sparkles className="h-3 w-3 shrink-0" />
                                Mobility
                              </span>
                            ) : item.kind === 'physical_therapy' ? (
                              <span className="inline-flex items-center gap-1 text-[var(--blue)] font-semibold">
                                <HeartPulse className="h-3 w-3 shrink-0" />
                                Physical Therapy
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <GymProfileIcon profile={w.gymProfile} className="h-3 w-3 shrink-0" />
                                {formatGymProfileLabel(w.gymProfile)}
                              </span>
                            )}
                          </div>
                          <div className="text-base font-bold mt-0.5">{w.title}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {w.painScore != null && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                                w.painScore >= 6
                                  ? 'bg-red-500/20 text-red-400'
                                  : w.painScore >= 4
                                  ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                                  : w.painScore >= 1
                                  ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                                  : 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                              }`}
                            >
                              Pain {w.painScore}/10
                            </span>
                          )}
                          {(() => {
                            const rpeMeta = getSessionRpeMeta(w.sessionRpe);
                            if (!rpeMeta) return null;
                            return (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${rpeMeta.badgeClass}`}
                              >
                                RPE {rpeMeta.value}
                              </span>
                            );
                          })()}
                          {isSelectedOnDesktop && (
                            <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold uppercase tracking-wide">
                              Selected
                            </span>
                          )}
                          {w.notes?.includes('Synced from Garmin Watch') && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 text-[10px] font-bold">
                              Garmin
                            </span>
                          )}
                          {w.stravaActivityId && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FC4C02]/15 text-[#FC4C02] text-[10px] font-bold">
                              Strava
                            </span>
                          )}
                          {prCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--amber-soft)] text-[var(--amber)] text-[11px] font-bold flex items-center gap-1">
                              <Award className="h-3 w-3" />
                              {prCount} PR{prCount > 1 ? 's' : ''}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCardConfirmDeleteId(isCardDeleting ? null : w.id);
                            }}
                            className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-red-400 flex items-center justify-center"
                            aria-label="Delete workout"
                            title="Delete workout"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isCardDeleting && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mb-2.5 rounded-xl bg-red-500/10 border border-red-500/30 p-2.5 flex items-center justify-between text-xs"
                        >
                          <span className="text-red-300 font-medium">Delete this workout?</span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCardConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteWorkout(w.id);
                                setCardConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-red-500 text-white font-semibold"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)] tabular-nums mb-2">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                          {formatDuration(w.durationSec)}
                        </span>
                        {item.kind === 'lift' && (
                          <span className="inline-flex items-center gap-1">
                            <Flame className="h-3.5 w-3.5 text-[var(--emerald)]" />
                            {formatVolume(w.totalVolume, units)}
                          </span>
                        )}
                        <span>
                          {w.exercises.length}{' '}
                          {item.kind === 'mobility' || item.kind === 'physical_therapy'
                            ? 'drills'
                            : 'lifts'}{' '}
                          · {workingCount} sets
                        </span>
                      </div>

                      {item.kind === 'lift' && (() => {
                        const topMuscles = getWorkoutTopMuscles(w, exerciseMap, 4);
                        if (topMuscles.length === 0) return null;
                        return (
                          <div className="flex flex-wrap gap-1 mb-1.5">
                            {topMuscles.map((m) => (
                              <span
                                key={m.muscle}
                                className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums"
                              >
                                {m.label} · {m.sets}
                              </span>
                            ))}
                          </div>
                        );
                      })()}

                      <div className="text-xs text-[var(--text-muted)] truncate">
                        {w.exercises
                          .map((e) => exerciseMap[e.exerciseId]?.name ?? e.exerciseId)
                          .join(' · ')}
                      </div>
                    </div>
                  );
                })}
            </div>
          );
        })
      )}
      </div>

      {/* Desktop Right-Hand Selected Session Inspector */}
      <div className="hidden lg:block lg:sticky lg:top-6">
        {(() => {
          if (!previewItem) {
            return (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center text-xs text-[var(--text-muted)]">
                Select any logged workout, run, or mobility session on the left to inspect its full
                details.
              </div>
            );
          }

          const selectedHeading =
            previewItem.kind === 'run'
              ? 'Selected Run'
              : previewItem.kind === 'bike'
              ? 'Selected Ride'
              : previewItem.kind === 'mobility'
              ? 'Selected Mobility Session'
              : previewItem.kind === 'physical_therapy'
              ? 'Selected PT Session'
              : 'Selected Workout';

          if (!isHistoryWorkoutItem(previewItem)) {
            const isBike = previewItem.kind === 'bike';
            const runDateLabel = formatDateShort(new Date(previewItem.timestampMs).toISOString());
            const paceLabel = isBike
              ? formatCyclingSpeed(previewItem.distanceMeters, previewItem.durationSec, runDistanceUnit) ?? '—'
              : previewItem.distanceMeters > 50 && previewItem.durationSec > 0
              ? formatPace(
                  previewItem.durationSec / (previewItem.distanceMeters / 1000),
                  runDistanceUnit
                )
              : '—';

            return (
              <div className="rounded-2xl border-2 border-[var(--accent)] bg-[var(--bg-card)] shadow-lg overflow-hidden">
                <div className="px-5 py-2.5 bg-[var(--accent-soft)] border-b border-[var(--accent)]/25 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                    {selectedHeading}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    {runDateLabel}
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-[var(--blue)] font-semibold">
                        {previewItem.sportType}
                      </div>
                      <h3 className="text-lg font-extrabold mt-0.5">{previewItem.title}</h3>
                    </div>
                    {previewItem.stravaActivityId && (() => {
                      const ext = getEnduranceActivityExternalUrl(
                        previewItem.stravaRun ?? previewItem.stravaActivityId
                      );
                      const isGarmin = ext.provider === 'Garmin';
                      return (
                        <a
                          href={ext.url}
                          target="_blank"
                          rel="noreferrer"
                          className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 shrink-0 ${
                            isGarmin
                              ? 'bg-sky-500/15 border-sky-500/30 text-sky-400'
                              : 'bg-[#FC4C02]/15 border-[#FC4C02]/30 text-[#FC4C02]'
                          }`}
                        >
                          View on {ext.provider}
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      );
                    })()}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                    <div className="rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Distance
                      </div>
                      <div className="text-base font-extrabold mt-0.5">
                        {previewItem.distanceMeters > 0
                          ? formatDistanceMeters(previewItem.distanceMeters, runDistanceUnit)
                          : '—'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Duration
                      </div>
                      <div className="text-base font-extrabold mt-0.5">
                        {previewItem.durationSec > 0 ? formatDuration(previewItem.durationSec) : '—'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        {isBike ? 'Avg Speed' : 'Avg Pace'}
                      </div>
                      <div className="text-base font-extrabold mt-0.5">{paceLabel}</div>
                    </div>
                    <div className="rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        {isBike && previewItem.averageWatts
                          ? 'Avg Power'
                          : previewItem.averageHeartrate
                          ? 'Avg HR'
                          : 'Elevation'}
                      </div>
                      <div className="text-base font-extrabold mt-0.5 flex items-center gap-1">
                        {isBike && previewItem.averageWatts ? (
                          `${Math.round(previewItem.averageWatts)} W`
                        ) : previewItem.averageHeartrate ? (
                          `${Math.round(previewItem.averageHeartrate)} bpm`
                        ) : (
                          <>
                            <Mountain className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            {Math.round(previewItem.elevationGainMeters)} m
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {previewItem.notes && (
                    <div className="rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                      {previewItem.notes}
                    </div>
                  )}
                </div>
              </div>
            );
          }

          const previewWorkout = previewItem.workout;
          const dateLabel = formatDateShort(
            previewWorkout.completedAt ?? previewWorkout.startedAt
          );

          return (
            <div className="rounded-2xl border-2 border-[var(--accent)] bg-[var(--bg-card)] shadow-lg overflow-hidden">
              <div className="px-5 py-2.5 bg-[var(--accent-soft)] border-b border-[var(--accent)]/25 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                  {selectedHeading}
                </span>
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {dateLabel}
                </span>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {previewItem.kind === 'mobility'
                        ? 'Mobility & Recovery Routine'
                        : previewItem.kind === 'physical_therapy'
                        ? 'Programmed Physical Therapy'
                        : formatGymProfileLabel(previewWorkout.gymProfile)}
                    </div>
                    <h3 className="text-lg font-extrabold mt-0.5">{previewWorkout.title}</h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                      <span>{formatDuration(previewWorkout.durationSec)}</span>
                      {previewItem.kind === 'lift' && (
                        <>
                          <span>&middot;</span>
                          <span>{formatVolume(previewWorkout.totalVolume, units)}</span>
                        </>
                      )}
                      <span>&middot;</span>
                      <span>
                        {previewWorkout.exercises.length}{' '}
                        {previewItem.kind === 'mobility' ||
                        previewItem.kind === 'physical_therapy'
                          ? 'drills'
                          : 'exercises'}
                      </span>
                      {previewWorkout.painScore != null && (
                        <>
                          <span>&middot;</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              previewWorkout.painScore >= 6
                                ? 'bg-red-500/20 text-red-400'
                                : previewWorkout.painScore >= 4
                                ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                                : previewWorkout.painScore >= 1
                                ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                                : 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                            }`}
                          >
                            Pain {previewWorkout.painScore}/10
                          </span>
                        </>
                      )}
                      {(() => {
                        const rpeMeta = getSessionRpeMeta(previewWorkout.sessionRpe);
                        if (!rpeMeta) return null;
                        return (
                          <>
                            <span>&middot;</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${rpeMeta.badgeClass}`}
                            >
                              RPE {rpeMeta.value}/10 ({rpeMeta.label})
                            </span>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => handleDownloadFit(previewWorkout)}
                      className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--emerald)]" />
                      Garmin .FIT
                    </button>
                    <button
                      type="button"
                      onClick={() => openDetail(previewWorkout)}
                      className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit Sets
                    </button>
                  </div>
                </div>

                {previewWorkout.notes && (
                  <div className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                    {previewWorkout.notes}
                  </div>
                )}

                {previewItem.kind === 'lift' && (() => {
                  const topMuscles = getWorkoutTopMuscles(previewWorkout, exerciseMap, 4);
                  return (
                    <>
                      {topMuscles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {topMuscles.map((m) => (
                            <span
                              key={m.muscle}
                              className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums"
                            >
                              {m.label} · {m.sets} sets
                            </span>
                          ))}
                        </div>
                      )}
                      <MuscleImpactCard
                        impacts={calculateWorkoutMuscleImpact(
                          previewWorkout,
                          workouts,
                          customExercises,
                          stravaRuns
                        )}
                      />
                    </>
                  );
                })()}

                <div className="space-y-2 max-h-[58vh] overflow-y-auto pr-1">
                  {previewWorkout.exercises.map((exRow) => {
                    const def = exerciseMap[exRow.exerciseId];
                    const workingSets = exRow.sets.filter((s) => !s.isWarmup && s.completed);
                    const isMobilityEx = def ? isTimedExercise(def) : false;
                    return (
                      <div
                        key={exRow.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs">{def?.name ?? exRow.exerciseId}</span>
                          {(() => {
                            const ratingMeta = getEffortRatingMeta(
                              exRow.effortRating,
                              isMobilityContext(def, previewWorkout.dayKey)
                            );
                            if (!ratingMeta) return null;
                            return (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${ratingMeta.badgeClass}`}
                              >
                                {ratingMeta.label}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                          {workingSets.map((s, sIdx) => (
                            <span
                              key={s.id}
                              className={`px-2 py-0.5 rounded-md border ${
                                s.isPr
                                  ? 'bg-[var(--amber-soft)] border-[var(--amber)]/40 text-[var(--amber)] font-bold'
                                  : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                              }`}
                            >
                              #{sIdx + 1}:{' '}
                              {isMobilityEx
                                ? `${s.reps}s hold`
                                : `${s.weight}${units} × ${s.reps}`}
                              {s.isPr ? ' PR' : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
      </div>

      {/* Editable Workout Detail Modal */}
      {activeDetail && editing && (
        <div
          data-no-ptr="true"
          role="dialog"
          aria-modal="true"
          aria-label={editing.title}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
          onClick={handleRequestCloseDetail}
        >
          <div
            className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {formatDateShort(editing.completedAt ?? editing.startedAt)}
                </div>
                <h3 className="text-base font-bold">{editing.title}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setConfirmDelete((prev) => !prev)}
                  className="h-9 w-9 rounded-xl bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-red-400 flex items-center justify-center"
                  aria-label="Delete workout"
                  title="Delete workout"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  onClick={handleSaveEdit}
                  className="h-9 px-3 rounded-xl bg-[var(--emerald)] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save Changes
                </button>
                <button
                  onClick={() => {
                    setSelectedId(null);
                    setEditing(null);
                  }}
                  className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {confirmDelete && (
              <div className="px-4 pt-3">
                <div className="rounded-xl bg-red-500/15 border border-red-500/40 p-3 flex items-center justify-between text-xs">
                  <span className="text-red-300 font-medium">Permanently delete this workout?</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)]"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        onDeleteWorkout(editing.id);
                        setSelectedId(null);
                        setEditing(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-500 text-white font-semibold"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-4 safe-bottom">
              {/* Strava Status / Post Action */}
              {(activeDetail.stravaActivityId ?? editing.stravaActivityId) ? (
                <a
                  href={`https://www.strava.com/activities/${activeDetail.stravaActivityId ?? editing.stravaActivityId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full h-10 rounded-xl bg-[#FC4C02]/15 border border-[#FC4C02]/30 text-[#FC4C02] text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  View Workout on Strava
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                stravaConnected && (
                  <div className="space-y-1">
                    <button
                      disabled={postingStrava}
                      onClick={async () => {
                        setPostingStrava(true);
                        setStravaError(null);
                        try {
                          await onPostToStrava(editing);
                        } catch (e) {
                          setStravaError(
                            e instanceof Error ? e.message : 'Failed to post to Strava'
                          );
                        } finally {
                          setPostingStrava(false);
                        }
                      }}
                      className="w-full h-10 rounded-xl bg-[#FC4C02] text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      {postingStrava ? 'Posting to Strava...' : 'Post Workout to Strava'}
                    </button>
                    {stravaError && <p className="text-xs text-[var(--amber)]">{stravaError}</p>}
                  </div>
                )
              )}

              {/* Repeat Workout & .fit Export Actions */}
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      if (hasActiveDraft) {
                        setConfirmRepeat((prev) => !prev);
                        return;
                      }
                      onRepeatWorkout(editing);
                      setSelectedId(null);
                      setEditing(null);
                    }}
                    className="h-10 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-[var(--accent)] text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Repeat Workout
                  </button>
                  <button
                    onClick={() => handleDownloadFit(editing)}
                    className="h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--emerald)]" />
                    Download Garmin .fit
                  </button>
                </div>

                {confirmRepeat && (
                  <div className="rounded-xl bg-[var(--amber-soft)] border border-[var(--amber)]/35 p-2.5 flex items-center justify-between text-xs gap-2">
                    <span className="text-[var(--amber)] font-medium">
                      Replace active workout in progress?
                    </span>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        onClick={() => setConfirmRepeat(false)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)]"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => {
                          onRepeatWorkout(editing);
                          setConfirmRepeat(false);
                          setSelectedId(null);
                          setEditing(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-semibold"
                      >
                        Replace & Start
                      </button>
                    </div>
                  </div>
                )}

                {fitDownloadStatus && (
                  <p className="text-xs text-[var(--emerald)] px-1">{fitDownloadStatus}</p>
                )}
              </div>

              <MuscleImpactCard
                impacts={calculateWorkoutMuscleImpact(
                  editing,
                  workouts,
                  customExercises,
                  stravaRuns
                )}
              />

              {editing.dayKey !== 'mobility' && editing.dayKey !== 'physical_therapy' && (
                <div className="rounded-xl bg-[var(--bg-surface)] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Workout Focus / Split Day
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      Tap to reclassify
                    </span>
                  </div>
                  <input
                    type="text"
                    value={editing.title}
                    onChange={(e) =>
                      setEditing({ ...editing, title: e.target.value })
                    }
                    placeholder="Workout title"
                    className="w-full h-9 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-semibold"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {(SPLITS[editing.splitId]?.days ?? SPLITS.ppl.days).map((d) => {
                      const active = editing.dayKey === d.key;
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => {
                            const splitDays = SPLITS[editing.splitId]?.days ?? SPLITS.ppl.days;
                            const isDefaultLabel =
                              splitDays.some(
                                (sd) => sd.label.toLowerCase() === editing.title.trim().toLowerCase()
                              ) ||
                              /^(garmin strength workout|strength workout|foundry lift|lift)$/i.test(
                                editing.title.trim()
                              );
                            setEditing({
                              ...editing,
                              dayKey: d.key,
                              ...(isDefaultLabel ? { title: d.label } : {}),
                            });
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                            active
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                              : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {d.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-[var(--bg-surface)] p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Overall Session RPE (1–10)
                  </span>
                  {(() => {
                    const rpeMeta = getSessionRpeMeta(editing.sessionRpe);
                    return rpeMeta ? (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${rpeMeta.badgeClass}`}
                      >
                        RPE {rpeMeta.value} · {rpeMeta.label}
                      </span>
                    ) : (
                      <span className="text-[10px] text-[var(--text-muted)]">Not set</span>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1">
                  {SESSION_RPE_VALUES.map((n) => {
                    const active = editing.sessionRpe === n;
                    const meta = getSessionRpeMeta(n)!;
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setEditing({
                            ...editing,
                            sessionRpe: editing.sessionRpe === n ? null : n,
                          })
                        }
                        className={`h-8 rounded-lg text-xs font-bold tabular-nums transition ${
                          active
                            ? meta.activeClass
                            : 'bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl bg-[var(--bg-surface)] p-3">
                <label className="text-[11px] font-medium text-[var(--text-secondary)] flex items-center gap-1 mb-1">
                  <Pencil className="h-3 w-3" />
                  Workout Notes
                </label>
                <textarea
                  rows={2}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  placeholder="Add workout notes..."
                  className="w-full rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] p-2 text-xs focus:outline-none focus:border-[var(--accent)] resize-none"
                />
              </div>

              {editing.exercises.map((exRow) => {
                const def = exerciseMap[exRow.exerciseId];
                const dbMode = getDumbbellMode(def);
                const weightHeader =
                  def?.loadType === 'bodyweight_plus'
                    ? `+${units}`
                    : dbMode === 'single'
                    ? `${units} (1 DB)`
                    : dbMode === 'each'
                    ? `${units} (ea)`
                    : units;
                const repHeader = def && isTimedExercise(def) ? 'Sec' : 'Reps';
                let setNum = 0;

                return (
                  <div
                    key={exRow.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">
                        {def?.name ?? exRow.exerciseId}
                      </span>
                      <button
                        onClick={() => {
                          const now = new Date().toISOString();
                          const last = exRow.sets[exRow.sets.length - 1];
                          setEditing({
                            ...editing,
                            exercises: editing.exercises.map((e) =>
                              e.id === exRow.id
                                ? {
                                    ...e,
                                    sets: [
                                      ...e.sets,
                                      {
                                        id: crypto.randomUUID(),
                                        setIndex: e.sets.length,
                                        isWarmup: false,
                                        weight: last?.weight ?? 0,
                                        reps: last?.reps ?? 8,
                                        completed: true,
                                        isPr: false,
                                        completedAt: now,
                                        updatedAt: now,
                                      },
                                    ],
                                  }
                                : e
                            ),
                          });
                        }}
                        className="text-xs font-medium text-[var(--accent)] flex items-center gap-1"
                      >
                        <Plus className="h-3 w-3" />
                        Set
                      </button>
                    </div>

                    <div className="grid grid-cols-[28px_1fr_1fr_32px] gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] px-0.5">
                      <span>Set</span>
                      <span className="text-center">{weightHeader}</span>
                      <span className="text-center">{repHeader}</span>
                      <span />
                    </div>

                    {exRow.sets.map((s) => (
                      <div key={s.id} className="grid grid-cols-[28px_1fr_1fr_32px] gap-2 items-center">
                        <span className="text-xs font-bold tabular-nums text-[var(--text-secondary)]">
                          {s.isWarmup ? 'W' : ++setNum}
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={s.weight}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setEditing({
                              ...editing,
                              exercises: editing.exercises.map((eRow) =>
                                eRow.id === exRow.id
                                  ? {
                                      ...eRow,
                                      sets: eRow.sets.map((st) =>
                                        st.id === s.id ? { ...st, weight: val } : st
                                      ),
                                    }
                                  : eRow
                              ),
                            });
                          }}
                          className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center text-xs font-semibold tabular-nums"
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          value={s.reps}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            setEditing({
                              ...editing,
                              exercises: editing.exercises.map((eRow) =>
                                eRow.id === exRow.id
                                  ? {
                                      ...eRow,
                                      sets: eRow.sets.map((st) =>
                                        st.id === s.id ? { ...st, reps: val } : st
                                      ),
                                    }
                                  : eRow
                              ),
                            });
                          }}
                          className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center text-xs font-semibold tabular-nums"
                        />
                        <button
                          onClick={() => {
                            if (exRow.sets.length <= 1) return;
                            setEditing({
                              ...editing,
                              exercises: editing.exercises.map((eRow) =>
                                eRow.id === exRow.id
                                  ? {
                                      ...eRow,
                                      sets: eRow.sets
                                        .filter((st) => st.id !== s.id)
                                        .map((st, idx) => ({ ...st, setIndex: idx })),
                                    }
                                  : eRow
                              ),
                            });
                          }}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                          aria-label="Delete set"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })}

              {!confirmDelete ? (
                <button
                  onClick={() => setConfirmDelete(true)}
                  className="w-full h-10 rounded-xl border border-red-500/30 text-red-400 text-xs font-semibold"
                >
                  Delete Workout
                </button>
              ) : (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 flex items-center justify-between text-xs">
                  <span className="text-red-300 font-medium">Permanently delete this workout?</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)]"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        onDeleteWorkout(editing.id);
                        setSelectedId(null);
                        setEditing(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-500 text-white font-semibold"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
