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

export type GarminEndCondition = 'DISTANCE' | 'TIME' | 'LAP_BUTTON';

export type GarminTargetType =
  | 'PACE'
  | 'POWER'
  | 'POWER_ZONE'
  | 'HEART_RATE_ZONE'
  | 'HEART_RATE'
  | 'NO_TARGET';

export interface GarminExecutableStep {
  type: 'ExecutableStepDTO';
  stepOrder: number;
  intensity: GarminIntensity;
  description?: string;
  endCondition: GarminEndCondition;
  endConditionValue?: number;
  targetType: GarminTargetType;
  targetValueOne?: number; // Speed in m/s (low), watts (low), power zone, HR zone, or low bpm
  targetValueTwo?: number; // Speed in m/s (high), watts (high), or high bpm
}

export interface GarminRepeatGroup {
  type: 'RepeatGroupDTO';
  stepOrder: number;
  numberOfIterations: number;
  smartRepeat: false;
  steps: GarminExecutableStep[];
}

export type GarminWorkoutStep = GarminExecutableStep | GarminRepeatGroup;

export type GarminSportType = 'RUNNING' | 'CYCLING';

export interface GarminTrainingWorkoutPayload {
  workoutName: string;
  description?: string;
  sport: GarminSportType;
  workoutProvider: 'Foundry';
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

function buildGarminExecutableStep(
  leaf: RunLeafStep,
  stepOrder: number,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): GarminExecutableStep {
  const step: GarminExecutableStep = {
    type: 'ExecutableStepDTO',
    stepOrder,
    intensity: mapGarminIntensity(leaf.intensity),
    endCondition: 'LAP_BUTTON',
    targetType: 'NO_TARGET',
  };

  if (leaf.durationType === 'distance') {
    step.endCondition = 'DISTANCE';
    step.endConditionValue = Math.round(
      stepDistanceToMeters(leaf.durationValue ?? 1, leaf.durationUnit ?? 'mi')
    );
  } else if (leaf.durationType === 'time') {
    step.endCondition = 'TIME';
    step.endConditionValue = Math.max(1, Math.round(leaf.durationValue ?? 60));
  }

  const descParts: string[] = [];
  if (leaf.label?.trim()) descParts.push(leaf.label.trim());

  const powerWatts = resolveLeafStepPowerWatts(leaf, cyclingFtpWatts);
  const bounds = resolveLeafStepPaceBounds(leaf, paceProfile);
  if (powerWatts) {
    step.targetType = 'POWER';
    step.targetValueOne = powerWatts.lowWatts;
    step.targetValueTwo = powerWatts.highWatts;
  } else if (leaf.target.type === 'power_zone' && leaf.target.powerZone) {
    step.targetType = 'POWER_ZONE';
    step.targetValueOne = Math.max(1, Math.min(7, Math.round(leaf.target.powerZone)));
  } else if (bounds && bounds.fastSecPerKm > 0 && bounds.slowSecPerKm > 0) {
    const lowMps = Number((1000 / Math.max(bounds.fastSecPerKm, bounds.slowSecPerKm)).toFixed(3));
    const highMps = Number((1000 / Math.min(bounds.fastSecPerKm, bounds.slowSecPerKm)).toFixed(3));
    step.targetType = 'PACE';
    step.targetValueOne = lowMps;
    step.targetValueTwo = highMps;
  } else if (leaf.target.type === 'hr_zone' && leaf.target.hrZone) {
    step.targetType = 'HEART_RATE_ZONE';
    step.targetValueOne = Math.max(1, Math.min(5, Math.round(leaf.target.hrZone)));
  } else if (leaf.target.type === 'hr_range' && leaf.target.hrLowBpm && leaf.target.hrHighBpm) {
    step.targetType = 'HEART_RATE';
    step.targetValueOne = Math.min(leaf.target.hrLowBpm, leaf.target.hrHighBpm);
    step.targetValueTwo = Math.max(leaf.target.hrLowBpm, leaf.target.hrHighBpm);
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
 * Compiles a canonical Foundry running or cycling workout into Garmin Training API v2 JSON payload
 * (ready for `garmin-bridge` once Garmin Developer Starter Access is approved).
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
      steps.push(buildGarminExecutableStep(node, order++, paceProfile, cyclingFtpWatts));
      continue;
    }
    if (node.steps.length === 0) continue;
    let innerOrder = 1;
    steps.push({
      type: 'RepeatGroupDTO',
      stepOrder: order++,
      numberOfIterations: Math.max(2, Math.round(node.repeatCount || 2)),
      smartRepeat: false,
      steps: node.steps.map((child) =>
        buildGarminExecutableStep(child, innerOrder++, paceProfile, cyclingFtpWatts)
      ),
    });
  }

  return {
    workoutName: (workout.title || (isBike ? 'Foundry Ride' : 'Foundry Run')).slice(0, 63),
    description: workout.notes?.trim() || undefined,
    sport: garminSport,
    workoutProvider: 'Foundry',
    segments: [
      {
        segmentOrder: 1,
        sport: garminSport,
        steps,
      },
    ],
  };
}
