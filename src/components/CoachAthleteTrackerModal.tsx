import { useMemo, useState } from 'react';
import { Award, Dumbbell, Plus, TrendingUp, X } from 'lucide-react';
import { buildExerciseMap } from '../data/exercises';
import { summarizeAthleteExerciseProgress } from '../engine/coachPrescription';
import { formatWeightDisplay } from '../engine/progression';
import {
  getEffortRatingMeta,
  getSessionRpeMeta,
  isMobilityContext,
} from '../lib/effortRating';
import { formatDateShort, formatDuration, formatVolume } from '../lib/format';
import { isTimedExercise } from '../lib/liftDetail';
import { useBackHandler } from '../lib/useBackHandler';
import type { AthleteRosterSummary } from '../types/coach';
import type { ExerciseDef } from '../types/workout';

interface Props {
  athleteName: string;
  athleteEmail: string;
  summary: AthleteRosterSummary | undefined;
  customExercises: ExerciseDef[];
  onPrescribe: () => void;
  onClose: () => void;
}

export function CoachAthleteTrackerModal({
  athleteName,
  athleteEmail,
  summary,
  customExercises,
  onPrescribe,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [viewMode, setViewMode] = useState<'sessions' | 'exercise'>('sessions');
  const exerciseMap = useMemo(() => buildExerciseMap(customExercises), [customExercises]);
  const units = summary?.units ?? 'lbs';
  const completedLifts = summary?.completedLifts ?? [];

  const loggedExerciseOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lift of completedLifts) {
      for (const ex of lift.exercises ?? []) {
        counts.set(ex.exerciseId, (counts.get(ex.exerciseId) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => ({
        id,
        count,
        name: exerciseMap[id]?.name ?? id,
      }));
  }, [completedLifts, exerciseMap]);

  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(
    () => loggedExerciseOptions[0]?.id ?? ''
  );

  const activeExerciseId =
    selectedExerciseId && loggedExerciseOptions.some((o) => o.id === selectedExerciseId)
      ? selectedExerciseId
      : loggedExerciseOptions[0]?.id ?? '';

  const exerciseProgress = useMemo(
    () =>
      activeExerciseId
        ? summarizeAthleteExerciseProgress(completedLifts, activeExerciseId)
        : null,
    [completedLifts, activeExerciseId]
  );

  const stats = useMemo(() => {
    let rpeSum = 0;
    let rpeCount = 0;
    let totalPrs = 0;
    for (const l of completedLifts) {
      if (l.sessionRpe != null) {
        rpeSum += l.sessionRpe;
        rpeCount++;
      }
      for (const ex of l.exercises ?? []) {
        for (const s of ex.sets) {
          if (!s.isWarmup && s.completed && s.isPr) totalPrs++;
        }
      }
    }
    const upcomingCount = (summary?.plannedWorkouts ?? []).filter(
      (pw) => pw.status === 'planned'
    ).length;

    return {
      sessionCount: completedLifts.length,
      avgRpe: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null,
      upcomingCount,
      totalPrs,
    };
  }, [completedLifts, summary?.plannedWorkouts]);

  const activeExDef = activeExerciseId ? exerciseMap[activeExerciseId] : undefined;
  const activeExTimed = activeExDef ? isTimedExercise(activeExDef) : false;

  return (
    <div
      data-no-ptr="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold truncate">
              {athleteName || athleteEmail || 'Athlete'}
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">
              {summary
                ? `${summary.activeGymProfile} gym · ${summary.activeSplit} split · ${units}`
                : athleteEmail}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrescribe}
              className="h-8 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Assign Exercises
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
              aria-label="Close athlete tracker"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="px-4 pt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0 text-xs">
          <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Logged Sessions</div>
            <div className="text-lg font-bold tabular-nums">{stats.sessionCount}</div>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Avg Session RPE</div>
            <div className="text-lg font-bold tabular-nums">
              {stats.avgRpe != null ? `${stats.avgRpe}/10` : '—'}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Assigned Upcoming</div>
            <div className="text-lg font-bold tabular-nums">{stats.upcomingCount}</div>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Set PRs</div>
            <div className="text-lg font-bold tabular-nums text-[var(--amber)]">
              {stats.totalPrs}
            </div>
          </div>
        </div>

        {/* Sub-view switcher */}
        <div className="px-4 pt-3 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-surface)] text-xs">
            <button
              type="button"
              onClick={() => setViewMode('sessions')}
              className={`h-8 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
                viewMode === 'sessions'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Dumbbell className="h-3.5 w-3.5" />
              Completed Sessions ({completedLifts.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('exercise')}
              className={`h-8 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
                viewMode === 'exercise'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Exercise Progress ({loggedExerciseOptions.length})
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs safe-bottom">
          {viewMode === 'sessions' ? (
            completedLifts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-[var(--text-muted)]">
                No completed strength or mobility sessions recorded in this window yet.
              </div>
            ) : (
              completedLifts.map((lift) => {
                const rpeMeta = getSessionRpeMeta(lift.sessionRpe);
                const exercises = lift.exercises ?? [];
                return (
                  <div
                    key={lift.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/45 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {formatDateShort(lift.completedAt)} · {formatDuration(lift.durationSec)}
                          {lift.totalVolume > 0
                            ? ` · ${formatVolume(lift.totalVolume, units)}`
                            : ''}
                        </div>
                        <h4 className="font-bold text-sm mt-0.5">{lift.title}</h4>
                      </div>
                      {rpeMeta && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${rpeMeta.badgeClass}`}
                        >
                          RPE {rpeMeta.value}/10
                        </span>
                      )}
                    </div>

                    {lift.notes && (
                      <div className="rounded-xl bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
                        {lift.notes}
                      </div>
                    )}

                    {exercises.length > 0 ? (
                      <div className="space-y-2">
                        {exercises.map((ex) => {
                          const def = exerciseMap[ex.exerciseId];
                          const isTimed = def ? isTimedExercise(def) : false;
                          const ratingMeta = getEffortRatingMeta(
                            ex.effortRating,
                            isMobilityContext(def, lift.dayKey)
                          );
                          const workingSets = ex.sets.filter((s) => !s.isWarmup && s.completed);
                          if (workingSets.length === 0) return null;
                          return (
                            <div
                              key={ex.id}
                              className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-2.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">
                                  {def?.name ?? ex.exerciseId}
                                </span>
                                {ratingMeta && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${ratingMeta.badgeClass}`}
                                  >
                                    {ratingMeta.label}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5 tabular-nums">
                                {workingSets.map((s, idx) => {
                                  const wText = formatWeightDisplay(
                                    s.weight,
                                    def?.loadType,
                                    units,
                                    def?.dumbbellMode
                                  );
                                  const label = isTimed
                                    ? s.weight > 0
                                      ? `${wText} × ${s.reps}s`
                                      : `${s.reps}s hold`
                                    : `${wText} × ${s.reps}`;
                                  return (
                                    <span
                                      key={idx}
                                      className={`px-2 py-0.5 rounded-md border text-[11px] inline-flex items-center gap-1 ${
                                        s.isPr
                                          ? 'bg-[var(--amber-soft)] border-[var(--amber)]/40 text-[var(--amber)] font-bold'
                                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                                      }`}
                                    >
                                      #{idx + 1}: {label}
                                      {s.isPr && <Award className="h-2.5 w-2.5" />}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Summary session record (set breakdown synced once athlete finishes new workouts).
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : loggedExerciseOptions.length === 0 || !exerciseProgress ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-[var(--text-muted)]">
              No set-level exercise logs recorded yet.
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="font-medium text-[var(--text-secondary)] block">
                  Select Exercise
                </span>
                <select
                  value={activeExerciseId}
                  onChange={(e) => setSelectedExerciseId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-bold"
                >
                  {loggedExerciseOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name} ({opt.count} sessions)
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Best Set</div>
                  <div className="text-sm font-bold tabular-nums mt-0.5">
                    {activeExTimed
                      ? `${exerciseProgress.bestRepsAtBestWeight}s`
                      : `${exerciseProgress.bestWeight}${units} × ${exerciseProgress.bestRepsAtBestWeight}`}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Latest Top Set</div>
                  <div className="text-sm font-bold tabular-nums mt-0.5">
                    {exerciseProgress.latestTopSet
                      ? activeExTimed
                        ? `${exerciseProgress.latestTopSet.reps}s`
                        : `${exerciseProgress.latestTopSet.weight}${units} × ${exerciseProgress.latestTopSet.reps}`
                      : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Avg RPE</div>
                  <div className="text-sm font-bold tabular-nums mt-0.5">
                    {exerciseProgress.avgSessionRpe != null
                      ? `${exerciseProgress.avgSessionRpe}/10`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {exerciseProgress.sessions.map((s) => (
                  <div
                    key={s.workoutId}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/45 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">
                        {formatDateShort(s.completedAt)} · {s.workoutTitle}
                      </span>
                      {s.sessionRpe != null && (
                        <span className="text-[10px] font-bold text-[var(--text-secondary)]">
                          RPE {s.sessionRpe}/10
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 tabular-nums">
                      {s.workingSets.map((ws, idx) => (
                        <span
                          key={idx}
                          className={`px-2 py-0.5 rounded-md border text-[11px] ${
                            ws.isPr
                              ? 'bg-[var(--amber-soft)] border-[var(--amber)]/40 text-[var(--amber)] font-bold'
                              : 'bg-[var(--bg-card)] border-[var(--border-subtle)]'
                          }`}
                        >
                          {activeExTimed
                            ? `${ws.reps}s hold`
                            : `${ws.weight}${units} × ${ws.reps}`}
                          {ws.isPr ? ' PR' : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
