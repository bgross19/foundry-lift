import {
  addDaysToDateString,
  diffDaysDateString,
  getWeekStartDateString,
  parseLocalDateNoon,
  toLocalDateString,
} from './hybridPlan';
import {
  getStravaActivitySport,
  isEndurancePlannedSport,
} from '../lib/enduranceSports';
import {
  estimateRunWorkoutTotals,
  KM_PER_MILE,
} from './runningZones';
import type {
  ActiveRunPlanState,
  FoundryRunPlanV1,
  PlannedWorkout,
  RaceDistanceKey,
  RunCategory,
  RunDistanceUnit,
  RunLeafStep,
  RunningPaceProfile,
  RunPlanDaySpec,
  RunPlanLevel,
  RunPlanPhase,
  RunPlanProvider,
  RunPlanWeekSpec,
  RunPriority,
  RunWorkoutNode,
  SavedRunWeekRoutine,
  SavedRunWeekRoutineItem,
} from '../types/running';
import type { StravaRunSummary } from '../types/workout';

const VALID_DISTANCES = new Set<RaceDistanceKey>(['5k', '10k', 'half', 'marathon']);
const VALID_LEVELS = new Set<RunPlanLevel>(['base', 'performance']);
const VALID_PHASES = new Set<RunPlanPhase>([
  'Base',
  'Build',
  'Cutback',
  'Peak',
  'Taper',
  'Race Week',
]);
const VALID_CATEGORIES = new Set<RunCategory>([
  'easy',
  'workout',
  'tempo',
  'long_run',
  'race',
  'recovery',
]);
const VALID_PRIORITIES = new Set<RunPriority>(['easy', 'key', 'long_run', 'race']);

function createPlanId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function isPlanBlockWorkout(workoutId: string, blockId: string): boolean {
  return Boolean(blockId) && workoutId.startsWith(`rp-${blockId}-`);
}

function roundHalfKm(val: number): number {
  return Math.max(0.5, Math.round(val * 2) / 2);
}

function roundHalfMile(val: number): number {
  return Math.max(0.5, Math.round(val * 2) / 2);
}

function scaleLeafStep(
  leaf: RunLeafStep,
  targetUnit: RunDistanceUnit
): RunLeafStep {
  if (leaf.durationType !== 'distance' || leaf.durationValue == null) {
    return { ...leaf, target: { ...leaf.target } };
  }
  const srcUnit = leaf.durationUnit ?? 'mi';
  if (srcUnit === 'm' || srcUnit === targetUnit) {
    return { ...leaf, target: { ...leaf.target } };
  }
  const scaledValue =
    srcUnit === 'mi' && targetUnit === 'km'
      ? roundHalfKm(leaf.durationValue * KM_PER_MILE)
      : roundHalfMile(leaf.durationValue / KM_PER_MILE);
  return {
    ...leaf,
    durationValue: scaledValue,
    durationUnit: targetUnit,
    target: { ...leaf.target },
  };
}

/**
 * Scales mile/km road segments into the athlete's preferred unit while keeping
 * exact meter-based track repeats (e.g., 400m, 800m, 1000m) untouched.
 */
export function scaleNodesForDistanceUnit(
  nodes: RunWorkoutNode[],
  targetUnit: RunDistanceUnit
): RunWorkoutNode[] {
  return nodes.map((node) => {
    if (node.kind === 'step') {
      return scaleLeafStep(node, targetUnit);
    }
    return {
      ...node,
      steps: node.steps.map((child) => scaleLeafStep(child, targetUnit)),
    };
  });
}

function scalePlanTitleForUnit(title: string, targetUnit: RunDistanceUnit): string {
  if (targetUnit === 'mi') return title;
  return title.replace(/\((\d+(?:\.\d+)?)\s*mi\b([^)]*)\)/gi, (_, rawVal, rest) => {
    const km = roundHalfKm(Number(rawVal) * KM_PER_MILE);
    return `(${km} km${rest})`;
  });
}

/**
 * Moves a training week's Long Run between Saturday (5) and Sunday (6) unless
 * occupied or inside Race Week (where the race itself is pinned to raceDate).
 */
export function remapWeekDaysForLongRun(
  days: RunPlanDaySpec[],
  longRunDay: 5 | 6,
  isRaceWeek: boolean
): RunPlanDaySpec[] {
  if (isRaceWeek) {
    return days.map((d) => ({ ...d }));
  }

  const occupiedOtherDays = new Set(
    days
      .filter((d) => d.runCategory !== 'long_run' && d.priority !== 'long_run')
      .map((d) => d.dayOfWeek)
  );

  return days.map((d) => {
    const isLongRun = d.runCategory === 'long_run' || d.priority === 'long_run';
    if (!isLongRun || d.dayOfWeek === longRunDay) {
      return { ...d };
    }
    if (!occupiedOtherDays.has(longRunDay)) {
      return { ...d, dayOfWeek: longRunDay };
    }
    return { ...d };
  });
}

export interface InstantiateRunPlanResult {
  workoutsToUpsert: PlannedWorkout[];
  workoutIdsToDelete: string[];
  activePlan: ActiveRunPlanState;
  trimmedWeeks: number;
  startMonday: string;
}

/**
 * Schedules a structured Foundry or Partner race plan backwards from `raceDate`.
 * If `raceDate` is closer than the full plan length, earlier base weeks are cleanly
 * trimmed so training begins immediately in today's week. Completed workouts are never deleted.
 */
export function instantiateRunPlan(params: {
  plan: FoundryRunPlanV1;
  raceDate: string;
  raceName?: string;
  longRunDay: 5 | 6;
  unit: RunDistanceUnit;
  paceProfile?: RunningPaceProfile | null;
  existingWorkouts: PlannedWorkout[];
  conflictMode: 'replace' | 'keep';
  todayDateStr?: string;
}): InstantiateRunPlanResult {
  const {
    plan,
    raceDate,
    raceName,
    longRunDay,
    unit,
    paceProfile = null,
    existingWorkouts,
    conflictMode,
    todayDateStr = toLocalDateString(),
  } = params;

  const blockId = createPlanId('blk').replace('blk-', '');
  const raceWeekMonday = getWeekStartDateString(raceDate);
  const fullStartMonday = addDaysToDateString(
    raceWeekMonday,
    -(plan.weeks.length - 1) * 7
  );
  const todayMonday = getWeekStartDateString(todayDateStr);

  const rawTrim =
    fullStartMonday < todayMonday
      ? Math.max(
          0,
          Math.floor(diffDaysDateString(fullStartMonday, todayMonday) / 7)
        )
      : 0;
  const trimmedWeeks = Math.min(Math.max(0, rawTrim), Math.max(0, plan.weeks.length - 1));
  const activeWeeks = plan.weeks.slice(trimmedWeeks);
  const startMonday = addDaysToDateString(
    raceWeekMonday,
    -(activeWeeks.length - 1) * 7
  );

  const raceDt = parseLocalDateNoon(raceDate);
  const raceDayOfWeek = raceDt.getDay() === 0 ? 6 : raceDt.getDay() - 1;

  const existingPlannedDates = new Set(
    existingWorkouts
      .filter((w) => w.sport === 'run' && w.status === 'planned')
      .map((w) => w.scheduledDate)
  );

  const workoutIdsToDelete: string[] = [];
  if (conflictMode === 'replace') {
    for (const w of existingWorkouts) {
      if (
        w.sport === 'run' &&
        w.status === 'planned' &&
        w.scheduledDate >= todayDateStr &&
        w.scheduledDate <= raceDate
      ) {
        workoutIdsToDelete.push(w.id);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const workoutsToUpsert: PlannedWorkout[] = [];
  const weekPhases: ActiveRunPlanState['weekPhases'] = [];

  activeWeeks.forEach((week, idx) => {
    const isFinalWeek = idx === activeWeeks.length - 1;
    const weekMonday = addDaysToDateString(startMonday, idx * 7);
    weekPhases.push({
      weekNumber: idx + 1,
      phase: week.phase,
      mondayDate: weekMonday,
    });

    const mappedDays = remapWeekDaysForLongRun(week.days, longRunDay, isFinalWeek);

    mappedDays.forEach((day, dayIdx) => {
      const isRaceEvent =
        isFinalWeek && (day.priority === 'race' || day.runCategory === 'race');
      const targetDayOffset = isRaceEvent
        ? raceDayOfWeek
        : Math.max(0, Math.min(6, day.dayOfWeek));
      const scheduledDate = addDaysToDateString(weekMonday, targetDayOffset);

      if (scheduledDate < todayDateStr || scheduledDate > raceDate) {
        return;
      }
      if (
        conflictMode === 'keep' &&
        !isRaceEvent &&
        existingPlannedDates.has(scheduledDate)
      ) {
        return;
      }

      const scaledSteps = scaleNodesForDistanceUnit(day.steps, unit);
      const totals = estimateRunWorkoutTotals(scaledSteps, paceProfile);
      const resolvedTitle = isRaceEvent && raceName?.trim()
        ? raceName.trim()
        : scalePlanTitleForUnit(day.title, unit);

      workoutsToUpsert.push({
        id: `rp-${blockId}-w${week.weekNumber}-d${dayIdx}`,
        scheduledDate,
        sport: 'run',
        title: resolvedTitle,
        notes: day.notes ?? '',
        status: 'planned',
        runCategory: day.runCategory,
        priority: day.priority,
        estimatedDistanceMeters: totals.distanceMeters,
        estimatedDurationSec: totals.durationSec,
        steps: scaledSteps,
        updatedAt: nowIso,
      });
    });
  });

  const activePlan: ActiveRunPlanState = {
    blockId,
    planId: plan.id,
    planName: plan.name,
    distance: plan.distance,
    level: plan.level,
    provider: { ...plan.provider },
    raceName: raceName?.trim() || `${plan.name} Race`,
    raceDate,
    startMonday,
    totalWeeks: activeWeeks.length,
    trimmedWeeks,
    longRunDay,
    weekPhases,
    importedAt: nowIso,
  };

  return {
    workoutsToUpsert,
    workoutIdsToDelete,
    activePlan,
    trimmedWeeks,
    startMonday,
  };
}

/**
 * Shifts all remaining uncompleted workouts from an ActiveRunPlanState when the user updates Race Date.
 */
export function shiftActiveRunPlanDates(
  plannedWorkouts: PlannedWorkout[],
  activePlan: ActiveRunPlanState,
  newRaceDate: string
): {
  workoutsToUpsert: PlannedWorkout[];
  nextActivePlan: ActiveRunPlanState;
  deltaDays: number;
} {
  const deltaDays = diffDaysDateString(activePlan.raceDate, newRaceDate);
  const nowIso = new Date().toISOString();

  const workoutsToUpsert =
    deltaDays === 0
      ? []
      : plannedWorkouts
          .filter(
            (w) =>
              isPlanBlockWorkout(w.id, activePlan.blockId) &&
              w.status !== 'completed'
          )
          .map((w) => ({
            ...w,
            scheduledDate: addDaysToDateString(w.scheduledDate, deltaDays),
            updatedAt: nowIso,
          }));

  const nextActivePlan: ActiveRunPlanState = {
    ...activePlan,
    raceDate: newRaceDate,
    startMonday: addDaysToDateString(activePlan.startMonday, deltaDays),
    weekPhases: activePlan.weekPhases.map((wp) => ({
      ...wp,
      mondayDate: addDaysToDateString(wp.mondayDate, deltaDays),
    })),
  };

  return {
    workoutsToUpsert,
    nextActivePlan,
    deltaDays,
  };
}

export function getRemovablePlanWorkoutIds(
  plannedWorkouts: PlannedWorkout[],
  blockId: string
): string[] {
  return plannedWorkouts
    .filter((w) => isPlanBlockWorkout(w.id, blockId) && w.status !== 'completed')
    .map((w) => w.id);
}

export function getActivePlanProgress(
  activePlan: ActiveRunPlanState,
  todayDateStr: string = toLocalDateString()
): {
  currentWeek: number;
  totalWeeks: number;
  phase: RunPlanPhase;
  daysUntilRace: number;
  isComplete: boolean;
} {
  const daysUntilRace = diffDaysDateString(todayDateStr, activePlan.raceDate);
  const todayMonday = getWeekStartDateString(todayDateStr);
  const elapsedWeeks = Math.floor(
    diffDaysDateString(activePlan.startMonday, todayMonday) / 7
  );
  const currentWeek = Math.max(
    1,
    Math.min(activePlan.totalWeeks, elapsedWeeks + 1)
  );
  const matchedPhase =
    activePlan.weekPhases.find((wp) => wp.weekNumber === currentWeek)?.phase ??
    (daysUntilRace <= 6 ? 'Race Week' : 'Build');

  return {
    currentWeek,
    totalWeeks: activePlan.totalWeeks,
    phase: matchedPhase,
    daysUntilRace,
    isComplete: daysUntilRace < 0,
  };
}

/**
 * Clones runs from `targetWeekStart - 7d` into `targetWeekStart`, preserving original status as 'planned'.
 */
export function copyPreviousWeekRuns(params: {
  plannedWorkouts: PlannedWorkout[];
  targetWeekStart: string;
  overwriteConflicts: boolean;
}): {
  workoutsToUpsert: PlannedWorkout[];
  workoutIdsToDelete: string[];
  copiedCount: number;
  skippedCount: number;
} {
  const { plannedWorkouts, targetWeekStart, overwriteConflicts } = params;
  const prevWeekStart = addDaysToDateString(targetWeekStart, -7);
  const prevWeekEnd = addDaysToDateString(prevWeekStart, 6);
  const targetWeekEnd = addDaysToDateString(targetWeekStart, 6);

  const sourceRuns = plannedWorkouts
    .filter(
      (w) =>
        isEndurancePlannedSport(w.sport) &&
        w.scheduledDate >= prevWeekStart &&
        w.scheduledDate <= prevWeekEnd
    )
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

  const targetExisting = plannedWorkouts.filter(
    (w) =>
      isEndurancePlannedSport(w.sport) &&
      w.scheduledDate >= targetWeekStart &&
      w.scheduledDate <= targetWeekEnd
  );
  const targetPlannedByDate = new Map<string, PlannedWorkout[]>();
  for (const w of targetExisting) {
    if (w.status !== 'planned') continue;
    const list = targetPlannedByDate.get(w.scheduledDate) ?? [];
    list.push(w);
    targetPlannedByDate.set(w.scheduledDate, list);
  }

  const nowIso = new Date().toISOString();
  const workoutsToUpsert: PlannedWorkout[] = [];
  const workoutIdsToDelete: string[] = [];
  let skippedCount = 0;

  for (const src of sourceRuns) {
    const newDate = addDaysToDateString(src.scheduledDate, 7);
    const conflicts = targetPlannedByDate.get(newDate) ?? [];

    if (conflicts.length > 0) {
      if (!overwriteConflicts) {
        skippedCount += 1;
        continue;
      }
      for (const c of conflicts) {
        if (!workoutIdsToDelete.includes(c.id)) {
          workoutIdsToDelete.push(c.id);
        }
      }
    }

    workoutsToUpsert.push({
      ...src,
      id: createPlanId('plan'),
      scheduledDate: newDate,
      status: 'planned',
      completedWorkoutId: null,
      completedStravaActivityId: null,
      stravaActual: null,
      intervalsEventId: null,
      garminWorkoutId: null,
      garminScheduleId: null,
      coachId: null,
      groupId: null,
      coachComment: '',
      athleteComment: '',
      athleteRpe: null,
      steps: src.steps ? JSON.parse(JSON.stringify(src.steps)) : undefined,
      updatedAt: nowIso,
    });
  }

  return {
    workoutsToUpsert,
    workoutIdsToDelete,
    copiedCount: workoutsToUpsert.length,
    skippedCount,
  };
}

export function buildSavedWeekRoutineFromWeek(
  name: string,
  weekWorkouts: PlannedWorkout[],
  weekStart: string
): SavedRunWeekRoutine {
  const items: SavedRunWeekRoutineItem[] = weekWorkouts
    .filter((w) => isEndurancePlannedSport(w.sport))
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
    .map((w) => {
      const offset = Math.max(0, Math.min(6, diffDaysDateString(weekStart, w.scheduledDate)));
      return {
        dayOfWeek: offset,
        sport: w.sport === 'bike' ? 'bike' : 'run',
        title: w.title,
        notes: w.notes ?? '',
        runCategory: w.runCategory,
        priority: w.priority,
        steps: w.steps ? JSON.parse(JSON.stringify(w.steps)) : [],
      };
    });

  return {
    id: createPlanId('routine'),
    name: name.trim() || 'Weekly Routine',
    items,
    updatedAt: new Date().toISOString(),
  };
}

export function applySavedWeekRoutineToWeek(params: {
  routine: SavedRunWeekRoutine;
  targetWeekStart: string;
  existingWorkouts: PlannedWorkout[];
  paceProfile?: RunningPaceProfile | null;
  overwriteConflicts: boolean;
}): {
  workoutsToUpsert: PlannedWorkout[];
  workoutIdsToDelete: string[];
  appliedCount: number;
} {
  const {
    routine,
    targetWeekStart,
    existingWorkouts,
    paceProfile = null,
    overwriteConflicts,
  } = params;
  const targetWeekEnd = addDaysToDateString(targetWeekStart, 6);

  const plannedByDate = new Map<string, PlannedWorkout[]>();
  for (const w of existingWorkouts) {
    if (
      isEndurancePlannedSport(w.sport) &&
      w.status === 'planned' &&
      w.scheduledDate >= targetWeekStart &&
      w.scheduledDate <= targetWeekEnd
    ) {
      const list = plannedByDate.get(w.scheduledDate) ?? [];
      list.push(w);
      plannedByDate.set(w.scheduledDate, list);
    }
  }

  const nowIso = new Date().toISOString();
  const workoutsToUpsert: PlannedWorkout[] = [];
  const workoutIdsToDelete: string[] = [];

  for (const item of routine.items) {
    const dayOffset = Math.max(0, Math.min(6, item.dayOfWeek));
    const scheduledDate = addDaysToDateString(targetWeekStart, dayOffset);
    const conflicts = plannedByDate.get(scheduledDate) ?? [];

    if (conflicts.length > 0) {
      if (!overwriteConflicts) continue;
      for (const c of conflicts) {
        if (!workoutIdsToDelete.includes(c.id)) {
          workoutIdsToDelete.push(c.id);
        }
      }
    }

    const itemSport = item.sport === 'bike' ? 'bike' : 'run';
    const clonedSteps: RunWorkoutNode[] = JSON.parse(JSON.stringify(item.steps ?? []));
    const totals = estimateRunWorkoutTotals(clonedSteps, paceProfile, itemSport);

    workoutsToUpsert.push({
      id: createPlanId('plan'),
      scheduledDate,
      sport: itemSport,
      title: item.title,
      notes: item.notes ?? '',
      status: 'planned',
      runCategory: item.runCategory,
      priority: item.priority,
      estimatedDistanceMeters: totals.distanceMeters,
      estimatedDurationSec: totals.durationSec,
      steps: clonedSteps,
      updatedAt: nowIso,
    });
  }

  return {
    workoutsToUpsert,
    workoutIdsToDelete,
    appliedCount: workoutsToUpsert.length,
  };
}

export interface BlockMileagePoint {
  weekStart: string;
  label: string;
  weekNumber: number | null;
  phase: RunPlanPhase | null;
  plannedMeters: number;
  actualMeters: number;
  isCurrent: boolean;
  isRaceWeek: boolean;
}

/**
 * Computes weekly planned vs Strava actual mileage bars across `windowWeeks` (default 6)
 * anchored around the viewed week or active race block.
 */
export function computeBlockMileageSeries(params: {
  plannedWorkouts: PlannedWorkout[];
  stravaRuns: StravaRunSummary[];
  anchorWeekStart: string;
  activePlan?: ActiveRunPlanState | null;
  paceProfile?: RunningPaceProfile | null;
  windowWeeks?: number;
  sportFilter?: 'run' | 'bike';
}): BlockMileagePoint[] {
  const {
    plannedWorkouts,
    stravaRuns,
    anchorWeekStart,
    activePlan = null,
    paceProfile = null,
    windowWeeks = 6,
    sportFilter = 'run',
  } = params;

  const firstWeek = addDaysToDateString(anchorWeekStart, -7);
  const phaseByMonday = new Map(
    (activePlan?.weekPhases ?? []).map((wp) => [wp.mondayDate, wp])
  );
  const raceWeekMonday = activePlan ? getWeekStartDateString(activePlan.raceDate) : null;

  const points: BlockMileagePoint[] = [];
  for (let i = 0; i < windowWeeks; i++) {
    const ws = addDaysToDateString(firstWeek, i * 7);
    const we = addDaysToDateString(ws, 6);

    const plannedMeters = plannedWorkouts.reduce((sum, pw) => {
      if (pw.sport !== sportFilter || pw.scheduledDate < ws || pw.scheduledDate > we) {
        return sum;
      }
      const est =
        pw.estimatedDistanceMeters ??
        estimateRunWorkoutTotals(pw.steps ?? [], paceProfile, sportFilter).distanceMeters;
      return sum + (est || 0);
    }, 0);

    const actualMeters = stravaRuns.reduce((sum, run) => {
      if (getStravaActivitySport(run) !== sportFilter) return sum;
      const localDate = toLocalDateString(new Date(run.startDate));
      if (localDate < ws || localDate > we) return sum;
      return sum + (Number(run.distanceMeters) || 0);
    }, 0);

    const phaseMeta = phaseByMonday.get(ws);
    const dt = parseLocalDateNoon(ws);
    const shortDate = `${dt.getMonth() + 1}/${dt.getDate()}`;

    points.push({
      weekStart: ws,
      label: phaseMeta ? `W${phaseMeta.weekNumber}` : shortDate,
      weekNumber: phaseMeta?.weekNumber ?? null,
      phase: phaseMeta?.phase ?? null,
      plannedMeters,
      actualMeters,
      isCurrent: ws === anchorWeekStart,
      isRaceWeek: raceWeekMonday === ws,
    });
  }

  return points;
}

/**
 * Builds Monday-Sunday date rows covering the full calendar month containing `anchorDateStr`.
 */
export function getMonthCalendarWeeks(anchorDateStr: string): {
  monthLabel: string;
  monthKey: string;
  weeks: string[][];
} {
  const anchorDt = parseLocalDateNoon(anchorDateStr);
  const year = anchorDt.getFullYear();
  const monthIdx = anchorDt.getMonth();
  const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const monthLabel = anchorDt.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const firstOfMonth = `${monthKey}-01`;
  const lastDayNum = new Date(year, monthIdx + 1, 0).getDate();
  const lastOfMonth = `${monthKey}-${String(lastDayNum).padStart(2, '0')}`;

  const gridStartMonday = getWeekStartDateString(firstOfMonth);
  const gridEndMonday = getWeekStartDateString(lastOfMonth);

  const weeks: string[][] = [];
  let cursor = gridStartMonday;
  while (cursor <= gridEndMonday && weeks.length < 6) {
    const row: string[] = [];
    for (let d = 0; d < 7; d++) {
      row.push(addDaysToDateString(cursor, d));
    }
    weeks.push(row);
    cursor = addDaysToDateString(cursor, 7);
  }

  return { monthLabel, monthKey, weeks };
}

/**
 * Validates and normalizes an external `foundry-plan/v1` partner JSON payload.
 */
export function parseAndValidateFoundryPlanJson(
  rawJson: string
): { ok: true; plan: FoundryRunPlanV1 } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Check commas, quotes, or brackets.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Plan JSON must be an object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 'foundry-plan/v1') {
    return {
      ok: false,
      error: 'Unsupported schemaVersion. Expected "foundry-plan/v1".',
    };
  }

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return { ok: false, error: 'Missing plan "name".' };

  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const distance = obj.distance as RaceDistanceKey;
  if (!VALID_DISTANCES.has(distance)) {
    return {
      ok: false,
      error: 'Invalid "distance". Use "5k", "10k", "half", or "marathon".',
    };
  }

  const level: RunPlanLevel = VALID_LEVELS.has(obj.level as RunPlanLevel)
    ? (obj.level as RunPlanLevel)
    : 'base';

  const providerRaw = obj.provider as Record<string, unknown> | undefined;
  const providerName =
    providerRaw && typeof providerRaw.name === 'string'
      ? providerRaw.name.trim()
      : '';
  if (!providerRaw || !providerName) {
    return { ok: false, error: 'Missing "provider.name" for partner attribution.' };
  }

  const provider: RunPlanProvider = {
    id:
      typeof providerRaw.id === 'string' && providerRaw.id.trim()
        ? providerRaw.id.trim()
        : providerName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: providerName,
    tagline: typeof providerRaw.tagline === 'string' ? providerRaw.tagline : undefined,
    websiteUrl:
      typeof providerRaw.websiteUrl === 'string' ? providerRaw.websiteUrl : undefined,
    badgeLabel:
      typeof providerRaw.badgeLabel === 'string'
        ? providerRaw.badgeLabel
        : 'Partner Plan',
    license: typeof providerRaw.license === 'string' ? providerRaw.license : undefined,
  };

  if (!Array.isArray(obj.weeks) || obj.weeks.length === 0) {
    return { ok: false, error: 'Plan must contain at least one week in "weeks".' };
  }

  const normalizedWeeks: RunPlanWeekSpec[] = [];
  for (let wIdx = 0; wIdx < obj.weeks.length; wIdx++) {
    const rawW = obj.weeks[wIdx] as Record<string, unknown> | undefined;
    if (!rawW || !Array.isArray(rawW.days)) {
      return { ok: false, error: `Week ${wIdx + 1} is missing a "days" array.` };
    }
    const phase: RunPlanPhase = VALID_PHASES.has(rawW.phase as RunPlanPhase)
      ? (rawW.phase as RunPlanPhase)
      : 'Build';

    const days: RunPlanDaySpec[] = [];
    for (let dIdx = 0; dIdx < rawW.days.length; dIdx++) {
      const rawD = rawW.days[dIdx] as Record<string, unknown> | undefined;
      if (!rawD || typeof rawD.title !== 'string' || !rawD.title.trim()) {
        return {
          ok: false,
          error: `Week ${wIdx + 1}, day ${dIdx + 1} is missing a "title".`,
        };
      }
      const dayNum = Number(rawD.dayOfWeek);
      if (!Number.isInteger(dayNum) || dayNum < 0 || dayNum > 6) {
        return {
          ok: false,
          error: `Week ${wIdx + 1} ("${rawD.title}") has invalid dayOfWeek (must be 0=Mon..6=Sun).`,
        };
      }
      if (!Array.isArray(rawD.steps) || rawD.steps.length === 0) {
        return {
          ok: false,
          error: `Week ${wIdx + 1} ("${rawD.title}") must have at least one step in "steps".`,
        };
      }
      const runCategory: RunCategory = VALID_CATEGORIES.has(
        rawD.runCategory as RunCategory
      )
        ? (rawD.runCategory as RunCategory)
        : 'easy';
      const priority: RunPriority = VALID_PRIORITIES.has(rawD.priority as RunPriority)
        ? (rawD.priority as RunPriority)
        : runCategory === 'race'
        ? 'race'
        : runCategory === 'long_run'
        ? 'long_run'
        : runCategory === 'workout' || runCategory === 'tempo'
        ? 'key'
        : 'easy';

      days.push({
        dayOfWeek: dayNum,
        title: rawD.title.trim(),
        runCategory,
        priority,
        notes: typeof rawD.notes === 'string' ? rawD.notes : undefined,
        steps: rawD.steps as RunWorkoutNode[],
      });
    }

    normalizedWeeks.push({
      weekNumber:
        typeof rawW.weekNumber === 'number' && Number.isFinite(rawW.weekNumber)
          ? rawW.weekNumber
          : wIdx + 1,
      phase,
      focusNote: typeof rawW.focusNote === 'string' ? rawW.focusNote : undefined,
      days,
    });
  }

  const maxDaysPerWeek = normalizedWeeks.reduce(
    (max, w) => Math.max(max, w.days.length),
    1
  );

  return {
    ok: true,
    plan: {
      schemaVersion: 'foundry-plan/v1',
      id,
      name,
      distance,
      level,
      weeksCount: normalizedWeeks.length,
      daysPerWeek:
        typeof obj.daysPerWeek === 'number' && obj.daysPerWeek > 0
          ? obj.daysPerWeek
          : maxDaysPerWeek,
      peakWeeklyMiles:
        typeof obj.peakWeeklyMiles === 'number' && obj.peakWeeklyMiles > 0
          ? obj.peakWeeklyMiles
          : 20,
      summary:
        typeof obj.summary === 'string'
          ? obj.summary
          : `${normalizedWeeks.length}-week ${distance.toUpperCase()} training plan`,
      tags: Array.isArray(obj.tags) ? obj.tags.map(String) : undefined,
      provider,
      weeks: normalizedWeeks,
    },
  };
}
