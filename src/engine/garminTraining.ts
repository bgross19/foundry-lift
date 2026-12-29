import { buildExerciseMap } from '../data/exercises';
import { FIT_CATEGORY_NAMES, FIT_SUBTYPE_NAMES } from './garminFitExerciseNames';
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
const SUPERSET_TRANSITION_REST_SEC = 15;

export function stripFoundryTitlePrefix(rawTitle: string): string {
  return String(rawTitle ?? '')
    .replace(/^\s*foundry\s*[:·\-—]\s*/i, '')
    .trim();
}

export function formatFoundryBrandedWorkoutName(
  rawTitle: string,
  fallback = 'Workout',
  maxLen = 63
): string {
  const trimmed = String(rawTitle ?? '').trim();
  if (/^\s*foundry\b/i.test(trimmed)) {
    return trimmed.slice(0, maxLen);
  }
  const clean = stripFoundryTitlePrefix(trimmed) || fallback;
  return `Foundry: ${clean}`.slice(0, maxLen);
}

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
  const catCamel = FIT_CATEGORY_NAMES[mapping.category];
  if (!catCamel || mapping.category === FIT_EXERCISE_CATEGORY.unknown) {
    return { exerciseCategory: 'TOTAL_BODY', isTimed: Boolean(mapping.isTimed) };
  }
  const subTable = FIT_SUBTYPE_NAMES[catCamel];
  const subCamel = subTable?.[mapping.categorySubtype];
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

  const rawTitle = (workout.title || (isBike ? 'Ride' : 'Run')).trim();
  return {
    workoutName: formatFoundryBrandedWorkoutName(rawTitle, isBike ? 'Ride' : 'Run', 63),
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

  const prepareMember = (ex: typeof sortedExercises[number]) => {
    const def = exerciseMap[ex.exerciseId];
    const label = (def?.name ?? ex.exerciseId).trim();
    const exMeta = resolveGarminStrengthExerciseStrings(def, ex.exerciseId);
    const fallbackReps = ex.targetRepMax || ex.targetRepMin || 8;
    const workingRestSec = Math.max(30, Math.round(ex.restSec || 90));
    const sortedSets = [...ex.sets].sort((a, b) => a.setIndex - b.setIndex);
    return {
      ex,
      label,
      exMeta,
      fallbackReps,
      workingRestSec,
      warmupSets: sortedSets.filter((s) => s.isWarmup),
      workingSets: sortedSets.filter((s) => !s.isWarmup),
    };
  };

  const emitSingleMemberWorkingSets = (m: ReturnType<typeof prepareMember>) => {
    if (m.workingSets.length >= 2) {
      const first = m.workingSets[0];
      const allSame = m.workingSets.every(
        (s) =>
          Math.round(s.reps || m.fallbackReps || 8) ===
            Math.round(first.reps || m.fallbackReps || 8) &&
          Number(s.weight ?? 0) === Number(first.weight ?? 0)
      );
      if (allSame) {
        steps.push({
          type: 'WorkoutRepeatStep',
          stepOrder: order++,
          repeatType: 'REPEAT_UNTIL_STEPS_CMPLT',
          repeatValue: m.workingSets.length,
          steps: [
            buildStrengthSetStep(first, 1, 'ACTIVE', m.label, m.exMeta, m.fallbackReps, units),
            buildStrengthRestStep(2, m.workingRestSec, m.label),
          ],
        });
        return;
      }
    }
    for (const s of m.workingSets) {
      steps.push(
        buildStrengthSetStep(s, order++, 'ACTIVE', m.label, m.exMeta, m.fallbackReps, units)
      );
      steps.push(buildStrengthRestStep(order++, m.workingRestSec, m.label));
    }
  };

  // Group contiguous exercises sharing the same non-empty supersetGroup
  let idx = 0;
  while (idx < sortedExercises.length) {
    const groupLabel = sortedExercises[idx].supersetGroup?.trim() || '';
    const groupItems = [sortedExercises[idx]];
    if (groupLabel) {
      let nextIdx = idx + 1;
      while (
        nextIdx < sortedExercises.length &&
        (sortedExercises[nextIdx].supersetGroup?.trim() || '') === groupLabel
      ) {
        groupItems.push(sortedExercises[nextIdx]);
        nextIdx += 1;
      }
    }
    idx += groupItems.length;

    const members = groupItems.map(prepareMember);

    // Emit any warmups before working sets
    for (const m of members) {
      for (const ws of m.warmupSets) {
        steps.push(
          buildStrengthSetStep(ws, order++, 'WARMUP', `${m.label} (Warmup)`, m.exMeta, m.fallbackReps, units)
        );
        steps.push(buildStrengthRestStep(order++, 45, m.label));
      }
    }

    const activeMembers = members.filter((m) => m.workingSets.length > 0);
    if (activeMembers.length === 0) continue;

    if (!groupLabel || activeMembers.length === 1) {
      for (const m of activeMembers) {
        emitSingleMemberWorkingSets(m);
      }
      continue;
    }

    const roundRestSec = Math.max(...activeMembers.map((m) => m.workingRestSec));
    const maxSets = Math.max(...activeMembers.map((m) => m.workingSets.length));
    const allSameCount = activeMembers.every((m) => m.workingSets.length === maxSets);
    const allUniform =
      allSameCount &&
      maxSets >= 2 &&
      activeMembers.every((m) => {
        const first = m.workingSets[0];
        return m.workingSets.every(
          (s) =>
            Math.round(s.reps || m.fallbackReps || 8) ===
              Math.round(first.reps || m.fallbackReps || 8) &&
            Number(s.weight ?? 0) === Number(first.weight ?? 0)
        );
      });

    if (allUniform) {
      let innerOrder = 1;
      const innerSteps: GarminWorkoutStepItem[] = [];
      activeMembers.forEach((m, mIdx) => {
        innerSteps.push(
          buildStrengthSetStep(
            m.workingSets[0],
            innerOrder++,
            'ACTIVE',
            `[SS ${groupLabel}${mIdx + 1}] ${m.label}`,
            m.exMeta,
            m.fallbackReps,
            units
          )
        );
        if (mIdx < activeMembers.length - 1) {
          const nextMember = activeMembers[mIdx + 1];
          innerSteps.push({
            type: 'WorkoutStep',
            stepOrder: innerOrder++,
            intensity: 'REST',
            description: `Switch -> ${nextMember.label} (SS ${groupLabel}${mIdx + 2})`.slice(0, 120),
            durationType: 'TIME',
            durationValue: SUPERSET_TRANSITION_REST_SEC,
            targetType: 'OPEN',
          });
        } else {
          innerSteps.push({
            type: 'WorkoutStep',
            stepOrder: innerOrder++,
            intensity: 'REST',
            description: `Rest · Superset ${groupLabel}`.slice(0, 120),
            durationType: 'TIME',
            durationValue: roundRestSec,
            targetType: 'OPEN',
          });
        }
      });
      steps.push({
        type: 'WorkoutRepeatStep',
        stepOrder: order++,
        repeatType: 'REPEAT_UNTIL_STEPS_CMPLT',
        repeatValue: maxSets,
        steps: innerSteps,
      });
    } else {
      for (let r = 0; r < maxSets; r++) {
        const roundMembers = activeMembers.filter((m) => r < m.workingSets.length);
        roundMembers.forEach((m, rIdx) => {
          const memberNum = activeMembers.indexOf(m) + 1;
          steps.push(
            buildStrengthSetStep(
              m.workingSets[r],
              order++,
              'ACTIVE',
              `[SS ${groupLabel}${memberNum}] ${m.label}`,
              m.exMeta,
              m.fallbackReps,
              units
            )
          );
          if (rIdx < roundMembers.length - 1) {
            const nextMember = roundMembers[rIdx + 1];
            const nextNum = activeMembers.indexOf(nextMember) + 1;
            steps.push({
              type: 'WorkoutStep',
              stepOrder: order++,
              intensity: 'REST',
              description: `Switch -> ${nextMember.label} (SS ${groupLabel}${nextNum})`.slice(0, 120),
              durationType: 'TIME',
              durationValue: SUPERSET_TRANSITION_REST_SEC,
              targetType: 'OPEN',
            });
          } else {
            steps.push({
              type: 'WorkoutStep',
              stepOrder: order++,
              intensity: 'REST',
              description: `Rest · Superset ${groupLabel}`.slice(0, 120),
              durationType: 'TIME',
              durationValue: roundRestSec,
              targetType: 'OPEN',
            });
          }
        });
      }
    }
  }

  const rawTitle = (options?.titleOverride || workout.title || 'Lift').trim();
  const brandedTitle = formatFoundryBrandedWorkoutName(rawTitle, 'Lift', 63);
  if (steps.length === 0) {
    steps.push({
      type: 'WorkoutStep',
      stepOrder: 1,
      intensity: 'ACTIVE',
      description: rawTitle.slice(0, 63),
      durationType: 'OPEN',
      targetType: 'OPEN',
      exerciseCategory: 'TOTAL_BODY',
    });
  }

  const notes = (options?.notesOverride ?? workout.notes)?.trim();
  return {
    workoutName: brandedTitle,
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
