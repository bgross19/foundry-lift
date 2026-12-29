import {
  compilePlannedWorkoutToGarminTrainingJson,
  type GarminTrainingWorkoutPayload,
} from '../engine/garminTraining';
import type { PlannedWorkout, RunningPaceProfile } from '../types/running';
import type { ExerciseDef, Units, Workout } from '../types/workout';

export const GARMIN_AUTO_SYNC_WINDOW_DAYS = 4;

export interface GarminWindowPushItem {
  plannedWorkoutId: string;
  scheduledDate: string;
  workoutPayload: GarminTrainingWorkoutPayload;
  syncHash: string;
  existingGarminScheduleId: string | null;
  existingGarminWorkoutId: string | null;
}

export interface GarminWindowUnscheduleItem {
  plannedWorkoutId: string;
  garminScheduleId: string | null;
  garminWorkoutId: string | null;
}

export interface GarminWindowSyncPlan {
  endDateStr: string;
  toPush: GarminWindowPushItem[];
  toUnschedule: GarminWindowUnscheduleItem[];
  batchSignature: string;
}

function fnv1aHash32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function getGarminWindowEndDate(
  todayStr: string,
  windowDays: number = GARMIN_AUTO_SYNC_WINDOW_DAYS
): string {
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + Math.max(1, windowDays) - 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function canonicalJsonStringify(value: unknown): string {
  if (value === null || value === undefined || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`)
    .join(',')}}`;
}

export function computeGarminWorkoutSyncHash(
  scheduledDate: string,
  payload: GarminTrainingWorkoutPayload
): string {
  const canonical = canonicalJsonStringify({
    scheduledDate,
    workoutName: payload.workoutName,
    description: payload.description ?? '',
    sport: payload.sport,
    segments: payload.segments,
  });
  return `g1_${fnv1aHash32(canonical)}`;
}

/**
 * Collapses duplicate `planned` strength/mobility/PT rows that share the exact same
 * `(scheduledDate, sport, strengthDayKey)`, keeping the newest row.
 * Distinct `strengthDayKey`s on the same day (e.g. Push + Legs), all endurance workouts,
 * and all completed/skipped rows are never collapsed.
 */
export function deduplicatePlannedStrengthWorkouts(
  plannedWorkouts: PlannedWorkout[]
): { kept: PlannedWorkout[]; droppedDuplicates: PlannedWorkout[] } {
  const winnerByKey = new Map<string, PlannedWorkout>();
  const droppedDuplicates: PlannedWorkout[] = [];

  const getRankTs = (pw: PlannedWorkout): { primary: number; secondary: number } => {
    const snapTs = pw.strengthSnapshot?.updatedAt
      ? Date.parse(pw.strengthSnapshot.updatedAt)
      : NaN;
    const updTs = Date.parse(pw.updatedAt) || 0;
    return {
      primary: Number.isFinite(snapTs) && snapTs > 0 ? snapTs : updTs,
      secondary: updTs,
    };
  };

  for (const pw of plannedWorkouts) {
    const dayKey = pw.strengthDayKey?.trim().toLowerCase() ?? '';
    const isStrengthFamily =
      pw.sport === 'strength' ||
      pw.sport === 'mobility' ||
      pw.sport === 'physical_therapy';
    if (pw.status !== 'planned' || !isStrengthFamily || !dayKey) {
      continue;
    }
    const key = `${pw.scheduledDate}::${pw.sport}::${dayKey}`;
    const existing = winnerByKey.get(key);
    if (!existing) {
      winnerByKey.set(key, pw);
      continue;
    }
    const curRank = getRankTs(pw);
    const winRank = getRankTs(existing);
    const curIsNewer =
      curRank.primary > winRank.primary ||
      (curRank.primary === winRank.primary && curRank.secondary > winRank.secondary);
    if (curIsNewer) {
      droppedDuplicates.push(existing);
      winnerByKey.set(key, pw);
    } else {
      droppedDuplicates.push(pw);
    }
  }

  if (droppedDuplicates.length === 0) {
    return { kept: plannedWorkouts, droppedDuplicates };
  }
  const droppedIds = new Set(droppedDuplicates.map((d) => d.id));
  return {
    kept: plannedWorkouts.filter((pw) => !droppedIds.has(pw.id)),
    droppedDuplicates,
  };
}

export function isRestPlaceholderEnduranceWorkout(pw: PlannedWorkout): boolean {
  if (pw.sport !== 'run' && pw.sport !== 'bike') return false;
  const title = (pw.title ?? '').trim();
  if (!/^(off|rest|rest\s+day|none)$/i.test(title)) return false;
  if (pw.steps && pw.steps.length > 0) return false;
  if (pw.estimatedDistanceMeters && pw.estimatedDistanceMeters > 0) return false;
  if (pw.estimatedDurationSec && pw.estimatedDurationSec > 0) return false;
  return true;
}

export function isEligibleForGarminAutoSync(
  pw: PlannedWorkout,
  fallbackStrengthSnapshots?: Record<string, Workout>
): boolean {
  if (pw.status !== 'planned') return false;
  if (pw.sport === 'run' || pw.sport === 'bike') {
    return !isRestPlaceholderEnduranceWorkout(pw);
  }
  if (pw.sport === 'strength') {
    const snap = pw.strengthSnapshot ?? fallbackStrengthSnapshots?.[pw.id];
    return Boolean(snap?.exercises?.length);
  }
  return false;
}

export function planGarminWindowSync(params: {
  plannedWorkouts: PlannedWorkout[];
  todayStr: string;
  windowDays?: number;
  paceProfile?: RunningPaceProfile | null;
  cyclingFtpWatts?: number | null;
  units?: Units;
  exerciseMap?: Record<string, ExerciseDef>;
  fallbackStrengthSnapshots?: Record<string, Workout>;
}): GarminWindowSyncPlan {
  const {
    plannedWorkouts,
    todayStr,
    windowDays = GARMIN_AUTO_SYNC_WINDOW_DAYS,
    paceProfile = null,
    cyclingFtpWatts = null,
    units = 'lbs',
    exerciseMap,
    fallbackStrengthSnapshots,
  } = params;

  const endDateStr = getGarminWindowEndDate(todayStr, windowDays);
  const toPush: GarminWindowPushItem[] = [];
  const toUnschedule: GarminWindowUnscheduleItem[] = [];
  const { kept, droppedDuplicates } = deduplicatePlannedStrengthWorkouts(plannedWorkouts);

  for (const dup of droppedDuplicates) {
    if (dup.garminWorkoutId || dup.garminScheduleId) {
      toUnschedule.push({
        plannedWorkoutId: dup.id,
        garminScheduleId: dup.garminScheduleId ?? null,
        garminWorkoutId: dup.garminWorkoutId ?? null,
      });
    }
  }

  for (const pw of kept) {
    const isSyncedOnGarmin = Boolean(pw.garminWorkoutId || pw.garminScheduleId);

    // Keep past (< todayStr) and completed workouts untouched on Garmin history/calendar.
    if (
      isSyncedOnGarmin &&
      (pw.status === 'skipped' ||
        pw.scheduledDate > endDateStr ||
        isRestPlaceholderEnduranceWorkout(pw))
    ) {
      toUnschedule.push({
        plannedWorkoutId: pw.id,
        garminScheduleId: pw.garminScheduleId ?? null,
        garminWorkoutId: pw.garminWorkoutId ?? null,
      });
      continue;
    }

    if (
      !isEligibleForGarminAutoSync(pw, fallbackStrengthSnapshots) ||
      pw.scheduledDate < todayStr ||
      pw.scheduledDate > endDateStr
    ) {
      continue;
    }

    const workoutPayload = compilePlannedWorkoutToGarminTrainingJson(pw, {
      paceProfile,
      cyclingFtpWatts,
      units,
      exerciseMap,
      fallbackStrengthSnapshot: fallbackStrengthSnapshots?.[pw.id] ?? null,
    });
    const syncHash = computeGarminWorkoutSyncHash(pw.scheduledDate, workoutPayload);

    if (!isSyncedOnGarmin || pw.garminSyncedHash !== syncHash) {
      toPush.push({
        plannedWorkoutId: pw.id,
        scheduledDate: pw.scheduledDate,
        workoutPayload,
        syncHash,
        existingGarminScheduleId: pw.garminScheduleId ?? null,
        existingGarminWorkoutId: pw.garminWorkoutId ?? null,
      });
    }
  }

  const batchSignature =
    toPush.length === 0 && toUnschedule.length === 0
      ? ''
      : [
          ...toPush.map((p) => `P:${p.plannedWorkoutId}:${p.syncHash}`),
          ...toUnschedule.map(
            (u) => `U:${u.plannedWorkoutId}:${u.garminScheduleId ?? ''}:${u.garminWorkoutId ?? ''}`
          ),
        ]
          .sort()
          .join('|');

  return { endDateStr, toPush, toUnschedule, batchSignature };
}
