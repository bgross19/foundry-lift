import { Profile } from '@garmin/fitsdk';
import { buildExerciseMap } from '../data/exercises';
import { resolveLeafStepPowerWatts } from '../lib/enduranceSports';
import type {
  PlannedWorkout,
  RunLeafStep,
  RunningPaceProfile,
  RunStepIntensity,
} from '../types/running';
import type { ExerciseDef, Units, Workout, WorkoutSet } from '../types/workout';
import {
  PACE_ZONE_META,
  resolveLeafStepPaceBounds,
  stepDistanceToMeters,
} from './runningZones';
import { FIT_EXERCISE_CATEGORY, resolveFitExercise } from './stravaFitMapping';

export type GarminIntensity =
  | 'WARMUP'
  | 'ACTIVE'
  | 'RECOVERY'
  | 'REST'
  | 'COOLDOWN';

export type GarminDurationType = 'DISTANCE' | 'TIME' | 'REPS' | 'OPEN';

export type GarminTargetType = 'PACE' | 'POWER' | 'HEART_RATE' | 'OPEN';

export type GarminWeightDisplayUnit = 'POUND' | 'KILOGRAM';

export interface GarminWorkoutStepItem {
  type: 'WorkoutStep';
  stepOrder: number;
  intensity: GarminIntensity;
  description?: string;
  durationType: GarminDurationType;
  durationValue?: number;
  targetType: GarminTargetType;
  targetValue?: number; // HR zone (1..5) or Power zone (1..7)
  targetValueLow?: number; // Speed in m/s (slower pace), watts low, or bpm low
  targetValueHigh?: number; // Speed in m/s (faster pace), watts high, or bpm high
  exerciseCategory?: string;
  exerciseName?: string;
  weightValue?: number; // Always kilograms per Garmin Training API v2 spec
  weightDisplayUnit?: GarminWeightDisplayUnit;
}

export interface GarminRepeatStepItem {
  type: 'WorkoutRepeatStep';
  stepOrder: number;
  repeatType: 'REPEAT_UNTIL_STEPS_CMPLT';
  repeatValue: number;
  steps: GarminWorkoutStepItem[];
}

export type GarminWorkoutStep = GarminWorkoutStepItem | GarminRepeatStepItem;

export type GarminSportType = 'RUNNING' | 'CYCLING' | 'STRENGTH_TRAINING';

export interface GarminTrainingWorkoutPayload {
  workoutName: string;
  description?: string;
  sport: GarminSportType;
  workoutProvider: 'Foundry';
  workoutSourceId: 'Foundry';
  segments: Array<{
    segmentOrder: 1;
    sport: GarminSportType;
    steps: GarminWorkoutStep[];
  }>;
}

const LBS_TO_KG = 0.45359237;

function toScreamingSnakeCase(camel: string): string {
  return camel
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toUpperCase();
}

export function resolveGarminStrengthExerciseStrings(
  def?: ExerciseDef,
  fallbackId?: string
): { exerciseCategory: string; exerciseName?: string; isTimed: boolean } {
  const mapping = resolveFitExercise(def, fallbackId);
  const catTable = (
    Profile.types as unknown as Record<string, Record<string, string>>
  ).exerciseCategory;
  const catCamel = catTable?.[String(mapping.category)];
  if (!catCamel || mapping.category === FIT_EXERCISE_CATEGORY.unknown) {
    return { exerciseCategory: 'TOTAL_BODY', isTimed: Boolean(mapping.isTimed) };
  }
  const subTable = (
    Profile.types as unknown as Record<string, Record<string, string>>
  )[`${catCamel}ExerciseName`];
  const subCamel = subTable?.[String(mapping.categorySubtype)];
  return {
    exerciseCategory: toScreamingSnakeCase(catCamel),
    ...(subCamel ? { exerciseName: toScreamingSnakeCase(subCamel) } : {}),
    isTimed: Boolean(mapping.isTimed),
  };
}

function mapGarminIntensity(intensity: RunStepIntensity): GarminIntensity {
  if (intensity === 'warmup') return 'WARMUP';
  if (intensity === 'recovery') return 'RECOVERY';
  if (intensity === 'rest') return 'REST';
  if (intensity === 'cooldown') return 'COOLDOWN';
  return 'ACTIVE';
}

function buildGarminWorkoutStep(
  leaf: RunLeafStep,
  stepOrder: number,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): GarminWorkoutStepItem {
  const step: GarminWorkoutStepItem = {
    type: 'WorkoutStep',
    stepOrder,
    intensity: mapGarminIntensity(leaf.intensity),
    durationType: 'OPEN',
    targetType: 'OPEN',
  };

  if (leaf.durationType === 'distance') {
    step.durationType = 'DISTANCE';
    step.durationValue = Math.max(
      1,
      Math.round(stepDistanceToMeters(leaf.durationValue ?? 1, leaf.durationUnit ?? 'mi'))
    );
  } else if (leaf.durationType === 'time') {
    step.durationType = 'TIME';
    step.durationValue = Math.max(1, Math.round(leaf.durationValue ?? 60));
  }

  const descParts: string[] = [];
  if (leaf.label?.trim()) descParts.push(leaf.label.trim());

  const powerWatts = resolveLeafStepPowerWatts(leaf, cyclingFtpWatts);
  const bounds = resolveLeafStepPaceBounds(leaf, paceProfile);
  if (powerWatts) {
    step.targetType = 'POWER';
    step.targetValueLow = powerWatts.lowWatts;
    step.targetValueHigh = powerWatts.highWatts;
  } else if (leaf.target.type === 'power_zone' && leaf.target.powerZone) {
    step.targetType = 'POWER';
    step.targetValue = Math.max(1, Math.min(7, Math.round(leaf.target.powerZone)));
  } else if (
    bounds &&
    bounds.fastSecPerKm > 0 &&
    bounds.slowSecPerKm > 0 &&
    leaf.intensity !== 'recovery' &&
    leaf.intensity !== 'rest'
  ) {
    const lowMps = Number((1000 / Math.max(bounds.fastSecPerKm, bounds.slowSecPerKm)).toFixed(3));
    const highMps = Number((1000 / Math.min(bounds.fastSecPerKm, bounds.slowSecPerKm)).toFixed(3));
    step.targetType = 'PACE';
    step.targetValueLow = lowMps;
    step.targetValueHigh = highMps;
  } else if (leaf.target.type === 'hr_zone' && leaf.target.hrZone) {
    step.targetType = 'HEART_RATE';
    step.targetValue = Math.max(1, Math.min(5, Math.round(leaf.target.hrZone)));
  } else if (leaf.target.type === 'hr_range' && leaf.target.hrLowBpm && leaf.target.hrHighBpm) {
    step.targetType = 'HEART_RATE';
    step.targetValueLow = Math.min(leaf.target.hrLowBpm, leaf.target.hrHighBpm);
    step.targetValueHigh = Math.max(leaf.target.hrLowBpm, leaf.target.hrHighBpm);
  } else if (leaf.target.type === 'pace_zone' && leaf.target.paceZone) {
    descParts.push(`${PACE_ZONE_META[leaf.target.paceZone].shortLabel} pace`);
  } else if (leaf.target.type === 'rpe' && (leaf.target.rpeMin || leaf.target.rpeMax)) {
    const low = leaf.target.rpeMin ?? leaf.target.rpeMax ?? 5;
    const high = leaf.target.rpeMax ?? low;
    descParts.push(low === high ? `RPE ${low}/10` : `RPE ${low}-${high}/10`);
  }

  if (descParts.length > 0) {
    step.description = descParts.join(' · ');
  }

  return step;
}

/**
 * Compiles a canonical Foundry running or cycling workout into Garmin's official
 * Partner Training API v2 JSON payload (`WorkoutStep` / `WorkoutRepeatStep`).
 */
export function compilePlannedRunToGarminTrainingJson(
  workout: PlannedWorkout,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): GarminTrainingWorkoutPayload {
  const isBike = workout.sport === 'bike';
  const garminSport: GarminSportType = isBike ? 'CYCLING' : 'RUNNING';
  const nodes = workout.steps ?? [];
  const steps: GarminWorkoutStep[] = [];
  let order = 1;

  for (const node of nodes) {
    if (node.kind === 'step') {
      steps.push(buildGarminWorkoutStep(node, order++, paceProfile, cyclingFtpWatts));
      continue;
    }
    if (node.steps.length === 0) continue;
    let innerOrder = 1;
    steps.push({
      type: 'WorkoutRepeatStep',
      stepOrder: order++,
      repeatType: 'REPEAT_UNTIL_STEPS_CMPLT',
      repeatValue: Math.max(2, Math.round(node.repeatCount || 2)),
      steps: node.steps.map((child) =>
        buildGarminWorkoutStep(child, innerOrder++, paceProfile, cyclingFtpWatts)
      ),
    });
  }

  if (steps.length === 0) {
    const fallback: GarminWorkoutStepItem = {
      type: 'WorkoutStep',
      stepOrder: 1,
      intensity: 'ACTIVE',
      description: (workout.title || (isBike ? 'Foundry Ride' : 'Foundry Run')).slice(0, 63),
      durationType: 'OPEN',
      targetType: 'OPEN',
    };
    if (workout.estimatedDistanceMeters && workout.estimatedDistanceMeters > 0) {
      fallback.durationType = 'DISTANCE';
      fallback.durationValue = Math.max(1, Math.round(workout.estimatedDistanceMeters));
    } else if (workout.estimatedDurationSec && workout.estimatedDurationSec > 0) {
      fallback.durationType = 'TIME';
      fallback.durationValue = Math.max(1, Math.round(workout.estimatedDurationSec));
    }
    steps.push(fallback);
  }

  return {
    workoutName: (workout.title || (isBike ? 'Foundry Ride' : 'Foundry Run')).slice(0, 63),
    description: workout.notes?.trim() || undefined,
    sport: garminSport,
    workoutProvider: 'Foundry',
    workoutSourceId: 'Foundry',
    segments: [
      {
        segmentOrder: 1,
        sport: garminSport,
        steps,
      },
    ],
  };
}

function buildStrengthSetStep(
  set: WorkoutSet,
  stepOrder: number,
  intensity: 'WARMUP' | 'ACTIVE',
  label: string,
  exMeta: { exerciseCategory: string; exerciseName?: string; isTimed: boolean },
  fallbackReps: number,
  units: Units
): GarminWorkoutStepItem {
  const rawCount = Math.max(1, Math.round(set.reps || fallbackReps || 8));
  const durationType: GarminDurationType = exMeta.isTimed ? 'TIME' : 'REPS';
  const durationValue = exMeta.isTimed ? Math.max(5, rawCount) : rawCount;
  const rawWeight = Number(set.weight ?? 0);
  const weightKg =
    rawWeight > 0
      ? Number((units === 'lbs' ? rawWeight * LBS_TO_KG : rawWeight).toFixed(2))
      : undefined;
  const weightLabel = rawWeight > 0 ? ` @ ${rawWeight} ${units}` : '';
  const repLabel = exMeta.isTimed ? `${durationValue}s` : `${durationValue} reps`;

  return {
    type: 'WorkoutStep',
    stepOrder,
    intensity,
    description: `${label} · ${repLabel}${weightLabel}`.slice(0, 120),
    durationType,
    durationValue,
    targetType: 'OPEN',
    exerciseCategory: exMeta.exerciseCategory,
    ...(exMeta.exerciseName ? { exerciseName: exMeta.exerciseName } : {}),
    ...(weightKg
      ? {
          weightValue: weightKg,
          weightDisplayUnit: units === 'lbs' ? 'POUND' : 'KILOGRAM',
        }
      : {}),
  };
}

function buildStrengthRestStep(
  stepOrder: number,
  restSec: number,
  label: string
): GarminWorkoutStepItem {
  return {
    type: 'WorkoutStep',
    stepOrder,
    intensity: 'REST',
    description: `Rest · ${label}`.slice(0, 120),
    durationType: 'TIME',
    durationValue: Math.max(15, Math.round(restSec)),
    targetType: 'OPEN',
  };
}

/**
 * Compiles a Foundry strength workout into Garmin's official Partner Training API v2
 * `STRENGTH_TRAINING` workout payload with native exercise enums, weights (kg + display unit),
 * and rest timers.
 */
export function compileStrengthWorkoutToGarminTrainingJson(
  workout: Workout,
  options?: {
    units?: Units;
    exerciseMap?: Record<string, ExerciseDef>;
    titleOverride?: string;
    notesOverride?: string;
  }
): GarminTrainingWorkoutPayload {
  const units: Units = options?.units ?? 'lbs';
  const exerciseMap = options?.exerciseMap ?? buildExerciseMap();
  const sortedExercises = [...workout.exercises].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );
  const steps: GarminWorkoutStep[] = [];
  let order = 1;

  for (const ex of sortedExercises) {
    const def = exerciseMap[ex.exerciseId];
    const label = (def?.name ?? ex.exerciseId).trim();
    const exMeta = resolveGarminStrengthExerciseStrings(def, ex.exerciseId);
    const fallbackReps = ex.targetRepMax || ex.targetRepMin || 8;
    const workingRestSec = Math.max(30, Math.round(ex.restSec || 90));
    const sortedSets = [...ex.sets].sort((a, b) => a.setIndex - b.setIndex);
    const warmupSets = sortedSets.filter((s) => s.isWarmup);
    const workingSets = sortedSets.filter((s) => !s.isWarmup);

    for (const ws of warmupSets) {
      steps.push(
        buildStrengthSetStep(ws, order++, 'WARMUP', `${label} (Warmup)`, exMeta, fallbackReps, units)
      );
      steps.push(buildStrengthRestStep(order++, 45, label));
    }

    if (workingSets.length >= 2) {
      const first = workingSets[0];
      const allSame = workingSets.every(
        (s) =>
          Math.round(s.reps || fallbackReps || 8) ===
            Math.round(first.reps || fallbackReps || 8) &&
          Number(s.weight ?? 0) === Number(first.weight ?? 0)
      );
      if (allSame) {
        steps.push({
          type: 'WorkoutRepeatStep',
          stepOrder: order++,
          repeatType: 'REPEAT_UNTIL_STEPS_CMPLT',
          repeatValue: workingSets.length,
          steps: [
            buildStrengthSetStep(first, 1, 'ACTIVE', label, exMeta, fallbackReps, units),
            buildStrengthRestStep(2, workingRestSec, label),
          ],
        });
        continue;
      }
    }

    for (const s of workingSets) {
      steps.push(
        buildStrengthSetStep(s, order++, 'ACTIVE', label, exMeta, fallbackReps, units)
      );
      steps.push(buildStrengthRestStep(order++, workingRestSec, label));
    }
  }

  const title = (options?.titleOverride || workout.title || 'Foundry Lift').slice(0, 63);
  if (steps.length === 0) {
    steps.push({
      type: 'WorkoutStep',
      stepOrder: 1,
      intensity: 'ACTIVE',
      description: title,
      durationType: 'OPEN',
      targetType: 'OPEN',
      exerciseCategory: 'TOTAL_BODY',
    });
  }

  const notes = (options?.notesOverride ?? workout.notes)?.trim();
  return {
    workoutName: title,
    ...(notes ? { description: notes } : {}),
    sport: 'STRENGTH_TRAINING',
    workoutProvider: 'Foundry',
    workoutSourceId: 'Foundry',
    segments: [
      {
        segmentOrder: 1,
        sport: 'STRENGTH_TRAINING',
        steps,
      },
    ],
  };
}

/**
 * Unified dispatcher compiling either endurance (`run`/`bike`) or `strength` planned workouts
 * into Garmin Partner Training API v2 JSON.
 */
export function compilePlannedWorkoutToGarminTrainingJson(
  workout: PlannedWorkout,
  options?: {
    paceProfile?: RunningPaceProfile | null;
    cyclingFtpWatts?: number | null;
    units?: Units;
    exerciseMap?: Record<string, ExerciseDef>;
    fallbackStrengthSnapshot?: Workout | null;
  }
): GarminTrainingWorkoutPayload {
  const snapshot = workout.strengthSnapshot ?? options?.fallbackStrengthSnapshot ?? null;
  if (workout.sport === 'strength' && snapshot) {
    return compileStrengthWorkoutToGarminTrainingJson(snapshot, {
      units: options?.units,
      exerciseMap: options?.exerciseMap,
      titleOverride: workout.title,
      notesOverride: workout.notes,
    });
  }
  return compilePlannedRunToGarminTrainingJson(
    workout,
    options?.paceProfile,
    options?.cyclingFtpWatts
  );
}
