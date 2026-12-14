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

export interface WahooPlanInterval {
  name: string;
  exit_trigger_type: 'time' | 'distance' | 'lap';
  exit_trigger_value?: number;
  intensity_type: 'warmup' | 'work' | 'recovery' | 'rest' | 'cooldown';
  target_type?: 'speed' | 'power' | 'power_zone' | 'heart_rate_zone' | 'heart_rate' | 'rpe';
  target_low?: number;
  target_high?: number;
  repeat_count?: number;
  children?: WahooPlanInterval[];
}

export interface WahooPlanPayload {
  name: string;
  description: string;
  workout_type_family: 'running' | 'cycling';
  scheduled_date: string;
  estimated_duration_sec: number;
  estimated_distance_meters?: number;
  intervals: WahooPlanInterval[];
}

function mapWahooIntensity(
  intensity: RunStepIntensity
): WahooPlanInterval['intensity_type'] {
  if (intensity === 'warmup') return 'warmup';
  if (intensity === 'recovery') return 'recovery';
  if (intensity === 'rest') return 'rest';
  if (intensity === 'cooldown') return 'cooldown';
  return 'work';
}

function compileLeafToWahooInterval(
  leaf: RunLeafStep,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): WahooPlanInterval {
  const interval: WahooPlanInterval = {
    name: leaf.label?.trim() || leaf.intensity.toUpperCase(),
    exit_trigger_type: 'lap',
    intensity_type: mapWahooIntensity(leaf.intensity),
  };

  if (leaf.durationType === 'distance') {
    interval.exit_trigger_type = 'distance';
    interval.exit_trigger_value = Math.max(
      1,
      Math.round(stepDistanceToMeters(leaf.durationValue ?? 1, leaf.durationUnit ?? 'mi'))
    );
  } else if (leaf.durationType === 'time') {
    interval.exit_trigger_type = 'time';
    interval.exit_trigger_value = Math.max(1, Math.round(leaf.durationValue ?? 60));
  }

  const powerWatts = resolveLeafStepPowerWatts(leaf, cyclingFtpWatts);
  const paceBounds = resolveLeafStepPaceBounds(leaf, paceProfile);
  if (powerWatts) {
    interval.target_type = 'power';
    interval.target_low = powerWatts.lowWatts;
    interval.target_high = powerWatts.highWatts;
  } else if (leaf.target.type === 'power_zone' && leaf.target.powerZone) {
    const z = Math.max(1, Math.min(7, Math.round(leaf.target.powerZone)));
    interval.target_type = 'power_zone';
    interval.target_low = z;
    interval.target_high = z;
  } else if (paceBounds && paceBounds.fastSecPerKm > 0 && paceBounds.slowSecPerKm > 0) {
    interval.target_type = 'speed';
    interval.target_low = Number(
      (1000 / Math.max(paceBounds.fastSecPerKm, paceBounds.slowSecPerKm)).toFixed(3)
    );
    interval.target_high = Number(
      (1000 / Math.min(paceBounds.fastSecPerKm, paceBounds.slowSecPerKm)).toFixed(3)
    );
  } else if (leaf.target.type === 'hr_zone' && leaf.target.hrZone) {
    const z = Math.max(1, Math.min(5, Math.round(leaf.target.hrZone)));
    interval.target_type = 'heart_rate_zone';
    interval.target_low = z;
    interval.target_high = z;
  } else if (
    leaf.target.type === 'hr_range' &&
    leaf.target.hrLowBpm &&
    leaf.target.hrHighBpm
  ) {
    interval.target_type = 'heart_rate';
    interval.target_low = Math.min(leaf.target.hrLowBpm, leaf.target.hrHighBpm);
    interval.target_high = Math.max(leaf.target.hrLowBpm, leaf.target.hrHighBpm);
  } else if (leaf.target.type === 'pace_zone' && leaf.target.paceZone) {
    interval.name = `${interval.name} (${PACE_ZONE_META[leaf.target.paceZone].shortLabel})`;
  } else if (leaf.target.type === 'rpe' && (leaf.target.rpeMin || leaf.target.rpeMax)) {
    const low = leaf.target.rpeMin ?? leaf.target.rpeMax ?? 5;
    const high = leaf.target.rpeMax ?? low;
    interval.target_type = 'rpe';
    interval.target_low = Math.min(low, high);
    interval.target_high = Math.max(low, high);
  }

  return interval;
}

/**
 * Compiles a Foundry PlannedWorkout into Wahoo Cloud / Plans API JSON payload.
 */
export function compilePlannedRunToWahooPlanJson(
  workout: PlannedWorkout,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): WahooPlanPayload {
  const isBike = workout.sport === 'bike';
  const intervals: WahooPlanInterval[] = [];
  for (const node of workout.steps ?? []) {
    if (node.kind === 'step') {
      intervals.push(compileLeafToWahooInterval(node, paceProfile, cyclingFtpWatts));
    } else if (node.steps.length > 0) {
      intervals.push({
        name: `${Math.max(2, Math.round(node.repeatCount || 2))}x Repeat`,
        exit_trigger_type: 'lap',
        intensity_type: 'work',
        repeat_count: Math.max(2, Math.round(node.repeatCount || 2)),
        children: node.steps.map((s) =>
          compileLeafToWahooInterval(s, paceProfile, cyclingFtpWatts)
        ),
      });
    }
  }

  return {
    name: (workout.title || (isBike ? 'Foundry Ride' : 'Foundry Run')).slice(0, 80),
    description: workout.notes?.trim() || 'Synced from Foundry',
    workout_type_family: isBike ? 'cycling' : 'running',
    scheduled_date: workout.scheduledDate,
    estimated_duration_sec: Math.max(300, Math.round(workout.estimatedDurationSec ?? 2700)),
    ...(workout.estimatedDistanceMeters
      ? { estimated_distance_meters: Math.round(workout.estimatedDistanceMeters) }
      : {}),
    intervals,
  };
}
