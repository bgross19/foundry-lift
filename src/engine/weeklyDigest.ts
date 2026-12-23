import { buildExerciseMap } from '../data/exercises';
import { MOBILITY_DAY_KEY, MUSCLE_LABELS, PT_DAY_KEY } from '../data/splits';
import { calculateMuscleFreshness } from '../engine/freshness';
import { formatWeightDisplay } from '../engine/progression';
import { computeCumulativeVolume, getVolumeEquivalency } from '../lib/volumeEquivalency';
import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  MuscleGroup,
  StravaRunSummary,
  Units,
  UserSettings,
  WeeklyDigestPreferences,
  Workout,
} from '../types/workout';

const METERS_PER_MILE = 1609.344;

export const DAY_OF_WEEK_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const DIGEST_HOUR_OPTIONS: Array<{ hour: number; label: string }> = Array.from(
  { length: 17 },
  (_, i) => {
    const h = i + 6; // 6 AM .. 10 PM
    const suffix = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return { hour: h, label: `${hour12}:00 ${suffix}` };
  }
);

export const COMMON_TIMEZONES = [
  'America/Indiana/Indianapolis',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
  'Europe/London',
  'Europe/Berlin',
  'Australia/Sydney',
  'UTC',
];

export function detectLocalTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) return tz;
  } catch {
    // Fallback below
  }
  return 'America/Indiana/Indianapolis';
}

export function DEFAULT_WEEKLY_DIGEST_PREFS(
  timezone?: string
): WeeklyDigestPreferences {
  return {
    enabled: false,
    dayOfWeek: 0, // Sunday
    hour: 18, // 6:00 PM
    timezone: timezone ?? detectLocalTimezone(),
    includeLifts: true,
    includeRuns: true,
    includeUpcoming: true,
    monthlyWrappedEnabled: false,
    annualWrappedEnabled: false,
    weeklyRecapNotificationEnabled: false,
    lastSentAt: null,
    updatedAt: new Date().toISOString(),
  };
}

export function formatDigestHour(hour: number): string {
  const clamped = ((Math.round(hour) % 24) + 24) % 24;
  const suffix = clamped >= 12 ? 'PM' : 'AM';
  const hour12 = clamped % 12 === 0 ? 12 : clamped % 12;
  return `${hour12}:00 ${suffix}`;
}

export function formatDigestScheduleLabel(prefs: WeeklyDigestPreferences): string {
  const day = DAY_OF_WEEK_LABELS[prefs.dayOfWeek] ?? 'Sunday';
  return `${day}s at ${formatDigestHour(prefs.hour)} (${prefs.timezone})`;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface DigestPrHighlight {
  exerciseName: string;
  workoutTitle: string;
  bestSetLabel: string;
  dateLabel: string;
}

export interface DigestWorkoutRecap {
  id: string;
  title: string;
  dateLabel: string;
  durationMin: number;
  totalVolume: number;
  exerciseHighlights: Array<{ name: string; bestSet: string }>;
}

export interface DigestUpcomingItem {
  id: string;
  dateLabel: string;
  title: string;
  sport: string;
  reminderTime: string | null;
}

export interface WeeklyStrengthTopMover {
  exerciseId: string;
  exerciseName: string;
  deltaPct: number;
  beforeE1rm: number;
  afterE1rm: number;
}

export interface WeeklyStrengthGain {
  avgDeltaPct: number;
  matchedLiftCount: number;
  topMover: WeeklyStrengthTopMover | null;
}

export function estimateSetE1rm(weight: number, reps: number): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps)) return 0;
  if (weight <= 0 || reps <= 0 || reps > 30) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

/**
 * Computes average estimated-1RM (Epley) percentage change across lifts performed
 * in the last 7 days compared with each lift's most recent prior completed session
 * within the preceding 60 days.
 */
export function computeWeeklyStrengthGain(
  workouts: Workout[],
  customExercises: ExerciseDef[] = [],
  now: Date = new Date()
): WeeklyStrengthGain | null {
  const exerciseMap = buildExerciseMap(customExercises);
  const endMs = now.getTime();
  const oneWeekAgoMs = endMs - 7 * 86400 * 1000;
  const baselineCutoffMs = oneWeekAgoMs - 60 * 86400 * 1000;

  const isStrengthExercise = (w: Workout, exerciseId: string): boolean => {
    if (w.dayKey === MOBILITY_DAY_KEY || w.dayKey === PT_DAY_KEY) return false;
    const def = exerciseMap[exerciseId];
    if (def?.movementPattern === 'mobility' || def?.movementPattern === 'physical_therapy') {
      return false;
    }
    if (exerciseId.startsWith('mob_') || exerciseId.startsWith('pt_')) return false;
    return true;
  };

  const getBestExerciseE1rm = (ex: Workout['exercises'][number]): number => {
    let best = 0;
    for (const s of ex.sets) {
      if (s.isWarmup || !s.completed) continue;
      const e1rm = estimateSetE1rm(s.weight, s.reps);
      if (e1rm > best) best = e1rm;
    }
    return best;
  };

  const currentBestByEx = new Map<string, number>();
  const priorWorkouts: Workout[] = [];

  for (const w of workouts) {
    if (!w.completedAt) continue;
    const t = new Date(w.completedAt).getTime();
    if (!Number.isFinite(t)) continue;
    if (t >= oneWeekAgoMs && t <= endMs) {
      for (const ex of w.exercises) {
        if (!isStrengthExercise(w, ex.exerciseId)) continue;
        const best = getBestExerciseE1rm(ex);
        if (best <= 0) continue;
        const prevBest = currentBestByEx.get(ex.exerciseId) ?? 0;
        if (best > prevBest) currentBestByEx.set(ex.exerciseId, best);
      }
    } else if (t >= baselineCutoffMs && t < oneWeekAgoMs) {
      priorWorkouts.push(w);
    }
  }

  if (currentBestByEx.size === 0 || priorWorkouts.length === 0) return null;

  priorWorkouts.sort(
    (a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime()
  );

  const baselineBestByEx = new Map<string, number>();
  for (const w of priorWorkouts) {
    for (const ex of w.exercises) {
      if (!currentBestByEx.has(ex.exerciseId) || baselineBestByEx.has(ex.exerciseId)) continue;
      if (!isStrengthExercise(w, ex.exerciseId)) continue;
      const best = getBestExerciseE1rm(ex);
      if (best > 0) baselineBestByEx.set(ex.exerciseId, best);
    }
  }

  const matched: WeeklyStrengthTopMover[] = [];
  let clampedSum = 0;

  for (const [exerciseId, current] of currentBestByEx.entries()) {
    const baseline = baselineBestByEx.get(exerciseId);
    if (!baseline || baseline <= 0) continue;
    const rawPct = ((current - baseline) / baseline) * 100;
    const clampedPct = Math.max(-50, Math.min(50, rawPct));
    clampedSum += clampedPct;
    const def = exerciseMap[exerciseId];
    matched.push({
      exerciseId,
      exerciseName: def?.name ?? exerciseId,
      deltaPct: Math.round(clampedPct * 10) / 10,
      beforeE1rm: Math.round(baseline),
      afterE1rm: Math.round(current),
    });
  }

  if (matched.length === 0) return null;

  const avgDeltaPct = Math.round((clampedSum / matched.length) * 10) / 10;
  const gainers = matched
    .filter((m) => m.deltaPct > 0)
    .sort((a, b) => b.deltaPct - a.deltaPct);

  return {
    avgDeltaPct,
    matchedLiftCount: matched.length,
    topMover: gainers[0] ?? null,
  };
}

export interface WeeklyDigestData {
  subject: string;
  periodLabel: string;
  units: Units;
  runDistanceUnit: 'mi' | 'km';
  sessionsThisWeek: number;
  sessionsPrevWeek: number;
  weeklyGoal: number;
  weeklyStreak: number;
  tonnageThisWeek: number;
  tonnagePrevWeek: number;
  tonnageDeltaPct: number | null;
  strengthGain: WeeklyStrengthGain | null;
  cumulativeVolume: number;
  volumeEquivalencyHeadline: string;
  workingSetsThisWeek: number;
  runsThisWeek: number;
  runDistanceThisWeek: number;
  runDistancePrevWeek: number;
  prsThisWeek: DigestPrHighlight[];
  recentWorkouts: DigestWorkoutRecap[];
  freshestMuscles: Array<{ muscle: MuscleGroup; label: string; pct: number }>;
  upcomingScheduled: DigestUpcomingItem[];
  raceCountdown: { raceName: string; daysUntil: number } | null;
  encouragementTitle: string;
  encouragementBody: string;
  runnerFeaturesEnabled: boolean;
}

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDate(isoOrYmd: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)
    ? new Date(`${isoOrYmd}T12:00:00`)
    : new Date(isoOrYmd);
  if (!Number.isFinite(d.getTime())) return isoOrYmd;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function getBestSetForWorkoutExercise(
  ex: Workout['exercises'][number],
  def: ExerciseDef | undefined,
  units: Units
): string {
  const completedSets = ex.sets.filter((s) => !s.isWarmup && s.completed && s.reps > 0);
  if (completedSets.length === 0) return `${ex.sets.length} sets`;
  const best = completedSets.reduce((top, cur) => {
    const curScore = cur.weight * cur.reps + cur.weight * 0.01;
    const topScore = top.weight * top.reps + top.weight * 0.01;
    return curScore > topScore ? cur : top;
  });
  const wLabel = formatWeightDisplay(best.weight, def?.loadType, units, def?.dumbbellMode);
  return `${wLabel} × ${best.reps}`;
}

export function computeWeeklyDigestData(params: {
  workouts: Workout[];
  plannedWorkouts: PlannedWorkout[];
  stravaRuns: StravaRunSummary[];
  settings: UserSettings;
  customExercises?: ExerciseDef[];
  now?: Date;
}): WeeklyDigestData {
  const {
    workouts,
    plannedWorkouts,
    stravaRuns,
    settings,
    customExercises = [],
    now = new Date(),
  } = params;

  const exerciseMap = buildExerciseMap(customExercises);
  const units = settings.units ?? 'lbs';
  const runDistanceUnit = settings.runDistanceUnit === 'km' ? 'km' : 'mi';
  const weeklyGoal = settings.weeklySessionGoal ?? 4;

  const endMs = now.getTime();
  const oneWeekAgoMs = endMs - 7 * 86400 * 1000;
  const twoWeeksAgoMs = endMs - 14 * 86400 * 1000;

  const thisWeekWorkouts = workouts.filter((w) => {
    if (!w.completedAt) return false;
    const t = new Date(w.completedAt).getTime();
    return t >= oneWeekAgoMs && t <= endMs;
  });

  const prevWeekWorkouts = workouts.filter((w) => {
    if (!w.completedAt) return false;
    const t = new Date(w.completedAt).getTime();
    return t >= twoWeeksAgoMs && t < oneWeekAgoMs;
  });

  const cumulativeVolume = computeCumulativeVolume(workouts);
  const volumeEquiv = getVolumeEquivalency(cumulativeVolume, units);

  const tonnageThisWeek = Math.round(
    thisWeekWorkouts.reduce((sum, w) => sum + (w.totalVolume || 0), 0)
  );
  const tonnagePrevWeek = Math.round(
    prevWeekWorkouts.reduce((sum, w) => sum + (w.totalVolume || 0), 0)
  );
  const tonnageDeltaPct =
    tonnagePrevWeek > 0
      ? Math.round(((tonnageThisWeek - tonnagePrevWeek) / tonnagePrevWeek) * 100)
      : null;

  const strengthGain = computeWeeklyStrengthGain(workouts, customExercises, now);

  let workingSetsThisWeek = 0;
  const prsThisWeek: DigestPrHighlight[] = [];
  const recentWorkouts: DigestWorkoutRecap[] = [];

  for (const w of thisWeekWorkouts) {
    const highlights: Array<{ name: string; bestSet: string }> = [];
    for (const ex of w.exercises) {
      const def = exerciseMap[ex.exerciseId];
      const exName = def?.name ?? ex.exerciseId;
      const doneSets = ex.sets.filter((s) => !s.isWarmup && s.completed);
      workingSetsThisWeek += doneSets.length;
      const bestSet = getBestSetForWorkoutExercise(ex, def, units);
      if (highlights.length < 3 && doneSets.length > 0) {
        highlights.push({ name: exName, bestSet });
      }
      if (doneSets.some((s) => s.isPr)) {
        prsThisWeek.push({
          exerciseName: exName,
          workoutTitle: w.title,
          bestSetLabel: bestSet,
          dateLabel: formatShortDate(w.completedAt ?? w.startedAt),
        });
      }
    }
    recentWorkouts.push({
      id: w.id,
      title: w.title,
      dateLabel: formatShortDate(w.completedAt ?? w.startedAt),
      durationMin: Math.max(1, Math.round((w.durationSec || 0) / 60)),
      totalVolume: Math.round(w.totalVolume || 0),
      exerciseHighlights: highlights,
    });
  }

  // Running volume
  const toRunDist = (meters: number): number =>
    runDistanceUnit === 'km'
      ? Math.round((meters / 1000) * 10) / 10
      : Math.round((meters / METERS_PER_MILE) * 10) / 10;

  let runMetersThis = 0;
  let runMetersPrev = 0;
  let runsThisWeek = 0;

  for (const run of stravaRuns) {
    const t = new Date(run.startDate).getTime();
    if (t >= oneWeekAgoMs && t <= endMs) {
      runMetersThis += run.distanceMeters;
      runsThisWeek += 1;
    } else if (t >= twoWeeksAgoMs && t < oneWeekAgoMs) {
      runMetersPrev += run.distanceMeters;
    }
  }

  // Streak across consecutive calendar weeks (with at least 1 workout or run)
  const weekKeyForDate = (d: Date): string => {
    const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dow = (copy.getDay() + 6) % 7; // Mon = 0 .. Sun = 6
    copy.setDate(copy.getDate() - dow);
    return toLocalDateStr(copy);
  };
  const activeWeeks = new Set<string>();
  for (const w of workouts) {
    if (!w.completedAt) continue;
    activeWeeks.add(weekKeyForDate(new Date(w.completedAt)));
  }
  if (settings.runnerFeaturesEnabled) {
    for (const r of stravaRuns) {
      activeWeeks.add(weekKeyForDate(new Date(r.startDate)));
    }
  }
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  if (!activeWeeks.has(toLocalDateStr(monday))) {
    monday.setDate(monday.getDate() - 7);
  }
  let weeklyStreak = 0;
  for (let i = 0; i < 52; i++) {
    const k = toLocalDateStr(monday);
    if (!activeWeeks.has(k)) break;
    weeklyStreak += 1;
    monday.setDate(monday.getDate() - 7);
  }

  // Freshest muscles right now
  const freshness = calculateMuscleFreshness(
    workouts,
    now.getTime(),
    customExercises,
    settings.runnerFeaturesEnabled ? stravaRuns : []
  );
  const freshestMuscles = (Object.keys(freshness) as MuscleGroup[])
    .filter((m) => m !== 'neck')
    .sort((a, b) => freshness[b].freshnessPct - freshness[a].freshnessPct)
    .slice(0, 3)
    .map((m) => ({
      muscle: m,
      label: MUSCLE_LABELS[m],
      pct: freshness[m].freshnessPct,
    }));

  // Upcoming next 7 days
  const todayStr = toLocalDateStr(now);
  const plus7 = new Date(now);
  plus7.setDate(now.getDate() + 7);
  const plus7Str = toLocalDateStr(plus7);

  const upcomingScheduled: DigestUpcomingItem[] = plannedWorkouts
    .filter(
      (pw) =>
        pw.status === 'planned' &&
        pw.scheduledDate >= todayStr &&
        pw.scheduledDate <= plus7Str
    )
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
    .slice(0, 5)
    .map((pw) => ({
      id: pw.id,
      dateLabel: formatShortDate(pw.scheduledDate),
      title: pw.title,
      sport: pw.sport,
      reminderTime: pw.reminderEnabled ? pw.reminderTime ?? '07:00' : null,
    }));

  let raceCountdown: { raceName: string; daysUntil: number } | null = null;
  if (settings.activeRunPlan?.raceDate) {
    const raceMs = new Date(`${settings.activeRunPlan.raceDate}T12:00:00`).getTime();
    const daysUntil = Math.ceil((raceMs - endMs) / 86400000);
    if (daysUntil >= 0 && daysUntil <= 180) {
      raceCountdown = {
        raceName: settings.activeRunPlan.raceName,
        daysUntil,
      };
    }
  }

  // Tailored coaching encouragement
  let encouragementTitle = 'Keep showing up';
  let encouragementBody = `Your ${freshestMuscles[0]?.label ?? 'primary'} muscles are at ${
    freshestMuscles[0]?.pct ?? 100
  }% readiness. One focused session puts momentum back in your corner.`;

  if (prsThisWeek.length > 0) {
    encouragementTitle = `${prsThisWeek.length} new ${
      prsThisWeek.length === 1 ? 'PR' : 'PRs'
    } locked in`;
    encouragementBody = `Progressive overload is paying off (${prsThisWeek[0].exerciseName}: ${prsThisWeek[0].bestSetLabel}). Recover well and ride that strength curve into next week.`;
  } else if (strengthGain && strengthGain.avgDeltaPct >= 0.5) {
    encouragementTitle = `+${strengthGain.avgDeltaPct}% stronger this week`;
    encouragementBody = `Your estimated 1RM climbed across ${strengthGain.matchedLiftCount} repeated ${
      strengthGain.matchedLiftCount === 1 ? 'lift' : 'lifts'
    }${
      strengthGain.topMover
        ? `, led by ${strengthGain.topMover.exerciseName} (+${strengthGain.topMover.deltaPct}%)`
        : ''
    }.`;
  } else if (thisWeekWorkouts.length >= weeklyGoal) {
    encouragementTitle = `Weekly goal crushed (${thisWeekWorkouts.length}/${weeklyGoal})`;
    encouragementBody =
      weeklyStreak >= 2
        ? `${weeklyStreak} weeks straight hitting your target. Consistency beats intensity spikes every single time.`
        : 'You hit every target session on the board this week. Great setup heading into next week.';
  } else if (thisWeekWorkouts.length > 0 || runsThisWeek > 0) {
    encouragementTitle = 'Solid bricks laid this week';
    encouragementBody = `You banked ${
      thisWeekWorkouts.length + runsThisWeek
    } training sessions this week. Keep the next session simple and let momentum compound.`;
  }

  const weekStartLabel = formatShortDate(new Date(oneWeekAgoMs).toISOString());
  const weekEndLabel = formatShortDate(now.toISOString());
  const subject =
    prsThisWeek.length > 0
      ? `Foundry Weekly: ${prsThisWeek.length} PR${prsThisWeek.length > 1 ? 's' : ''} + ${thisWeekWorkouts.length} sessions`
      : strengthGain && strengthGain.avgDeltaPct >= 0.5
      ? `Foundry Weekly: +${strengthGain.avgDeltaPct}% stronger across ${strengthGain.matchedLiftCount} lift${strengthGain.matchedLiftCount === 1 ? '' : 's'}`
      : `Your Foundry Weekly Recap (${thisWeekWorkouts.length} sessions · ${tonnageThisWeek.toLocaleString()} ${units})`;

  return {
    subject,
    periodLabel: `${weekStartLabel} – ${weekEndLabel}`,
    units,
    runDistanceUnit,
    sessionsThisWeek: thisWeekWorkouts.length,
    sessionsPrevWeek: prevWeekWorkouts.length,
    weeklyGoal,
    weeklyStreak,
    tonnageThisWeek,
    tonnagePrevWeek,
    tonnageDeltaPct,
    strengthGain,
    cumulativeVolume,
    volumeEquivalencyHeadline: volumeEquiv.headline,
    workingSetsThisWeek,
    runsThisWeek,
    runDistanceThisWeek: toRunDist(runMetersThis),
    runDistancePrevWeek: toRunDist(runMetersPrev),
    prsThisWeek,
    recentWorkouts: recentWorkouts.slice(0, 4),
    freshestMuscles,
    upcomingScheduled,
    raceCountdown,
    encouragementTitle,
    encouragementBody,
    runnerFeaturesEnabled: Boolean(settings.runnerFeaturesEnabled),
  };
}

export function renderWeeklyDigestHtml(
  data: WeeklyDigestData,
  options: {
    appUrl: string;
    unsubscribeUrl: string;
    includeLifts: boolean;
    includeRuns: boolean;
    includeUpcoming: boolean;
  }
): string {
  const { appUrl, unsubscribeUrl, includeLifts, includeRuns, includeUpcoming } = options;

  const deltaBadge =
    data.tonnageDeltaPct !== null
      ? `${data.tonnageDeltaPct >= 0 ? '+' : ''}${data.tonnageDeltaPct}% vs last wk`
      : 'First tracked week';

  const prRowsHtml =
    includeLifts && data.prsThisWeek.length > 0
      ? `<div style="margin:20px 0;padding:16px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#b45309;margin-bottom:8px;">New Personal Records</div>
          ${data.prsThisWeek
            .slice(0, 5)
            .map(
              (pr) =>
                `<div style="padding:6px 0;border-bottom:1px solid #fef3c7;font-size:13px;color:#0f172a;">
                  <strong>${escapeHtml(pr.exerciseName)}</strong> &middot; <span style="color:#ea580c;font-weight:700;">${escapeHtml(pr.bestSetLabel)}</span>
                  <span style="color:#64748b;font-size:11px;"> (${escapeHtml(pr.dateLabel)})</span>
                </div>`
            )
            .join('')}
        </div>`
      : '';

  const workoutsHtml =
    includeLifts && data.recentWorkouts.length > 0
      ? `<div style="margin:20px 0;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#475569;margin-bottom:10px;">Previous Lifts Recap</div>
          ${data.recentWorkouts
            .map(
              (w) =>
                `<div style="margin-bottom:10px;padding:14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                  <div style="font-size:14px;font-weight:700;color:#0f172a;">${escapeHtml(w.title)}</div>
                  <div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(w.dateLabel)} &middot; ${w.durationMin}m &middot; ${w.totalVolume.toLocaleString()} ${escapeHtml(data.units)}</div>
                  ${
                    w.exerciseHighlights.length > 0
                      ? `<div style="margin-top:8px;font-size:12px;color:#334155;line-height:1.5;">
                          ${w.exerciseHighlights
                            .map(
                              (ex) =>
                                `<div>${escapeHtml(ex.name)}: <strong style="color:#0f172a;">${escapeHtml(ex.bestSet)}</strong></div>`
                            )
                            .join('')}
                        </div>`
                      : ''
                  }
                </div>`
            )
            .join('')}
        </div>`
      : '';

  const runningHtml =
    includeRuns && data.runnerFeaturesEnabled
      ? `<div style="margin:20px 0;padding:14px 16px;border-radius:12px;background:#f0f9ff;border:1px solid #bae6fd;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#0369a1;margin-bottom:6px;">Running Volume</div>
          <div style="font-size:15px;font-weight:700;color:#0f172a;">${data.runDistanceThisWeek} ${escapeHtml(data.runDistanceUnit)} across ${data.runsThisWeek} run${data.runsThisWeek === 1 ? '' : 's'}</div>
          <div style="font-size:12px;color:#475569;margin-top:4px;">Prior 7 days: ${data.runDistancePrevWeek} ${escapeHtml(data.runDistanceUnit)}${
            data.raceCountdown
              ? ` &middot; <strong style="color:#ea580c;">${data.raceCountdown.daysUntil}d to ${escapeHtml(data.raceCountdown.raceName)}</strong>`
              : ''
          }</div>
        </div>`
      : '';

  const upcomingHtml =
    includeUpcoming && data.upcomingScheduled.length > 0
      ? `<div style="margin:20px 0;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#475569;margin-bottom:10px;">On Deck This Week</div>
          ${data.upcomingScheduled
            .map(
              (u) =>
                `<div style="padding:10px 14px;margin-bottom:6px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#0f172a;">
                  <strong>${escapeHtml(u.dateLabel)}</strong> &mdash; ${escapeHtml(u.title)}
                  <span style="color:#64748b;font-size:11px;text-transform:uppercase;"> (${escapeHtml(u.sport)}${
                  u.reminderTime ? ` &middot; Reminder ${escapeHtml(u.reminderTime)}` : ''
                })</span>
                </div>`
            )
            .join('')}
        </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(data.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 24px 16px;border-bottom:1px solid #e2e8f0;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#ea580c;">FOUNDRY TRAINING STUDIO</div>
              <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.25;color:#0f172a;">Weekly Progress Report</h1>
              <div style="font-size:12px;color:#64748b;">${escapeHtml(data.periodLabel)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px;">
              <div style="padding:16px;border-radius:12px;background:#fff7ed;border:1px solid #fed7aa;margin-bottom:20px;">
                <div style="font-size:15px;font-weight:700;color:#0f172a;">${escapeHtml(data.encouragementTitle)}</div>
                <p style="margin:6px 0 0;font-size:13px;line-height:1.5;color:#334155;">${escapeHtml(data.encouragementBody)}</p>
              </div>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
                <tr>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;">Sessions</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${data.sessionsThisWeek}/${data.weeklyGoal}</div>
                    <div style="font-size:11px;color:#475569;">${data.weeklyStreak} wk streak</div>
                  </td>
                  <td width="8"></td>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;">Tonnage</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${data.tonnageThisWeek.toLocaleString()}</div>
                    <div style="font-size:11px;color:#059669;">${escapeHtml(deltaBadge)}</div>
                  </td>
                  <td width="8"></td>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;">Working Sets</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${data.workingSetsThisWeek}</div>
                    <div style="font-size:11px;color:#475569;">Readiness leader: ${escapeHtml(data.freshestMuscles[0]?.label ?? 'Recovered')}</div>
                  </td>
                </tr>
              </table>

              ${
                includeLifts && data.strengthGain
                  ? (() => {
                      const sg = data.strengthGain;
                      const isUp = sg.avgDeltaPct > 0;
                      const isFlat = sg.avgDeltaPct === 0;
                      const bg = isUp ? '#ecfdf5' : isFlat ? '#f8fafc' : '#fffbeb';
                      const border = isUp ? '#a7f3d0' : isFlat ? '#e2e8f0' : '#fde68a';
                      const labelColor = isUp ? '#047857' : isFlat ? '#475569' : '#b45309';
                      const headline = isUp
                        ? `+${sg.avgDeltaPct}% stronger this week`
                        : isFlat
                        ? 'Strength held steady (0%)'
                        : `${sg.avgDeltaPct}% vs. prior session (Est. 1RM)`;
                      const detail = `Estimated 1RM across ${sg.matchedLiftCount} repeated ${
                        sg.matchedLiftCount === 1 ? 'lift' : 'lifts'
                      }${
                        sg.topMover
                          ? ` · Top mover: ${escapeHtml(sg.topMover.exerciseName)} (+${sg.topMover.deltaPct}%)`
                          : ''
                      }`;
                      return `<div style="margin:0 0 18px;padding:14px 16px;border-radius:12px;background:${bg};border:1px solid ${border};">
                      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${labelColor};margin-bottom:4px;">Weekly Strength Trend (Est. 1RM)</div>
                      <div style="font-size:15px;font-weight:800;color:#0f172a;">${escapeHtml(headline)}</div>
                      <div style="font-size:12px;color:#475569;margin-top:3px;">${detail}</div>
                    </div>`;
                    })()
                  : ''
              }

              ${
                data.cumulativeVolume > 0
                  ? `<div style="margin:0 0 18px;padding:14px 16px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#ea580c;margin-bottom:4px;">Lifetime Tonnage Fun Fact</div>
                      <div style="font-size:14px;font-weight:700;color:#0f172a;">${escapeHtml(data.volumeEquivalencyHeadline)}</div>
                      <div style="font-size:11px;color:#64748b;margin-top:3px;">${Math.round(data.cumulativeVolume).toLocaleString()} ${escapeHtml(data.units)} lifted across all logged Foundry sessions.</div>
                    </div>`
                  : ''
              }

              ${prRowsHtml}
              ${workoutsHtml}
              ${runningHtml}
              ${upcomingHtml}

              <div style="text-align:center;margin:26px 0 8px;">
                <a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#ea580c;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">Open Foundry Studio &rarr;</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;border-top:1px solid #e2e8f0;text-align:center;font-size:11px;color:#64748b;">
              You opted in to weekly training summaries in Foundry Settings.<br />
              <a href="${escapeHtml(unsubscribeUrl)}" style="color:#475569;text-decoration:underline;">Unsubscribe in 1 click</a> &middot; Bebop Solutions LLC
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
