import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  ChevronDown,
  Download,
  Dumbbell,
  Flame,
  HelpCircle,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { buildExerciseMap, getAllExercises } from '../data/exercises';
import { MUSCLE_LABELS } from '../data/splits';
import {
  calculateMuscleFreshness,
  computeConsistencyStats,
} from '../engine/freshness';
import { formatWeightDisplay, getExerciseHistory } from '../engine/progression';
import {
  buildHybridBlockSummaryCsv,
  compute12WeekRunningTrend,
  compute12WeekStrengthTrend,
  computeRunningZoneDistribution,
} from '../engine/progressAnalytics';
import { formatDistanceMeters, getEffectiveRunUnit } from '../engine/runningZones';
import { computeRunningLegFatigue } from '../engine/strava';
import { hasEnduranceFeatures } from '../lib/enduranceSports';
import {
  downloadFile,
  formatDateShort,
  formatRelativeTime,
  formatVolume,
  toLocalDateString,
} from '../lib/format';
import {
  computeProgressMetrics,
  groupLoggedExercisesByMuscle,
  PROGRESS_STAT_META,
  PROGRESS_STAT_ORDER,
  resolveProgressStatCards,
} from '../lib/progressStats';
import { computeCumulativeVolume, getVolumeEquivalency } from '../lib/volumeEquivalency';
import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  MuscleGroup,
  ProgressStatId,
  StravaRunSummary,
  Units,
  UserSettings,
  Workout,
} from '../types/workout';
import { ConsistencyHeatmap } from '../components/ConsistencyHeatmap';
import { MuscleMapSvg } from '../components/MuscleMapSvg';
import { ShareMilestoneModal } from '../components/ShareMilestoneModal';

interface Props {
  workouts: Workout[];
  units: Units;
  customExercises: ExerciseDef[];
  stravaRuns: StravaRunSummary[];
  plannedWorkouts?: PlannedWorkout[];
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
}

const MUSCLES = Object.keys(MUSCLE_LABELS) as MuscleGroup[];

function ProgressionChart({
  points,
  units,
}: {
  points: Array<{ label: string; value: number }>;
  units: Units;
}) {
  const [selectedIdx, setSelectedIdx] = useState(() => Math.max(0, points.length - 1));
  useEffect(() => {
    setSelectedIdx(Math.max(0, points.length - 1));
  }, [points.length]);

  if (points.length === 0) return null;

  const width = 340;
  const height = 140;
  const padX = 16;
  const padY = 18;

  const values = points.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((p, i) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (i / (points.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((p.value - minVal) / span) * (height - padY * 2);
    return { x, y, ...p };
  });

  const safeIdx = Math.min(selectedIdx, coords.length - 1);
  const activePoint = coords[safeIdx];
  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x},${height - padY} L ${coords
          .map((c) => `${c.x},${c.y}`)
          .join(' L ')} L ${coords[coords.length - 1].x},${height - padY} Z`
      : '';

  return (
    <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)] mb-1 tabular-nums">
        <span>Low: {minVal} {units}</span>
        <span className="font-semibold text-[var(--text-primary)]">
          {activePoint.label}:{' '}
          <span className="text-[var(--accent)]">
            {activePoint.value} {units}
          </span>
        </span>
        <span>Peak: {maxVal} {units}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
        <defs>
          <linearGradient id="foundryChartGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {areaPath && <path d={areaPath} fill="url(#foundryChartGrad)" />}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {coords.map((c, idx) => {
          const isActive = idx === safeIdx;
          return (
            <g
              key={idx}
              role="button"
              tabIndex={0}
              aria-label={`${c.label}: ${c.value} ${units}`}
              onClick={() => setSelectedIdx(idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedIdx(idx);
                }
              }}
              className="cursor-pointer focus:outline-none"
            >
              <circle cx={c.x} cy={c.y} r="10" fill="transparent" />
              {isActive && (
                <circle
                  cx={c.x}
                  cy={c.y}
                  r="7"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="1.5"
                  strokeOpacity="0.45"
                />
              )}
              <circle
                cx={c.x}
                cy={c.y}
                r={isActive ? '5' : '4'}
                fill="var(--accent)"
              />
              <circle cx={c.x} cy={c.y} r="2" fill="var(--bg-card)" />
            </g>
          );
        })}
      </svg>
      <div className="flex justify-between text-[10px] text-[var(--text-muted)] mt-1 tabular-nums">
        <span>{points[0].label}</span>
        <span>{points[points.length - 1].label}</span>
      </div>
    </div>
  );
}

export function ProgressView({
  workouts,
  units,
  customExercises,
  stravaRuns,
  plannedWorkouts = [],
  settings,
  onUpdateSettings,
}: Props) {
  const [query, setQuery] = useState('');
  const [selectedExId, setSelectedExId] = useState<string | null>(null);
  const [metric, setMetric] = useState<'e1rm' | 'topWeight'>('e1rm');
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroup | null>(null);
  const [showEffortInfo, setShowEffortInfo] = useState(false);
  const [showStatPicker, setShowStatPicker] = useState(false);
  const [equivOffset, setEquivOffset] = useState(0);
  const [showShareMilestone, setShowShareMilestone] = useState(false);

  const exerciseMap = useMemo(
    () => buildExerciseMap(customExercises),
    [customExercises]
  );

  const completed = useMemo(
    () => workouts.filter((w) => Boolean(w.completedAt)),
    [workouts]
  );

  const cumulativeVolume = useMemo(
    () => computeCumulativeVolume(completed),
    [completed]
  );
  const volumeEquiv = useMemo(
    () => getVolumeEquivalency(cumulativeVolume, units, equivOffset),
    [cumulativeVolume, units, equivOffset]
  );

  const enduranceEnabled = hasEnduranceFeatures(settings);
  const effectivePlannedWorkouts = useMemo(
    () =>
      enduranceEnabled
        ? plannedWorkouts
        : plannedWorkouts.filter(
            (p) => p.sport === 'mobility' || p.sport === 'physical_therapy'
          ),
    [plannedWorkouts, enduranceEnabled]
  );

  const consistency = useMemo(
    () => computeConsistencyStats(completed, Date.now(), 16, stravaRuns, effectivePlannedWorkouts),
    [completed, stravaRuns, effectivePlannedWorkouts]
  );
  const runUnit = getEffectiveRunUnit(settings);
  const selectedStatIds = useMemo(
    () => resolveProgressStatCards(settings.progressStatCards),
    [settings.progressStatCards]
  );

  const metrics = useMemo(
    () =>
      computeProgressMetrics({
        workouts: completed,
        stravaRuns,
        currentWeeklyStreak: consistency.currentWeeklyStreak,
        units,
        runUnit,
        weeklySessionGoal: settings.weeklySessionGoal ?? 3,
      }),
    [
      completed,
      stravaRuns,
      consistency.currentWeeklyStreak,
      units,
      runUnit,
      settings.weeklySessionGoal,
    ]
  );

  const handleToggleStatCard = (statId: ProgressStatId) => {
    const current = selectedStatIds;
    if (current.includes(statId)) {
      if (current.length <= 1) return;
      const replacement = PROGRESS_STAT_ORDER.find((id) => !current.includes(id));
      const next = replacement
        ? current.map((id) => (id === statId ? replacement : id))
        : current;
      onUpdateSettings({ progressStatCards: next });
      return;
    }
    const next = [...current.slice(1), statId];
    onUpdateSettings({ progressStatCards: next });
  };

  const runningLoad = useMemo(() => computeRunningLegFatigue(stravaRuns), [stravaRuns]);

  const freshness = useMemo(
    () => calculateMuscleFreshness(completed, Date.now(), customExercises, stravaRuns),
    [completed, customExercises, stravaRuns]
  );

  const loggedExercises = useMemo(() => {
    const q = query.trim().toLowerCase();
    return getAllExercises(customExercises)
      .map((ex) => {
        const history = getExerciseHistory(ex.id, completed);
        const bestE1RM = history.length
          ? Math.max(...history.map((h) => h.bestEstimated1RM))
          : 0;
        const bestWeight = history.length
          ? Math.max(...history.map((h) => h.topWeight))
          : 0;
        return { ex, history, bestE1RM, bestWeight };
      })
      .filter((item) => item.history.length > 0)
      .filter(
        (item) =>
          !q ||
          item.ex.name.toLowerCase().includes(q) ||
          item.ex.primaryMuscles.some((m) => MUSCLE_LABELS[m].toLowerCase().includes(q))
      )
      .sort((a, b) => b.history.length - a.history.length);
  }, [completed, customExercises, query]);

  const [expandedMuscleGroups, setExpandedMuscleGroups] = useState<Record<string, boolean>>({});

  const groupedLoggedExercises = useMemo(
    () => groupLoggedExercisesByMuscle(loggedExercises),
    [loggedExercises]
  );

  const activeDetail =
    loggedExercises.find((l) => l.ex.id === selectedExId) ??
    groupedLoggedExercises[0]?.items[0] ??
    null;

  const activeGroupKey =
    groupedLoggedExercises.find((g) =>
      g.items.some((i) => i.ex.id === activeDetail?.ex.id)
    )?.key ?? null;

  const chartPoints = useMemo(() => {
    if (!activeDetail) return [];
    return [...activeDetail.history].reverse().map((h) => ({
      label: formatDateShort(h.completedAt).replace(/^[^,]+,\s*/, ''),
      value: metric === 'e1rm' ? h.bestEstimated1RM : h.topWeight,
    }));
  }, [activeDetail, metric]);

  const runningTrend = useMemo(
    () =>
      compute12WeekRunningTrend({
        plannedWorkouts,
        stravaRuns,
        paceProfile: settings.runningPaceProfile ?? null,
      }),
    [plannedWorkouts, stravaRuns, settings.runningPaceProfile]
  );

  const strengthTrend = useMemo(
    () => compute12WeekStrengthTrend({ workouts }),
    [workouts]
  );

  const zoneDistribution = useMemo(
    () =>
      computeRunningZoneDistribution({
        plannedWorkouts,
        paceProfile: settings.runningPaceProfile ?? null,
        days: 28,
      }),
    [plannedWorkouts, settings.runningPaceProfile]
  );

  const maxRunTrendMeters = useMemo(
    () =>
      Math.max(
        1,
        ...runningTrend.map((pt) =>
          Math.max(pt.plannedMeters, pt.actualMeters, pt.rolling4WkMeters)
        )
      ),
    [runningTrend]
  );

  const maxStrengthTonnage = useMemo(
    () => Math.max(1, ...strengthTrend.map((pt) => pt.tonnage)),
    [strengthTrend]
  );

  const handleExport12WeekReport = () => {
    const csv = buildHybridBlockSummaryCsv({
      runningTrend,
      strengthTrend,
      unit: runUnit,
      weightUnits: units,
    });
    downloadFile(
      `foundry-12wk-report-${toLocalDateString()}.csv`,
      csv,
      'text/csv'
    );
  };

  return (
    <div className="space-y-5 pb-28">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">Progress & Readiness</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            16-week consistency, muscle recovery heat map & lift progression
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExport12WeekReport}
            className="h-8 px-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1"
            title="Download 12-week strength & running CSV report"
          >
            <Download className="h-3.5 w-3.5 text-[var(--emerald)]" />
            <span className="hidden sm:inline">12-Wk CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowStatPicker((prev) => !prev)}
            className={`h-8 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 ${
              showStatPicker
                ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Cards
          </button>
        </div>
      </div>

      {showStatPicker && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-secondary)]">
              Top 3 Dashboard Cards (tap to swap)
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">3 active</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PROGRESS_STAT_ORDER.map((id) => {
              const active = selectedStatIds.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleToggleStatCard(id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold border transition ${
                    active
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {PROGRESS_STAT_META[id].shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Top Summary Cards */}
      <div className="grid grid-cols-3 gap-2.5">
        {selectedStatIds.map((statId) => {
          if (statId === 'sessions_7d') {
            return (
              <div
                key={statId}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3"
              >
                <div className="text-[11px] text-[var(--text-secondary)]">7d Sessions</div>
                <div className="text-xl font-bold tabular-nums mt-0.5">
                  {metrics.sessions7d}
                </div>
                <div className="text-[10px] text-[var(--emerald)]">
                  Target: {metrics.weeklySessionGoal}/wk
                </div>
              </div>
            );
          }
          if (statId === 'volume_7d') {
            return (
              <div
                key={statId}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3"
              >
                <div className="text-[11px] text-[var(--text-secondary)]">7d Volume</div>
                <div className="text-xl font-bold tabular-nums mt-0.5">
                  {formatVolume(metrics.volume7d, units)}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">Working sets</div>
              </div>
            );
          }
          if (statId === 'effort_80_20') {
            return (
              <button
                key={statId}
                type="button"
                onClick={() => setShowEffortInfo((prev) => !prev)}
                aria-expanded={showEffortInfo}
                className={`text-left rounded-2xl border bg-[var(--bg-card)] p-3 transition ${
                  showEffortInfo
                    ? 'border-[var(--accent)]'
                    : 'border-[var(--border-subtle)]'
                }`}
              >
                <div className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between gap-1">
                  <span>80/20 Effort</span>
                  <HelpCircle className="h-3 w-3 text-[var(--text-muted)] shrink-0" />
                </div>
                <div className="text-xl font-bold tabular-nums mt-0.5">
                  {metrics.effort30d.pct !== null ? `${metrics.effort30d.pct}%` : '—'}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">30d · Target 80%</div>
              </button>
            );
          }
          if (statId === 'weekly_streak') {
            return (
              <div
                key={statId}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3"
              >
                <div className="text-[11px] text-[var(--text-secondary)]">Streak</div>
                <div className="text-xl font-bold tabular-nums mt-0.5">
                  {metrics.currentWeeklyStreak}w
                </div>
                <div className="text-[10px] text-[var(--emerald)]">
                  Best: {consistency.longestWeeklyStreak}w
                </div>
              </div>
            );
          }
          if (statId === 'working_sets_7d') {
            return (
              <div
                key={statId}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3"
              >
                <div className="text-[11px] text-[var(--text-secondary)]">7d Sets</div>
                <div className="text-xl font-bold tabular-nums mt-0.5">
                  {metrics.workingSets7d}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">Completed</div>
              </div>
            );
          }
          if (statId === 'run_distance_7d') {
            return (
              <div
                key={statId}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3"
              >
                <div className="text-[11px] text-[var(--text-secondary)]">7d Run</div>
                <div className="text-xl font-bold tabular-nums mt-0.5 truncate">
                  {formatDistanceMeters(metrics.runDistance7dMeters, runUnit)}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">Strava 7d</div>
              </div>
            );
          }
          return (
            <div
              key={statId}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3"
            >
              <div className="text-[11px] text-[var(--text-secondary)]">30d PRs</div>
              <div className="text-xl font-bold tabular-nums mt-0.5">{metrics.prs30d}</div>
              <div className="text-[10px] text-[var(--amber)]">New records</div>
            </div>
          );
        })}
      </div>

      {showEffortInfo && (
        <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-card)] p-3.5 space-y-1.5 text-xs">
          <div className="font-bold text-[var(--text-primary)]">
            What 80/20 Effort Measures (Last 30 Days)
          </div>
          <p className="text-[var(--text-secondary)]">
            Tracks the Effort tags you tap during workouts: keeping ~75–85% controlled (Easy or
            1–2 RIR) and ~20% all-out (Hard) builds strength while protecting your legs and recovery.
          </p>
          <div className="text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
            {metrics.effort30d.totalRated > 0
              ? `${metrics.effort30d.controlled} controlled · ${metrics.effort30d.hard} hard (${metrics.effort30d.totalRated} rated exercises)`
              : 'Tap Easy, 1–2 RIR, or Hard on exercises during a workout to populate this metric.'}
          </div>
        </div>
      )}

      {/* Lifetime Cumulative Tonnage Fun Equivalency */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-gradient-to-br from-[var(--bg-card)] via-[var(--bg-card)] to-[var(--accent-soft)]/35 p-4 lg:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div
              aria-hidden="true"
              className="h-12 w-12 lg:h-14 lg:w-14 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/25 flex items-center justify-center text-2xl lg:text-3xl shrink-0"
            >
              {volumeEquiv.emoji}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                Lifetime Weight Moved · {formatVolume(cumulativeVolume, units)}
              </div>
              <div className="text-base lg:text-lg font-extrabold leading-snug text-[var(--text-primary)]">
                {volumeEquiv.headline}
              </div>
              {cumulativeVolume > 0 && (
                <div className="flex items-center gap-2.5 text-[11px] text-[var(--text-muted)] pt-0.5">
                  <div className="w-36 sm:w-48 h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] rounded-full transition-all"
                      style={{ width: `${volumeEquiv.progressToNextPct}%` }}
                    />
                  </div>
                  <span className="tabular-nums">
                    {volumeEquiv.totalLbs.toLocaleString()} lbs total across {completed.length}{' '}
                    session{completed.length === 1 ? '' : 's'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {cumulativeVolume > 0 && (
            <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
              <button
                type="button"
                onClick={() => setEquivOffset((prev) => prev + 1)}
                className="h-9 px-3 rounded-xl bg-[var(--bg-card)] hover:border-[var(--accent)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition"
                title="Cycle through fun weight comparisons"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[var(--accent)]" />
                Another comparison
              </button>
              <button
                type="button"
                onClick={() => setShowShareMilestone(true)}
                className="h-9 px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition"
                title="Generate a 1080x1350 shareable PNG card"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share Card
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Consistency Heatmap + Muscle Heat Map Side-by-Side on Desktop */}
      <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
      <ConsistencyHeatmap
        stats={consistency}
        defaultWeeks={settings.defaultConsistencyWeeks ?? 8}
        showRuns={enduranceEnabled || consistency.totalRuns > 0}
        runUnit={runUnit}
      />

      {/* Visual Muscle Map + Weekly Sets Breakdown */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Flame className="h-4 w-4 text-[var(--accent)]" />
            Muscle Heat Map & 7d Sets
          </h3>
          <span className="text-[11px] text-[var(--text-muted)]">
            {runningLoad.weeklyMiles + (runningLoad.weeklyBikeMiles ?? 0) > 0
              ? `${formatDistanceMeters(
                  Math.round(
                    (runningLoad.weeklyMiles + (runningLoad.weeklyBikeMiles ?? 0)) * 1609.344
                  ),
                  runUnit
                )} · Powered by Strava`
              : 'Tap muscle to inspect'}
          </span>
        </div>

        <MuscleMapSvg
          freshness={freshness}
          selectedMuscles={selectedMuscle ? [selectedMuscle] : undefined}
          onSelectMuscle={(m) => setSelectedMuscle((prev) => (prev === m ? null : m))}
        />

        {selectedMuscle && (
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--accent)]/40 p-3 flex items-center justify-between text-xs">
            <div>
              <div className="font-bold">{MUSCLE_LABELS[selectedMuscle]}</div>
              <div className="text-[var(--text-secondary)]">
                Last trained: {formatRelativeTime(freshness[selectedMuscle].lastTrainedAt)}
              </div>
            </div>
            <div className="text-right tabular-nums">
              <div className="font-bold text-[var(--emerald)]">
                {freshness[selectedMuscle].freshnessPct}% Fresh
              </div>
              <div className="text-[var(--text-muted)]">
                {freshness[selectedMuscle].weeklyWorkingSets} sets / 7d
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          {MUSCLES.map((m) => {
            const f = freshness[m];
            const barColor =
              f.freshnessPct >= 80
                ? 'bg-[var(--emerald)]'
                : f.freshnessPct >= 50
                ? 'bg-[var(--amber)]'
                : 'bg-[var(--accent)]';

            return (
              <button
                key={m}
                onClick={() => setSelectedMuscle((prev) => (prev === m ? null : m))}
                className={`text-left rounded-xl p-2.5 transition border ${
                  selectedMuscle === m
                    ? 'bg-[var(--bg-surface)] border-[var(--accent)]'
                    : 'bg-[var(--bg-surface)] border-transparent'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold">{MUSCLE_LABELS[m]}</span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {f.freshnessPct}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-card)] overflow-hidden mb-1.5">
                  <div
                    className={`h-full ${barColor}`}
                    style={{ width: `${f.freshnessPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] tabular-nums">
                  <span>{f.weeklyWorkingSets} sets/7d</span>
                  <span>{formatRelativeTime(f.lastTrainedAt)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
      </div>

      {/* 12-Week Hybrid Running/Cycling & Strength Trends */}
      <div
        className={`space-y-5 lg:space-y-0 lg:grid ${
          enduranceEnabled ? 'lg:grid-cols-2' : 'lg:grid-cols-1'
        } lg:gap-5 lg:items-start`}
      >
        {enduranceEnabled && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-[var(--blue)]" />
                {settings.cyclingFeaturesEnabled && !settings.runnerFeaturesEnabled
                  ? `12-Week Cycling Volume (${runUnit})`
                  : settings.cyclingFeaturesEnabled
                  ? `12-Week Endurance Volume (${runUnit})`
                  : `12-Week Running Volume (${runUnit})`}
              </h3>
              <span className="text-[10px] text-[var(--text-muted)]">
                Planned · Actual · 4-Wk Avg
              </span>
            </div>

            <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3">
              <svg viewBox="0 0 360 130" className="w-full h-36 overflow-visible">
                {runningTrend.map((pt, idx) => {
                  const slotW = 340 / 12;
                  const xBase = 10 + idx * slotW;
                  const plannedH = Math.round((pt.plannedMeters / maxRunTrendMeters) * 92);
                  const actualH = Math.round((pt.actualMeters / maxRunTrendMeters) * 92);
                  return (
                    <g key={pt.weekStart}>
                      {plannedH > 0 && (
                        <rect
                          x={xBase + 2}
                          y={104 - plannedH}
                          width={10}
                          height={plannedH}
                          rx="2"
                          fill="var(--accent)"
                          opacity="0.4"
                        />
                      )}
                      {actualH > 0 && (
                        <rect
                          x={xBase + 13}
                          y={104 - actualH}
                          width={10}
                          height={actualH}
                          rx="2"
                          fill="var(--blue)"
                        />
                      )}
                      {idx % 2 === 0 && (
                        <text
                          x={xBase + 12}
                          y={120}
                          textAnchor="middle"
                          fontSize="8"
                          fill="var(--text-muted)"
                        >
                          {pt.label}
                        </text>
                      )}
                    </g>
                  );
                })}
                <polyline
                  fill="none"
                  stroke="var(--emerald)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  points={runningTrend
                    .map((pt, idx) => {
                      const slotW = 340 / 12;
                      const x = 10 + idx * slotW + 12;
                      const y = 104 - (pt.rolling4WkMeters / maxRunTrendMeters) * 92;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
              </svg>
            </div>

            {zoneDistribution.totalMeters > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    Pace Zone Intensity Split (±28d)
                  </span>
                  <span className="text-[var(--text-muted)] tabular-nums">
                    {formatDistanceMeters(zoneDistribution.totalMeters, runUnit)}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--bg-surface)] overflow-hidden flex">
                  {zoneDistribution.zones
                    .filter((z) => z.pct > 0)
                    .map((z) => {
                      const bg =
                        z.zone === 'easy'
                          ? 'bg-[var(--emerald)]'
                          : z.zone === 'marathon'
                          ? 'bg-[var(--blue)]'
                          : z.zone === 'threshold'
                          ? 'bg-[var(--amber)]'
                          : z.zone === 'interval'
                          ? 'bg-[var(--accent)]'
                          : 'bg-purple-500';
                      return (
                        <div
                          key={z.zone}
                          className={bg}
                          style={{ width: `${z.pct}%` }}
                          title={`${z.label}: ${z.pct}%`}
                        />
                      );
                    })}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[var(--text-secondary)]">
                  {zoneDistribution.zones
                    .filter((z) => z.pct > 0)
                    .map((z) => (
                      <span key={z.zone} className="tabular-nums">
                        <strong>{z.label}</strong> {z.pct}%
                      </span>
                    ))}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Dumbbell className="h-4 w-4 text-[var(--accent)]" />
              12-Week Strength Tonnage ({units})
            </h3>
            <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
              {strengthTrend.reduce((sum, pt) => sum + pt.workingSets, 0)} sets ·{' '}
              {strengthTrend.reduce((sum, pt) => sum + pt.sessions, 0)} sessions
            </span>
          </div>
          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3">
            <svg viewBox="0 0 360 130" className="w-full h-36 overflow-visible">
              {strengthTrend.map((pt, idx) => {
                const slotW = 340 / 12;
                const xBase = 10 + idx * slotW;
                const barH = Math.round((pt.tonnage / maxStrengthTonnage) * 92);
                return (
                  <g key={pt.weekStart}>
                    <rect
                      x={xBase + 5}
                      y={barH > 0 ? 104 - barH : 101}
                      width={18}
                      height={barH > 0 ? barH : 3}
                      rx="3"
                      fill="var(--accent)"
                      opacity={barH > 0 ? '0.85' : '0.2'}
                    />
                    {idx % 2 === 0 && (
                      <text
                        x={xBase + 14}
                        y={120}
                        textAnchor="middle"
                        fontSize="8"
                        fill="var(--text-muted)"
                      >
                        {pt.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      </div>

      {/* Lift Progression Charts */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <TrendingUp className="h-4 w-4 text-[var(--emerald)]" />
            Lift Progression & PRs
          </h3>
          {activeDetail && (
            <div className="flex rounded-lg bg-[var(--bg-surface)] p-0.5 text-[11px] font-semibold">
              <button
                onClick={() => setMetric('e1rm')}
                className={`px-2 py-1 rounded-md ${
                  metric === 'e1rm' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-secondary)]'
                }`}
              >
                Est 1RM
              </button>
              <button
                onClick={() => setMetric('topWeight')}
                className={`px-2 py-1 rounded-md ${
                  metric === 'topWeight'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Top Weight
              </button>
            </div>
          )}
        </div>

        {loggedExercises.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
            <BarChart3 className="h-7 w-7 text-[var(--text-muted)] mx-auto mb-2" />
            Complete a workout to unlock per-lift progression charts and PR tracking.
          </div>
        ) : (
          <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-4 lg:items-start">
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter logged lifts or muscle..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="max-h-80 lg:max-h-[420px] overflow-y-auto space-y-1.5 pr-0.5">
                {groupedLoggedExercises.map((group) => {
                  const isOpen =
                    Boolean(query.trim()) ||
                    (expandedMuscleGroups[group.key] ?? group.key === activeGroupKey);
                  return (
                    <div
                      key={group.key}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 overflow-hidden"
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setExpandedMuscleGroups((prev) => ({
                            ...prev,
                            [group.key]: !isOpen,
                          }))
                        }
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-surface)] transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-xs text-[var(--text-primary)] truncate">
                            {group.label}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-muted)] tabular-nums shrink-0">
                            {group.items.length}{' '}
                            {group.items.length === 1 ? 'lift' : 'lifts'}
                          </span>
                        </div>
                        <ChevronDown
                          className={`h-3.5 w-3.5 text-[var(--text-muted)] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {isOpen && (
                        <div className="p-1.5 pt-0 space-y-1">
                          {group.items.map((item) => {
                            const active = item.ex.id === activeDetail?.ex.id;
                            return (
                              <button
                                key={item.ex.id}
                                type="button"
                                onClick={() => {
                                  setSelectedExId(item.ex.id);
                                  setExpandedMuscleGroups((prev) => ({
                                    ...prev,
                                    [group.key]: true,
                                  }));
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-left flex items-center justify-between gap-2 transition ${
                                  active
                                    ? 'bg-[var(--accent)] text-white shadow-xs'
                                    : 'bg-[var(--bg-card)]/75 text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                <span className="truncate">{item.ex.name}</span>
                                <span
                                  className={`text-[10px] tabular-nums shrink-0 ${
                                    active ? 'text-white/90' : 'text-[var(--text-muted)]'
                                  }`}
                                >
                                  {item.history.length}×
                                  {item.bestWeight > 0
                                    ? ` · ${formatWeightDisplay(
                                        item.bestWeight,
                                        item.ex.loadType,
                                        units,
                                        item.ex.dumbbellMode
                                      )}`
                                    : ''}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {activeDetail && (
              <div className="space-y-3 pt-1 lg:pt-0">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm">
                      {exerciseMap[activeDetail.ex.id]?.name ?? activeDetail.ex.name}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {activeDetail.history.length} sessions logged
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--amber-soft)] text-[var(--amber)] text-xs font-bold tabular-nums shrink-0">
                    <Award className="h-3.5 w-3.5" />
                    PR:{' '}
                    {formatWeightDisplay(
                      activeDetail.bestWeight,
                      activeDetail.ex.loadType,
                      units,
                      activeDetail.ex.dumbbellMode
                    )}
                    {activeDetail.bestE1RM > 0 ? ` · E1RM ${activeDetail.bestE1RM}` : ''}
                  </div>
                </div>

                <ProgressionChart points={chartPoints} units={units} />

                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {activeDetail.history.map((h) => (
                    <div
                      key={h.workoutId}
                      className="flex items-center justify-between rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums"
                    >
                      <span className="text-[var(--text-secondary)]">
                        {formatDateShort(h.completedAt)}
                      </span>
                      <span className="font-semibold">
                        {h.workingSets
                          .map(
                            (s) =>
                              `${
                                activeDetail.ex.loadType === 'bodyweight_plus'
                                  ? s.weight > 0
                                    ? `BW+${s.weight}`
                                    : 'BW'
                                  : s.weight
                              }×${s.reps}`
                          )
                          .join(' · ')}
                      </span>
                      <span className="text-[var(--emerald)] font-medium">
                        {h.bestEstimated1RM > 0 ? `E1RM ${h.bestEstimated1RM}` : 'BW'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {showShareMilestone && (
        <ShareMilestoneModal
          data={{
            headline: volumeEquiv.headline,
            emoji: volumeEquiv.emoji,
            totalVolumeLabel: formatVolume(cumulativeVolume, units),
            totalLbs: volumeEquiv.totalLbs,
            sessionsCount: completed.length,
            weeklyStreak: consistency.currentWeeklyStreak,
            prs30d: metrics.prs30d,
            units,
          }}
          onCycleComparison={() => setEquivOffset((prev) => prev + 1)}
          onClose={() => setShowShareMilestone(false)}
        />
      )}
    </div>
  );
}
