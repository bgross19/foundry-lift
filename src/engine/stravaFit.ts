import { Encoder, Profile } from '@garmin/fitsdk';
import type {
  ActivityMesg,
  EventMesg,
  ExerciseTitleMesg,
  FileIdMesg,
  LapMesg,
  SessionMesg,
  SetMesg,
} from '@garmin/fitsdk';
import type { ExerciseDef, Units, Workout, WorkoutSet } from '../types/workout';
import { resolveFitExercise } from './stravaFitMapping';
import type { FitExerciseMapping } from './stravaFitMapping';

const FIT_EPOCH_UNIX_SEC = 631065600; // 1989-12-31T00:00:00Z in Unix seconds
const LBS_TO_KG = 0.45359237;

interface ScheduledWorkingSet {
  exerciseId: string;
  exerciseName: string;
  mapping: FitExerciseMapping;
  set: WorkoutSet;
  titleIndex: number;
  startSec: number;
  endSec: number;
  durationSec: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundToFitWeightKg(weight: number, units: Units): number {
  const kg = units === 'lbs' ? weight * LBS_TO_KG : weight;
  // FIT SET weight uses scale=16 (1/16 kg = 0.0625 kg resolution)
  return Math.round(kg * 16) / 16;
}

function buildScheduledSets(
  workout: Workout,
  exerciseMap: Record<string, ExerciseDef>
): {
  startSec: number;
  endSec: number;
  elapsedSec: number;
  titles: Array<{ titleIndex: number; name: string; mapping: FitExerciseMapping }>;
  sets: ScheduledWorkingSet[];
} | null {
  const rawItems: Array<{
    exerciseId: string;
    exerciseName: string;
    mapping: FitExerciseMapping;
    set: WorkoutSet;
    titleIndex: number;
  }> = [];

  const titleIndexByKey = new Map<string, number>();
  const titles: Array<{ titleIndex: number; name: string; mapping: FitExerciseMapping }> = [];

  const sortedExercises = [...workout.exercises].sort((a, b) => a.orderIndex - b.orderIndex);
  for (const ex of sortedExercises) {
    const def = exerciseMap[ex.exerciseId];
    const exerciseName = (def?.name ?? ex.exerciseId).slice(0, 63);
    const mapping = resolveFitExercise(def, ex.exerciseId);
    const titleKey = `${mapping.category}:${mapping.categorySubtype}:${exerciseName}`;

    const workingSets = ex.sets
      .filter((s) => !s.isWarmup && s.completed)
      .sort((a, b) => a.setIndex - b.setIndex);

    if (workingSets.length === 0) continue;

    let titleIndex = titleIndexByKey.get(titleKey);
    if (titleIndex === undefined) {
      titleIndex = titles.length;
      titleIndexByKey.set(titleKey, titleIndex);
      titles.push({ titleIndex, name: exerciseName, mapping });
    }

    for (const set of workingSets) {
      rawItems.push({
        exerciseId: ex.exerciseId,
        exerciseName,
        mapping,
        set,
        titleIndex,
      });
    }
  }

  if (rawItems.length === 0) {
    return null;
  }

  const parsedStartMs = Date.parse(workout.startedAt);
  const startMs = Number.isFinite(parsedStartMs) ? parsedStartMs : Date.now() - 1800_000;
  const startSec = Math.floor(startMs / 1000);

  const requestedElapsed = Math.max(60, Math.round(workout.durationSec || 1800));
  const parsedEndMs = workout.completedAt ? Date.parse(workout.completedAt) : NaN;
  const rawEndSec = Number.isFinite(parsedEndMs)
    ? Math.floor(parsedEndMs / 1000)
    : startSec + requestedElapsed;

  // Ensure enough 1-second FIT ticks for every set to have strictly monotonic start/end timestamps
  const minRequiredSpan = Math.max(60, rawItems.length * 2 + 2);
  const endSec = Math.max(startSec + minRequiredSpan, rawEndSec);
  const elapsedSec = endSec - startSec;

  const totalCount = rawItems.length;
  let prevEndSec = startSec;
  const sets: ScheduledWorkingSet[] = rawItems.map((item, idx) => {
    const remainingReserve = (totalCount - 1 - idx) * 2;
    const maxAllowedEnd = endSec - remainingReserve;
    const minAllowedEnd = prevEndSec + 2;

    const evenEndSec = startSec + Math.floor(((idx + 1) * elapsedSec) / totalCount);
    const parsedCompMs = item.set.completedAt ? Date.parse(item.set.completedAt) : NaN;
    const rawCompSec = Number.isFinite(parsedCompMs) ? Math.floor(parsedCompMs / 1000) : NaN;

    let setEndSec: number;
    if (
      Number.isFinite(rawCompSec) &&
      rawCompSec >= minAllowedEnd &&
      rawCompSec <= maxAllowedEnd
    ) {
      setEndSec = rawCompSec;
    } else {
      setEndSec = clamp(evenEndSec, minAllowedEnd, maxAllowedEnd);
    }

    const reps = Math.max(1, Math.round(item.set.reps || 1));
    const estDurSec = item.mapping.isTimed
      ? clamp(reps, 5, 300)
      : clamp(reps * 3, 10, 90);

    const setStartSec = Math.max(prevEndSec + 1, setEndSec - estDurSec);
    prevEndSec = setEndSec;

    return {
      ...item,
      startSec: setStartSec,
      endSec: setEndSec,
      durationSec: item.mapping.isTimed ? Math.max(5, reps) : setEndSec - setStartSec,
    };
  });

  return {
    startSec,
    endSec,
    elapsedSec,
    titles,
    sets,
  };
}

/**
 * Encodes a completed Foundry workout into a binary Garmin/ANT+ FIT activity file
 * containing native SET messages for structured Strava strength workouts.
 * Returns null if the workout has zero completed working sets.
 */
export function encodeWorkoutToFitBytes(
  workout: Workout,
  exerciseMap: Record<string, ExerciseDef>,
  units: Units
): Uint8Array | null {
  const scheduled = buildScheduledSets(workout, exerciseMap);
  if (!scheduled) return null;

  const { startSec, endSec, elapsedSec, titles, sets } = scheduled;
  const startDate = new Date(startSec * 1000);
  const endDate = new Date(endSec * 1000);

  const encoder = new Encoder();

  const fileIdMesg: FileIdMesg = {
    type: 'activity',
    manufacturer: 'development',
    product: 1,
    serialNumber: 1001,
    timeCreated: startDate,
  };
  encoder.onMesg(Profile.MesgNum.FILE_ID, fileIdMesg);

  const startEvent: EventMesg = {
    timestamp: startDate,
    event: 'timer',
    eventType: 'start',
  };
  encoder.onMesg(Profile.MesgNum.EVENT, startEvent);

  for (const title of titles) {
    const titleMesg: ExerciseTitleMesg = {
      messageIndex: title.titleIndex,
      exerciseCategory: title.mapping.category,
      exerciseName: title.mapping.categorySubtype,
      wktStepName: title.name,
    };
    encoder.onMesg(Profile.MesgNum.EXERCISE_TITLE, titleMesg);
  }

  sets.forEach((entry, idx) => {
    const setMesg: SetMesg = {
      messageIndex: idx,
      timestamp: new Date(entry.endSec * 1000),
      startTime: new Date(entry.startSec * 1000),
      duration: entry.durationSec,
      setType: 'active',
      category: [entry.mapping.category],
      categorySubtype: [entry.mapping.categorySubtype],
      repetitions: entry.mapping.isTimed
        ? 1
        : Math.max(1, Math.round(entry.set.reps || 1)),
      wktStepIndex: entry.titleIndex,
    };

    if (entry.set.weight > 0) {
      setMesg.weight = roundToFitWeightKg(entry.set.weight, units);
      setMesg.weightDisplayUnit = units === 'lbs' ? 'pound' : 'kilogram';
    }

    encoder.onMesg(Profile.MesgNum.SET, setMesg);
  });

  const stopEvent: EventMesg = {
    timestamp: endDate,
    event: 'timer',
    eventType: 'stopAll',
  };
  encoder.onMesg(Profile.MesgNum.EVENT, stopEvent);

  const isMobility =
    workout.dayKey === 'mobility' || workout.dayKey === 'physical_therapy';
  const fitSubSport = isMobility ? 'flexibilityTraining' : 'strengthTraining';

  const lapMesg: LapMesg = {
    messageIndex: 0,
    timestamp: endDate,
    startTime: startDate,
    totalElapsedTime: elapsedSec,
    totalTimerTime: elapsedSec,
    sport: 'training',
    subSport: fitSubSport,
    event: 'lap',
    eventType: 'stop',
  };
  encoder.onMesg(Profile.MesgNum.LAP, lapMesg);

  const sessionMesg: SessionMesg = {
    messageIndex: 0,
    timestamp: endDate,
    startTime: startDate,
    totalElapsedTime: elapsedSec,
    totalTimerTime: elapsedSec,
    sport: 'training',
    subSport: fitSubSport,
    event: 'session',
    eventType: 'stop',
    firstLapIndex: 0,
    numLaps: 1,
  };
  encoder.onMesg(Profile.MesgNum.SESSION, sessionMesg);

  const tzOffsetSec = -endDate.getTimezoneOffset() * 60;
  const localTimestamp = endSec - FIT_EPOCH_UNIX_SEC + tzOffsetSec;

  const activityMesg: ActivityMesg = {
    timestamp: endDate,
    totalTimerTime: elapsedSec,
    numSessions: 1,
    type: 'manual',
    event: 'activity',
    eventType: 'stop',
    localTimestamp,
  };
  encoder.onMesg(Profile.MesgNum.ACTIVITY, activityMesg);

  return encoder.close();
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Encodes a completed Foundry workout to Base64 FIT binary string for Edge Function upload.
 * Returns null if the workout has zero completed working sets.
 */
export function encodeWorkoutToFitBase64(
  workout: Workout,
  exerciseMap: Record<string, ExerciseDef>,
  units: Units
): string | null {
  const bytes = encodeWorkoutToFitBytes(workout, exerciseMap, units);
  if (!bytes) return null;
  return uint8ArrayToBase64(bytes);
}
