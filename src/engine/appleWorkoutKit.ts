import { MOBILITY_DAY_KEY, PT_DAY_KEY } from '../data/splits';
import { resolveLeafStepPowerWatts } from '../lib/enduranceSports';
import type {
  PlannedWorkout,
  RunLeafStep,
  RunningPaceProfile,
} from '../types/running';
import type { Workout } from '../types/workout';
import {
  resolveLeafStepPaceBounds,
  stepDistanceToMeters,
} from './runningZones';

export interface AppleWorkoutKitStepPayload {
  role: 'work' | 'recovery';
  goalType: 'distance' | 'time' | 'open';
  goalValue?: number;
  goalUnit?: 'meters' | 'seconds';
  alertType?:
    | 'speed_range'
    | 'power_range'
    | 'power_zone'
    | 'heart_rate_zone'
    | 'heart_rate_range';
  alertLow?: number;
  alertHigh?: number;
  label?: string;
}

export interface AppleWorkoutKitBlockPayload {
  iterations: number;
  steps: AppleWorkoutKitStepPayload[];
}

export interface AppleWorkoutKitPlanPayload {
  activityType: 'running' | 'cycling';
  location: 'outdoor';
  displayName: string;
  scheduledDate: string;
  warmup?: AppleWorkoutKitStepPayload;
  blocks: AppleWorkoutKitBlockPayload[];
  cooldown?: AppleWorkoutKitStepPayload;
}

export interface NativeHealthWorkoutPayload {
  id: string;
  title: string;
  notes: string;
  startedAt: string;
  completedAt: string;
  durationSec: number;
  estimatedActiveKcal: number;
  appleActivityType:
    | 'traditionalStrengthTraining'
    | 'flexibility'
    | 'functionalStrengthTraining';
  androidExerciseType:
    | 'EXERCISE_TYPE_WEIGHTLIFTING'
    | 'EXERCISE_TYPE_STRETCHING'
    | 'EXERCISE_TYPE_CALISTHENICS';
}

function compileLeafToWorkoutKitStep(
  leaf: RunLeafStep,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): AppleWorkoutKitStepPayload {
  const role: 'work' | 'recovery' =
    leaf.intensity === 'recovery' || leaf.intensity === 'rest' ? 'recovery' : 'work';

  const step: AppleWorkoutKitStepPayload = {
    role,
    goalType: 'open',
    label: leaf.label?.trim() || undefined,
  };

  if (leaf.durationType === 'distance') {
    step.goalType = 'distance';
    step.goalValue = Math.max(
      1,
      Math.round(stepDistanceToMeters(leaf.durationValue ?? 1, leaf.durationUnit ?? 'mi'))
    );
    step.goalUnit = 'meters';
  } else if (leaf.durationType === 'time') {
    step.goalType = 'time';
    step.goalValue = Math.max(1, Math.round(leaf.durationValue ?? 60));
    step.goalUnit = 'seconds';
  }

  const powerWatts = resolveLeafStepPowerWatts(leaf, cyclingFtpWatts);
  const paceBounds = resolveLeafStepPaceBounds(leaf, paceProfile);
  if (powerWatts) {
    step.alertType = 'power_range';
    step.alertLow = powerWatts.lowWatts;
    step.alertHigh = powerWatts.highWatts;
  } else if (leaf.target.type === 'power_zone' && leaf.target.powerZone) {
    step.alertType = 'power_zone';
    const zone = Math.max(1, Math.min(7, Math.round(leaf.target.powerZone)));
    step.alertLow = zone;
    step.alertHigh = zone;
  } else if (paceBounds && paceBounds.fastSecPerKm > 0 && paceBounds.slowSecPerKm > 0) {
    step.alertType = 'speed_range';
    // m/s bounds: low = slower speed, high = faster speed
    step.alertLow = Number((1000 / Math.max(paceBounds.fastSecPerKm, paceBounds.slowSecPerKm)).toFixed(3));
    step.alertHigh = Number((1000 / Math.min(paceBounds.fastSecPerKm, paceBounds.slowSecPerKm)).toFixed(3));
  } else if (leaf.target.type === 'hr_zone' && leaf.target.hrZone) {
    step.alertType = 'heart_rate_zone';
    const zone = Math.max(1, Math.min(5, Math.round(leaf.target.hrZone)));
    step.alertLow = zone;
    step.alertHigh = zone;
  } else if (
    leaf.target.type === 'hr_range' &&
    leaf.target.hrLowBpm &&
    leaf.target.hrHighBpm
  ) {
    step.alertType = 'heart_rate_range';
    step.alertLow = Math.min(leaf.target.hrLowBpm, leaf.target.hrHighBpm);
    step.alertHigh = Math.max(leaf.target.hrLowBpm, leaf.target.hrHighBpm);
  }

  return step;
}

/**
 * Compiles a Foundry PlannedWorkout into an Apple WorkoutKit CustomWorkout JSON structure
 * consumed by the iOS `FoundryWorkoutKit` Capacitor bridge.
 */
export function compilePlannedRunToAppleWorkoutKit(
  workout: PlannedWorkout,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): AppleWorkoutKitPlanPayload {
  const isBike = workout.sport === 'bike';
  const nodes = workout.steps ?? [];
  let warmup: AppleWorkoutKitStepPayload | undefined;
  let cooldown: AppleWorkoutKitStepPayload | undefined;
  const blocks: AppleWorkoutKitBlockPayload[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.kind === 'step') {
      const compiled = compileLeafToWorkoutKitStep(node, paceProfile, cyclingFtpWatts);
      if (i === 0 && node.intensity === 'warmup') {
        warmup = compiled;
        continue;
      }
      if (i === nodes.length - 1 && node.intensity === 'cooldown') {
        cooldown = compiled;
        continue;
      }
      blocks.push({ iterations: 1, steps: [compiled] });
    } else if (node.steps.length > 0) {
      blocks.push({
        iterations: Math.max(2, Math.round(node.repeatCount || 2)),
        steps: node.steps.map((s) =>
          compileLeafToWorkoutKitStep(s, paceProfile, cyclingFtpWatts)
        ),
      });
    }
  }

  if (!warmup && !cooldown && blocks.length === 0) {
    blocks.push({
      iterations: 1,
      steps: [
        {
          role: 'work',
          goalType: workout.estimatedDistanceMeters ? 'distance' : 'open',
          ...(workout.estimatedDistanceMeters
            ? {
                goalValue: Math.max(1, Math.round(workout.estimatedDistanceMeters)),
                goalUnit: 'meters' as const,
              }
            : {}),
          label: workout.title,
        },
      ],
    });
  }

  return {
    activityType: isBike ? 'cycling' : 'running',
    location: 'outdoor',
    displayName: (workout.title || (isBike ? 'Foundry Ride' : 'Foundry Run')).slice(0, 64),
    scheduledDate: workout.scheduledDate,
    ...(warmup ? { warmup } : {}),
    blocks,
    ...(cooldown ? { cooldown } : {}),
  };
}

/**
 * Converts a completed Foundry session into a normalized payload for
 * Apple HealthKit (closes Apple Watch Exercise/Move rings) and Google Health Connect.
 */
export function buildNativeHealthStrengthPayload(workout: Workout): NativeHealthWorkoutPayload {
  const isMobility = workout.dayKey === MOBILITY_DAY_KEY;
  const isPt = workout.dayKey === PT_DAY_KEY;
  const durationSec = Math.max(60, Math.round(workout.durationSec || 60));
  const durationMin = durationSec / 60;
  const kcalPerMin = isMobility || isPt ? 3.2 : 6.0;

  return {
    id: workout.id,
    title: workout.title,
    notes: workout.notes ?? '',
    startedAt: workout.startedAt,
    completedAt: workout.completedAt ?? new Date().toISOString(),
    durationSec,
    estimatedActiveKcal: Math.max(15, Math.round(durationMin * kcalPerMin)),
    appleActivityType: isMobility
      ? 'flexibility'
      : isPt
      ? 'functionalStrengthTraining'
      : 'traditionalStrengthTraining',
    androidExerciseType: isMobility
      ? 'EXERCISE_TYPE_STRETCHING'
      : isPt
      ? 'EXERCISE_TYPE_CALISTHENICS'
      : 'EXERCISE_TYPE_WEIGHTLIFTING',
  };
}
