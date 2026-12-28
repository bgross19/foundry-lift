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

export function computeGarminWorkoutSyncHash(
  scheduledDate: string,
  payload: GarminTrainingWorkoutPayload
): string {
  const canonical = JSON.stringify({
    scheduledDate,
    workoutName: payload.workoutName,
    description: payload.description ?? '',
    sport: payload.sport,
    segments: payload.segments,
  });
  return `g1_${fnv1aHash32(canonical)}`;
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

  for (const pw of plannedWorkouts) {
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
