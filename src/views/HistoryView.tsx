import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { buildExerciseMap } from '../data/exercises';
import { formatGymProfileLabel } from '../data/splits';
import { getDumbbellMode } from '../engine/progression';
import {
  computeWorkoutVolume,
  downloadBinaryFile,
  formatDateShort,
  formatDuration,
  formatVolume,
} from '../lib/format';
import {
  extractHistoryMonths,
  filterHistoryWorkouts,
  formatMonthKeyLabel,
  getWorkoutMonthKey,
} from '../lib/historyFilter';
import type { ExerciseDef, Units, Workout } from '../types/workout';
import { GymProfileIcon } from '../components/GymProfileIcon';

interface Props {
  workouts: Workout[];
  units: Units;
  customExercises: ExerciseDef[];
  stravaConnected: boolean;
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

  const totalCompletedCount = useMemo(
    () => workouts.filter((w) => Boolean(w.completedAt)).length,
    [workouts]
  );

  const monthOptions = useMemo(() => extractHistoryMonths(workouts), [workouts]);

  const filteredWorkouts = useMemo(
    () =>
      filterHistoryWorkouts(workouts, exerciseMap, {
        query: searchQuery,
        monthKey: selectedMonth,
        fromDate,
        toDate,
      }),
    [workouts, exerciseMap, searchQuery, selectedMonth, fromDate, toDate]
  );

  const hasActiveFilter = Boolean(
    searchQuery.trim() || selectedMonth !== 'all' || fromDate || toDate
  );

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedMonth('all');
    setFromDate('');
    setToDate('');
  };

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; items: Workout[] }>();
    for (const w of filteredWorkouts) {
      const monthKey = getWorkoutMonthKey(w);
      const existing = map.get(monthKey);
      if (existing) {
        existing.items.push(w);
      } else {
        map.set(monthKey, { label: formatMonthKeyLabel(monthKey), items: [w] });
      }
    }
    return Array.from(map.entries());
  }, [filteredWorkouts]);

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
    for (const w of filteredWorkouts) {
      totalVolume += w.totalVolume || 0;
      for (const ex of w.exercises) {
        for (const s of ex.sets) {
          if (s.isPr && !s.isWarmup) totalPrs++;
        }
      }
    }
    return { totalVolume, totalPrs };
  }, [filteredWorkouts]);

  return (
    <div className="space-y-5 pb-28">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">Workout History</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {hasActiveFilter
              ? `${filteredWorkouts.length} of ${totalCompletedCount} sessions match · tap any to inspect`
              : `${totalCompletedCount} logged sessions · tap any to inspect or edit`}
          </p>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-5 lg:items-start space-y-5 lg:space-y-0">
      <div className="space-y-4">
      {totalCompletedCount > 0 && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workouts, lifts, muscles, notes..."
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

          <div className="flex items-center gap-2">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Filter by month"
              className="flex-1 h-8 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-semibold"
            >
              <option value="all">All Months ({totalCompletedCount})</option>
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

      {filteredWorkouts.length > 0 && (
        <div className="rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
          <span className="font-semibold text-[var(--text-primary)]">
            {filteredWorkouts.length} session{filteredWorkouts.length === 1 ? '' : 's'}
          </span>
          <span className="text-[var(--text-secondary)]">
            {formatVolume(filteredSummary.totalVolume, units)} ·{' '}
            <span className="text-[var(--amber)] font-semibold">
              {filteredSummary.totalPrs} PR{filteredSummary.totalPrs === 1 ? '' : 's'}
            </span>
          </span>
        </div>
      )}

      {grouped.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center space-y-2">
          <Calendar className="h-8 w-8 text-[var(--text-muted)] mx-auto" />
          <div className="font-semibold text-sm">
            {totalCompletedCount === 0 ? 'No workouts logged yet' : 'No matching workouts'}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {totalCompletedCount === 0
              ? 'Finish your first session on the Train tab and it will appear here and sync to the cloud.'
              : 'Try clearing your search or widening the month / date range filter.'}
          </p>
          {totalCompletedCount > 0 && hasActiveFilter && (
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
                group.items.map((w) => {
              const prCount = w.exercises.reduce(
                (acc, e) => acc + e.sets.filter((s) => s.isPr && !s.isWarmup).length,
                0
              );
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
                      setDesktopPreviewId(w.id);
                      if (typeof window === 'undefined' || window.innerWidth < 1024) {
                        openDetail(w);
                      }
                    }
                  }}
                  className={`w-full text-left rounded-2xl border bg-[var(--bg-card)] p-4 hover:border-[var(--accent)]/50 transition cursor-pointer ${
                    desktopPreviewId === w.id
                      ? 'lg:border-[var(--accent)] border-[var(--border-subtle)]'
                      : 'border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap">
                        <span>{formatDateShort(w.completedAt ?? w.startedAt)}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <GymProfileIcon profile={w.gymProfile} className="h-3 w-3 shrink-0" />
                          {formatGymProfileLabel(w.gymProfile)}
                        </span>
                      </div>
                      <div className="text-base font-bold mt-0.5">{w.title}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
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
                    <span className="inline-flex items-center gap-1">
                      <Flame className="h-3.5 w-3.5 text-[var(--emerald)]" />
                      {formatVolume(w.totalVolume, units)}
                    </span>
                    <span>
                      {w.exercises.length} lifts · {workingCount} sets
                    </span>
                  </div>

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

      {/* Desktop Right-Hand Session Inspector */}
      <div className="hidden lg:block lg:sticky lg:top-6">
        {(() => {
          const previewWorkout =
            filteredWorkouts.find((w) => w.id === desktopPreviewId) ??
            filteredWorkouts[0] ??
            null;
          if (!previewWorkout) {
            return (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center text-xs text-[var(--text-muted)]">
                Select any logged workout on the left to inspect sets, PRs, notes, and exports.
              </div>
            );
          }
          return (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {formatDateShort(previewWorkout.completedAt ?? previewWorkout.startedAt)} ·{' '}
                    {formatGymProfileLabel(previewWorkout.gymProfile)}
                  </div>
                  <h3 className="text-lg font-extrabold mt-0.5">{previewWorkout.title}</h3>
                  <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                    <span>{formatDuration(previewWorkout.durationSec)}</span>
                    <span>&middot;</span>
                    <span>{formatVolume(previewWorkout.totalVolume, units)}</span>
                    <span>&middot;</span>
                    <span>{previewWorkout.exercises.length} exercises</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadFit(previewWorkout)}
                    className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--emerald)]" />
                    .FIT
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

              <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                {previewWorkout.exercises.map((exRow) => {
                  const def = exerciseMap[exRow.exerciseId];
                  const workingSets = exRow.sets.filter((s) => !s.isWarmup && s.completed);
                  return (
                    <div
                      key={exRow.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs">{def?.name ?? exRow.exerciseId}</span>
                        {exRow.effortRating && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--bg-card)] text-[10px] font-semibold text-[var(--text-secondary)] uppercase">
                            {exRow.effortRating.replace('_', ' ')}
                          </span>
                        )}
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
                            #{sIdx + 1}: {s.weight}
                            {units} &times; {s.reps}
                            {s.isPr ? ' PR' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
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
                    Download .fit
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
                const repHeader = def?.movementPattern === 'mobility' ? 'Sec' : 'Reps';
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
