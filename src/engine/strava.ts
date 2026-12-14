import {
  getEffortRatingMeta,
  isMobilityContext,
} from '../lib/effortRating';
import { formatDuration, formatVolume } from '../lib/format';
import { getVolumeEquivalency } from '../lib/volumeEquivalency';
import type {
  ExerciseDef,
  MuscleGroup,
  StravaRunSummary,
  Units,
  Workout,
} from '../types/workout';
import { formatWeightDisplay } from './progression';

export interface RunningLegFatigue {
  penalties: Record<'quads' | 'hamstrings' | 'glutes' | 'calves', number>;
  weeklyMiles: number;
  recentRunCount: number;
  latestHardOrLongRun: StravaRunSummary | null;
  suggestPreLongRun: boolean;
  summaryText: string | null;
}

const METERS_PER_MILE = 1609.344;

/**
 * Formats an ISO timestamp into local wall-clock ISO-8601 without Z suffix
 * as expected by Strava's start_date_local parameter.
 */
export function formatLocalIsoDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso.replace(/\.\d{3}Z$/, '').replace(/Z$/, '');
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export interface FormatWorkoutForStravaOptions {
  richSummary?: boolean;
  cumulativeLifetimeVolume?: number;
}

/**
 * Formats a completed Foundry workout into a clean Strava WeightTraining title & description.
 */
export function formatWorkoutForStrava(
  workout: Workout,
  exerciseMap: Record<string, ExerciseDef>,
  units: Units,
  options?: FormatWorkoutForStravaOptions
): { name: string; description: string; startDateLocal: string; elapsedTimeSec: number } {
  const richSummary = options?.richSummary !== false;
  const lines: string[] = [];
  const prCount = workout.exercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => !s.isWarmup && s.isPr).length,
    0
  );

  if (richSummary) {
    const summaryBits = [
      `Duration: ${formatDuration(workout.durationSec)}`,
      `Volume: ${formatVolume(workout.totalVolume, units)}`,
    ];
    if (workout.sessionRpe != null) summaryBits.push(`RPE: ${workout.sessionRpe}/10`);
    if (prCount > 0) summaryBits.push(`PRs: ${prCount}`);
    lines.push(summaryBits.join(' · '));
    lines.push('');
  }

  workout.exercises.forEach((ex, idx) => {
    const def = exerciseMap[ex.exerciseId];
    const name = def?.name ?? ex.exerciseId;
    const workingSets = ex.sets.filter((s) => !s.isWarmup && s.completed);
    if (workingSets.length === 0) return;

    const setStrings = workingSets.map((s) => {
      const wLabel = formatWeightDisplay(s.weight, def?.loadType, units, def?.dumbbellMode);
      return `${wLabel} × ${s.reps}${s.isPr ? ' 🏆' : ''}`;
    });

    const effortMeta = richSummary
      ? getEffortRatingMeta(ex.effortRating, isMobilityContext(def, workout.dayKey))
      : null;
    const effortLabel = effortMeta ? ` [${effortMeta.label}]` : '';

    lines.push(`${idx + 1}. ${name}${effortLabel}`);
    lines.push(`   ${setStrings.join(' · ')}`);
  });

  if (workout.notes.trim()) {
    lines.push('');
    lines.push(`Notes: ${workout.notes.trim()}`);
  }
  if (richSummary) {
    if (
      typeof options?.cumulativeLifetimeVolume === 'number' &&
      options.cumulativeLifetimeVolume > 0
    ) {
      const equiv = getVolumeEquivalency(options.cumulativeLifetimeVolume, units);
      if (equiv.headline) {
        lines.push('');
        lines.push(equiv.headline);
      }
    }
    lines.push('');
    lines.push('Logged with Foundry');
  }

  const startDateLocal = formatLocalIsoDateTime(workout.startedAt);

  return {
    name: richSummary ? `Foundry: ${workout.title}` : workout.title,
    description: lines.join('\n'),
    startDateLocal,
    elapsedTimeSec: Math.max(60, Math.round(workout.durationSec || 1800)),
  };
}

/**
 * Computes 72-hour decaying lower-body muscle fatigue and 7-day mileage from Strava runs.
 */
export function computeRunningLegFatigue(
  runs: StravaRunSummary[],
  nowMs: number = Date.now()
): RunningLegFatigue {
  const penalties = {
    quads: 0,
    hamstrings: 0,
    glutes: 0,
    calves: 0,
  };

  const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
  let weeklyMeters = 0;
  let recentRunCount = 0;
  let latestHardOrLongRun: StravaRunSummary | null = null;
  let suggestPreLongRun = false;

  const sorted = [...runs].sort(
    (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
  );

  for (const run of sorted) {
    const startMs = new Date(run.startDate).getTime();
    if (!Number.isFinite(startMs)) continue;

    const hoursAgo = Math.max(0, (nowMs - startMs) / (1000 * 60 * 60));
    if (startMs >= sevenDaysAgo) {
      weeklyMeters += run.distanceMeters;
      recentRunCount++;
    }

    const miles = run.distanceMeters / METERS_PER_MILE;
    const isLongOrHard =
      miles >= 10 || run.workoutType === 1 || run.workoutType === 3 || (run.sufferScore ?? 0) >= 85;

    if (isLongOrHard && hoursAgo <= 48) {
      if (!latestHardOrLongRun) latestHardOrLongRun = run;
      suggestPreLongRun = true;
    }

    // 72h recovery decay for running impact on lower-body muscles
    if (hoursAgo <= 72 && miles > 0) {
      const decay = Math.max(0, 1 - hoursAgo / 72);
      const intensityMult = isLongOrHard ? 1.35 : 1;
      const elevBonus = Math.min(10, (run.elevationGainMeters / 100) * 1.8);
      const baseLoad = (miles * 2.8 + elevBonus) * intensityMult * decay;

      penalties.calves += baseLoad * 1.15;
      penalties.quads += baseLoad * 0.9;
      penalties.hamstrings += baseLoad * 0.85;
      penalties.glutes += baseLoad * 0.65;
    }
  }

  const weeklyMiles = Math.round((weeklyMeters / METERS_PER_MILE) * 10) / 10;
  if (weeklyMiles >= 35) {
    suggestPreLongRun = true;
  }

  let summaryText: string | null = null;
  if (recentRunCount > 0) {
    summaryText = `${weeklyMiles} mi across ${recentRunCount} run${
      recentRunCount > 1 ? 's' : ''
    } (7d)`;
    if (latestHardOrLongRun) {
      const latestMi = Math.round((latestHardOrLongRun.distanceMeters / METERS_PER_MILE) * 10) / 10;
      summaryText += ` · Recent ${latestMi} mi ${
        latestHardOrLongRun.workoutType === 1 ? 'race' : 'key run'
      }`;
    }
  }

  return {
    penalties: {
      quads: Math.round(penalties.quads),
      hamstrings: Math.round(penalties.hamstrings),
      glutes: Math.round(penalties.glutes),
      calves: Math.round(penalties.calves),
    },
    weeklyMiles,
    recentRunCount,
    latestHardOrLongRun,
    suggestPreLongRun,
    summaryText,
  };
}

export const RUNNING_FATIGUE_MUSCLES: MuscleGroup[] = [
  'quads',
  'hamstrings',
  'glutes',
  'calves',
];
