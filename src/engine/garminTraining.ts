import { resolveLeafStepPowerWatts } from '../lib/enduranceSports';
import type {
  PlannedWorkout,
  RunLeafStep,
  RunningPaceProfile,
  RunStepIntensity,
} from '../types/running';
import {
  PACE_ZONE_META,
  resolveLeafStepPaceBounds,
  stepDistanceToMeters,
} from './runningZones';

export type GarminIntensity =
  | 'WARMUP'
  | 'ACTIVE'
  | 'RECOVERY'
  | 'REST'
  | 'COOLDOWN';

export type GarminDurationType = 'DISTANCE' | 'TIME' | 'OPEN';

export type GarminTargetType = 'PACE' | 'POWER' | 'HEART_RATE' | 'OPEN';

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
}

export interface GarminRepeatStepItem {
  type: 'WorkoutRepeatStep';
  stepOrder: number;
  repeatType: 'REPEAT_UNTIL_STEPS_CMPLT';
  repeatValue: number;
  steps: GarminWorkoutStepItem[];
}

export type GarminWorkoutStep = GarminWorkoutStepItem | GarminRepeatStepItem;

export type GarminSportType = 'RUNNING' | 'CYCLING';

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
