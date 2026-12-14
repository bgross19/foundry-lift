import { Encoder, Profile } from '@garmin/fitsdk';
import type { FileIdMesg, WorkoutMesg, WorkoutStepMesg } from '@garmin/fitsdk';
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

function mapIntensity(intensity: RunStepIntensity): WorkoutStepMesg['intensity'] {
  if (intensity === 'warmup') return 'warmup';
  if (intensity === 'recovery') return 'recovery';
  if (intensity === 'rest') return 'rest';
  if (intensity === 'cooldown') return 'cooldown';
  return 'active';
}

function buildLeafFitStep(
  leaf: RunLeafStep,
  messageIndex: number,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): WorkoutStepMesg {
  const mesg: WorkoutStepMesg = {
    messageIndex,
    wktStepName: (leaf.label?.trim() || leaf.intensity).slice(0, 63),
    intensity: mapIntensity(leaf.intensity),
  };

  if (leaf.durationType === 'distance') {
    const meters = stepDistanceToMeters(leaf.durationValue ?? 0, leaf.durationUnit ?? 'mi');
    mesg.durationType = 'distance';
    // FIT WORKOUT_STEP durationDistance uses scale=100 (cm)
    mesg.durationValue = Math.max(100, Math.round(meters * 100));
  } else if (leaf.durationType === 'time') {
    const sec = Math.max(1, Math.round(leaf.durationValue ?? 60));
    mesg.durationType = 'time';
    // FIT WORKOUT_STEP durationTime uses scale=1000 (ms)
    mesg.durationValue = sec * 1000;
  } else {
    mesg.durationType = 'open';
  }

  const powerWatts = resolveLeafStepPowerWatts(leaf, cyclingFtpWatts);
  const paceBounds = resolveLeafStepPaceBounds(leaf, paceProfile);
  if (powerWatts) {
    mesg.targetType = 'power';
    mesg.targetValue = 0;
    // FIT custom power watts are offset by +1000 (0..1000 = % FTP, >1000 = watts + 1000)
    mesg.customTargetValueLow = Math.max(1001, Math.round(powerWatts.lowWatts + 1000));
    mesg.customTargetValueHigh = Math.max(
      mesg.customTargetValueLow + 1,
      Math.round(powerWatts.highWatts + 1000)
    );
  } else if (leaf.target.type === 'power_zone' && leaf.target.powerZone) {
    mesg.targetType = 'power';
    mesg.targetValue = Math.max(1, Math.min(7, Math.round(leaf.target.powerZone)));
  } else if (paceBounds && paceBounds.fastSecPerKm > 0 && paceBounds.slowSecPerKm > 0) {
    // FIT customTargetSpeed uses m/s * 1000; slower sec/km => lower m/s (Low), faster sec/km => higher m/s (High)
    const lowMetersPerSec = 1000 / Math.max(paceBounds.fastSecPerKm, paceBounds.slowSecPerKm);
    const highMetersPerSec = 1000 / Math.min(paceBounds.fastSecPerKm, paceBounds.slowSecPerKm);
    mesg.targetType = 'speed';
    mesg.targetValue = 0;
    mesg.customTargetValueLow = Math.max(500, Math.round(lowMetersPerSec * 1000));
    mesg.customTargetValueHigh = Math.max(
      mesg.customTargetValueLow + 50,
      Math.round(highMetersPerSec * 1000)
    );
  } else if (leaf.target.type === 'hr_zone' && leaf.target.hrZone) {
    mesg.targetType = 'heartRate';
    mesg.targetValue = Math.max(1, Math.min(5, Math.round(leaf.target.hrZone)));
  } else if (leaf.target.type === 'hr_range' && leaf.target.hrLowBpm && leaf.target.hrHighBpm) {
    const low = Math.max(40, Math.min(leaf.target.hrLowBpm, leaf.target.hrHighBpm));
    const high = Math.max(low + 1, Math.max(leaf.target.hrLowBpm, leaf.target.hrHighBpm));
    mesg.targetType = 'heartRate';
    mesg.targetValue = 0;
    // FIT HR bpm targets offset by +100 (0-100 = % max, >100 = bpm + 100)
    mesg.customTargetValueLow = Math.round(low + 100);
    mesg.customTargetValueHigh = Math.round(high + 100);
  } else {
    mesg.targetType = 'open';
  }

  const notesParts: string[] = [];
  if (leaf.notes?.trim()) notesParts.push(leaf.notes.trim());
  if (leaf.target.type === 'pace_zone' && leaf.target.paceZone && !paceBounds) {
    notesParts.push(`${PACE_ZONE_META[leaf.target.paceZone].shortLabel} pace`);
  }
  if (leaf.target.type === 'rpe' && (leaf.target.rpeMin || leaf.target.rpeMax)) {
    const rLow = leaf.target.rpeMin ?? leaf.target.rpeMax ?? 5;
    const rHigh = leaf.target.rpeMax ?? rLow;
    notesParts.push(rLow === rHigh ? `RPE ${rLow}/10` : `RPE ${rLow}-${rHigh}/10`);
  }
  if (notesParts.length > 0) {
    mesg.notes = notesParts.join(' · ').slice(0, 63);
  }

  return mesg;
}

/**
 * Encodes a planned structured running or cycling workout into binary Garmin/ANT+ FIT Workout bytes
 * (`FILE_ID` type='workout' + `WORKOUT` + `WORKOUT_STEP[]`).
 * Returns null if the workout has zero steps.
 */
export function encodePlannedRunToFitBytes(
  workout: PlannedWorkout,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): Uint8Array | null {
  const nodes = workout.steps ?? [];
  if (nodes.length === 0) return null;

  const isBike = workout.sport === 'bike';
  const fitSteps: WorkoutStepMesg[] = [];

  for (const node of nodes) {
    if (node.kind === 'step') {
      fitSteps.push(buildLeafFitStep(node, fitSteps.length, paceProfile, cyclingFtpWatts));
      continue;
    }

    if (node.steps.length === 0) continue;
    const startIdx = fitSteps.length;
    for (const child of node.steps) {
      fitSteps.push(buildLeafFitStep(child, fitSteps.length, paceProfile, cyclingFtpWatts));
    }
    fitSteps.push({
      messageIndex: fitSteps.length,
      durationType: 'repeatUntilStepsCmplt',
      durationValue: startIdx,
      targetType: 'open',
      targetValue: Math.max(2, Math.round(node.repeatCount || 2)),
    });
  }

  if (fitSteps.length === 0) return null;

  const encoder = new Encoder();

  const fileIdMesg: FileIdMesg = {
    type: 'workout',
    manufacturer: 'development',
    product: 1,
    serialNumber: 1001,
    timeCreated: new Date(),
  };
  encoder.onMesg(Profile.MesgNum.FILE_ID, fileIdMesg);

  const workoutMesg: WorkoutMesg = {
    sport: isBike ? 'cycling' : 'running',
    subSport: 'generic',
    wktName: (workout.title || (isBike ? 'Foundry Ride' : 'Foundry Run')).slice(0, 63),
    numValidSteps: fitSteps.length,
  };
  encoder.onMesg(Profile.MesgNum.WORKOUT, workoutMesg);

  for (const step of fitSteps) {
    encoder.onMesg(Profile.MesgNum.WORKOUT_STEP, step);
  }

  return encoder.close();
}
