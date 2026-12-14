import type {
  PaceZoneBounds,
  PaceZoneId,
  RaceDistanceKey,
  RunCategory,
  RunDistanceUnit,
  RunLeafStep,
  RunningPaceProfile,
  RunPriority,
  RunRepeatBlock,
  RunStepDistanceUnit,
  RunWorkoutNode,
} from '../types/running';
import {
  CYCLING_POWER_ZONE_META,
  resolveLeafStepPowerWatts,
} from '../lib/enduranceSports';
import type { UserSettings } from '../types/workout';

export const METERS_PER_MILE = 1609.344;
export const KM_PER_MILE = 1.609344;

export const RACE_DISTANCES_METERS: Record<RaceDistanceKey, number> = {
  '5k': 5000,
  '10k': 10000,
  half: 21097.5,
  marathon: 42195,
};

export const RACE_DISTANCE_LABELS: Record<RaceDistanceKey, string> = {
  '5k': '5K',
  '10k': '10K',
  half: 'Half Marathon',
  marathon: 'Marathon',
};

export const PACE_ZONE_ORDER: PaceZoneId[] = [
  'easy',
  'marathon',
  'threshold',
  'interval',
  'repetition',
];

export const PACE_ZONE_META: Record<
  PaceZoneId,
  { label: string; shortLabel: string; description: string }
> = {
  easy: {
    label: 'Easy / Aerobic',
    shortLabel: 'Easy',
    description: 'Conversational aerobic base, warmup, cooldown & recovery',
  },
  marathon: {
    label: 'Marathon Pace',
    shortLabel: 'Marathon',
    description: 'Steady aerobic race rhythm & progression finishes',
  },
  threshold: {
    label: 'Lactate Threshold',
    shortLabel: 'Threshold',
    description: 'Comfortably hard (~60 min race effort), tempos & cruise reps',
  },
  interval: {
    label: 'VO2max Interval',
    shortLabel: 'Interval',
    description: '3–5 min hard repeats (800m–1200m track intervals)',
  },
  repetition: {
    label: 'Speed / Repetition',
    shortLabel: 'Rep',
    description: 'Fast 200m–400m mechanical speed & running economy',
  },
};

export function createRunStepId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `step-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getEffectiveRunUnit(
  settings: Pick<UserSettings, 'units' | 'runDistanceUnit'>
): RunDistanceUnit {
  if (settings.runDistanceUnit === 'mi' || settings.runDistanceUnit === 'km') {
    return settings.runDistanceUnit;
  }
  return settings.units === 'kg' ? 'km' : 'mi';
}

/**
 * Estimates 1-hour lactate threshold pace (sec/km) from a recent race performance
 * using the Riegel endurance curve anchored at 15,000 meters (~60 min for trained runners).
 */
export function calculateThresholdPaceFromRace(
  raceDistance: RaceDistanceKey,
  raceTimeSec: number
): number {
  const safeSec = Math.max(600, Math.round(raceTimeSec));
  const distMeters = RACE_DISTANCES_METERS[raceDistance];
  const est15kSec = safeSec * Math.pow(15000 / distMeters, 1.06);
  return Math.max(140, Math.min(600, Math.round(est15kSec / 15)));
}

export function buildPaceProfileFromThreshold(
  thresholdSecPerKm: number,
  meta?: {
    source?: 'race' | 'threshold' | 'manual';
    raceDistance?: RaceDistanceKey;
    raceTimeSec?: number;
  }
): RunningPaceProfile {
  const t = Math.max(140, Math.min(600, Math.round(thresholdSecPerKm)));
  const zones: Record<PaceZoneId, PaceZoneBounds> = {
    easy: { fastSecPerKm: Math.round(t * 1.15), slowSecPerKm: Math.round(t * 1.28) },
    marathon: { fastSecPerKm: Math.round(t * 1.04), slowSecPerKm: Math.round(t * 1.09) },
    threshold: { fastSecPerKm: Math.round(t * 0.98), slowSecPerKm: Math.round(t * 1.02) },
    interval: { fastSecPerKm: Math.round(t * 0.9), slowSecPerKm: Math.round(t * 0.94) },
    repetition: { fastSecPerKm: Math.round(t * 0.83), slowSecPerKm: Math.round(t * 0.88) },
  };
  return {
    source: meta?.source ?? 'threshold',
    raceDistance: meta?.raceDistance,
    raceTimeSec: meta?.raceTimeSec,
    thresholdSecPerKm: t,
    zones,
    updatedAt: new Date().toISOString(),
  };
}

export function secPerKmToDisplaySec(secPerKm: number, unit: RunDistanceUnit): number {
  return unit === 'mi' ? Math.round(secPerKm * KM_PER_MILE) : Math.round(secPerKm);
}

export function displaySecToSecPerKm(secPerUnit: number, unit: RunDistanceUnit): number {
  return unit === 'mi' ? Math.round(secPerUnit / KM_PER_MILE) : Math.round(secPerUnit);
}

export function formatPaceClock(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const mins = Math.floor(safe / 60);
  const remSec = safe % 60;
  return `${mins}:${String(remSec).padStart(2, '0')}`;
}

export function formatPace(secPerKm: number, unit: RunDistanceUnit): string {
  return `${formatPaceClock(secPerKmToDisplaySec(secPerKm, unit))} /${unit}`;
}

export function formatPaceRange(
  fastSecPerKm: number,
  slowSecPerKm: number,
  unit: RunDistanceUnit
): string {
  const fast = secPerKmToDisplaySec(Math.min(fastSecPerKm, slowSecPerKm), unit);
  const slow = secPerKmToDisplaySec(Math.max(fastSecPerKm, slowSecPerKm), unit);
  return `${formatPaceClock(fast)}–${formatPaceClock(slow)} /${unit}`;
}

export function formatRaceClock(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses `<number>s` (e.g. `25s`), `MM:SS`, or `H:MM:SS` into total seconds, returning null on invalid input.
 */
export function parseTimeToSec(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const secMatch = trimmed.match(/^(\d+(?:\.\d+)?)s$/i);
  if (secMatch) {
    const total = Math.round(Number(secMatch[1]));
    return total > 0 ? total : null;
  }
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    const total = Math.round(m * 60 + s);
    return total > 0 ? total : null;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    const total = Math.round(h * 3600 + m * 60 + s);
    return total > 0 ? total : null;
  }
  return null;
}

export function stepDistanceToMeters(value: number, unit: RunStepDistanceUnit = 'mi'): number {
  const safe = Math.max(0, Number(value) || 0);
  if (unit === 'm') return safe;
  if (unit === 'km') return safe * 1000;
  return safe * METERS_PER_MILE;
}

export function formatDistanceMeters(meters: number, unit: RunDistanceUnit): string {
  const safe = Math.max(0, meters);
  if (unit === 'km') {
    const km = safe / 1000;
    return `${Number(km.toFixed(1))} km`;
  }
  const mi = safe / METERS_PER_MILE;
  return `${Number(mi.toFixed(1))} mi`;
}

export function resolveLeafStepPaceBounds(
  step: RunLeafStep,
  paceProfile?: RunningPaceProfile | null
): PaceZoneBounds | null {
  if (step.target.type === 'pace_zone' && step.target.paceZone && paceProfile) {
    return paceProfile.zones[step.target.paceZone];
  }
  if (
    step.target.type === 'pace_range' &&
    step.target.fastSecPerKm &&
    step.target.slowSecPerKm
  ) {
    return {
      fastSecPerKm: Math.min(step.target.fastSecPerKm, step.target.slowSecPerKm),
      slowSecPerKm: Math.max(step.target.fastSecPerKm, step.target.slowSecPerKm),
    };
  }
  return null;
}

function defaultEstimateSecPerKm(
  step: RunLeafStep,
  paceProfile?: RunningPaceProfile | null,
  sport: 'run' | 'bike' = 'run'
): number {
  if (sport === 'bike') {
    if (step.intensity === 'recovery' || step.intensity === 'rest') return 164; // ~22 km/h
    if (step.intensity === 'warmup' || step.intensity === 'cooldown') return 128; // ~28 km/h
    if (step.target.type === 'power_zone' && (step.target.powerZone ?? 0) <= 2) return 128;
    return 109; // ~33 km/h default tempo/threshold ride speed
  }
  const bounds = resolveLeafStepPaceBounds(step, paceProfile);
  if (bounds) {
    return (bounds.fastSecPerKm + bounds.slowSecPerKm) / 2;
  }
  if (step.intensity === 'recovery' || step.intensity === 'rest') return 390; // ~10:28/mi jog
  if (step.intensity === 'warmup' || step.intensity === 'cooldown') return 360; // ~9:39/mi
  return 315; // ~8:27/mi default aerobic pace
}

export function estimateRunWorkoutTotals(
  steps: RunWorkoutNode[],
  paceProfile?: RunningPaceProfile | null,
  sport: 'run' | 'bike' = 'run'
): { distanceMeters: number; durationSec: number } {
  let distanceMeters = 0;
  let durationSec = 0;

  const accumulateLeaf = (leaf: RunLeafStep, multiplier: number) => {
    const secPerKm = defaultEstimateSecPerKm(leaf, paceProfile, sport);
    if (leaf.durationType === 'distance') {
      const m = stepDistanceToMeters(leaf.durationValue ?? 0, leaf.durationUnit ?? 'mi');
      distanceMeters += m * multiplier;
      durationSec += (m / 1000) * secPerKm * multiplier;
    } else if (leaf.durationType === 'time') {
      const sec = Math.max(0, leaf.durationValue ?? 0);
      durationSec += sec * multiplier;
      distanceMeters += (sec / secPerKm) * 1000 * multiplier;
    }
  };

  for (const node of steps) {
    if (node.kind === 'step') {
      accumulateLeaf(node, 1);
    } else {
      const count = Math.max(1, Math.round(node.repeatCount || 1));
      for (const child of node.steps) {
        accumulateLeaf(child, count);
      }
    }
  }

  return {
    distanceMeters: Math.round(distanceMeters),
    durationSec: Math.round(durationSec),
  };
}

export function formatLeafDuration(step: RunLeafStep): string {
  if (step.durationType === 'open') return 'Open / Lap';
  if (step.durationType === 'distance') {
    const u = step.durationUnit ?? 'mi';
    const v = step.durationValue ?? 0;
    const formatted = u === 'm' ? Math.round(v) : Number(v.toFixed(2));
    return `${formatted} ${u}`;
  }
  const sec = Math.max(0, Math.round(step.durationValue ?? 0));
  if (sec >= 60 && sec % 60 === 0) {
    return `${sec / 60} min`;
  }
  if (sec < 60) return `${sec}s`;
  return formatPaceClock(sec);
}

export function formatStepTarget(
  step: RunLeafStep,
  unit: RunDistanceUnit,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): string {
  const t = step.target;
  if (t.type === 'pace_zone' && t.paceZone) {
    const label = PACE_ZONE_META[t.paceZone].shortLabel;
    const bounds = paceProfile?.zones[t.paceZone];
    return bounds
      ? `${label} (${formatPaceRange(bounds.fastSecPerKm, bounds.slowSecPerKm, unit)})`
      : `${label} Pace`;
  }
  if (t.type === 'pace_range' && t.fastSecPerKm && t.slowSecPerKm) {
    return formatPaceRange(t.fastSecPerKm, t.slowSecPerKm, unit);
  }
  if (t.type === 'power_zone' && t.powerZone) {
    const z = Math.max(1, Math.min(7, Math.round(t.powerZone)));
    const meta = CYCLING_POWER_ZONE_META[z];
    const watts = resolveLeafStepPowerWatts(step, cyclingFtpWatts);
    if (watts) {
      return `Z${z} ${meta?.label ?? 'Power'} (${watts.lowWatts}–${watts.highWatts} W)`;
    }
    return `Z${z} Power`;
  }
  if (t.type === 'power_range' && t.powerLowWatts && t.powerHighWatts) {
    const low = Math.min(t.powerLowWatts, t.powerHighWatts);
    const high = Math.max(t.powerLowWatts, t.powerHighWatts);
    return `${Math.round(low)}–${Math.round(high)} W`;
  }
  if (t.type === 'hr_zone' && t.hrZone) {
    return `HR Zone ${t.hrZone}`;
  }
  if (t.type === 'hr_range' && t.hrLowBpm && t.hrHighBpm) {
    return `${t.hrLowBpm}–${t.hrHighBpm} bpm`;
  }
  if (t.type === 'rpe' && (t.rpeMin || t.rpeMax)) {
    const low = t.rpeMin ?? t.rpeMax ?? 5;
    const high = t.rpeMax ?? low;
    return low === high ? `RPE ${low}/10` : `RPE ${low}–${high}`;
  }
  return 'By Feel / Open';
}

export function formatStepSummary(
  node: RunWorkoutNode,
  unit: RunDistanceUnit,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): string {
  if (node.kind === 'step') {
    const dur = formatLeafDuration(node);
    const tgt = formatStepTarget(node, unit, paceProfile, cyclingFtpWatts);
    const prefix = node.label?.trim() ? `${node.label.trim()}: ` : '';
    return `${prefix}${dur} @ ${tgt}`;
  }
  const inner = node.steps
    .map((s) => formatStepSummary(s, unit, paceProfile, cyclingFtpWatts))
    .join(' + ');
  return `${node.repeatCount}× (${inner})`;
}

export interface RunTemplatePreset {
  id: string;
  label: string;
  title: string;
  runCategory: RunCategory;
  priority: RunPriority;
  buildSteps: (unit: RunDistanceUnit) => RunWorkoutNode[];
}

export const RUN_WORKOUT_TEMPLATES: RunTemplatePreset[] = [
  {
    id: 'easy',
    label: 'Easy Run',
    title: 'Easy Aerobic Run',
    runCategory: 'easy',
    priority: 'easy',
    buildSteps: (unit) => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Easy Run',
        intensity: 'active',
        durationType: 'distance',
        durationValue: unit === 'km' ? 6 : 4,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
    ],
  },
  {
    id: 'tempo',
    label: 'Tempo Run',
    title: '20-Min Threshold Tempo',
    runCategory: 'tempo',
    priority: 'key',
    buildSteps: (unit) => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Warmup',
        intensity: 'warmup',
        durationType: 'distance',
        durationValue: unit === 'km' ? 2.5 : 1.5,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Threshold',
        intensity: 'active',
        durationType: 'time',
        durationValue: 20 * 60,
        target: { type: 'pace_zone', paceZone: 'threshold' },
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Cooldown',
        intensity: 'cooldown',
        durationType: 'distance',
        durationValue: unit === 'km' ? 1.5 : 1,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
    ],
  },
  {
    id: 'track_800s',
    label: '6×800m',
    title: 'Track Intervals (6 × 800m)',
    runCategory: 'workout',
    priority: 'key',
    buildSteps: (unit) => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Warmup',
        intensity: 'warmup',
        durationType: 'distance',
        durationValue: unit === 'km' ? 2.5 : 1.5,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
      {
        kind: 'repeat',
        id: createRunStepId(),
        repeatCount: 6,
        steps: [
          {
            kind: 'step',
            id: createRunStepId(),
            label: '800m Fast',
            intensity: 'active',
            durationType: 'distance',
            durationValue: 800,
            durationUnit: 'm',
            target: { type: 'pace_zone', paceZone: 'interval' },
          },
          {
            kind: 'step',
            id: createRunStepId(),
            label: '400m Jog',
            intensity: 'recovery',
            durationType: 'distance',
            durationValue: 400,
            durationUnit: 'm',
            target: { type: 'open' },
          },
        ],
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Cooldown',
        intensity: 'cooldown',
        durationType: 'distance',
        durationValue: unit === 'km' ? 1.5 : 1,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
    ],
  },
  {
    id: 'cruise_1k',
    label: '4×1K Cruise',
    title: 'Cruise Intervals (4 × 1K)',
    runCategory: 'workout',
    priority: 'key',
    buildSteps: (unit) => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Warmup',
        intensity: 'warmup',
        durationType: 'distance',
        durationValue: unit === 'km' ? 2.5 : 1.5,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
      {
        kind: 'repeat',
        id: createRunStepId(),
        repeatCount: 4,
        steps: [
          {
            kind: 'step',
            id: createRunStepId(),
            label: '1000m @ T',
            intensity: 'active',
            durationType: 'distance',
            durationValue: 1000,
            durationUnit: 'm',
            target: { type: 'pace_zone', paceZone: 'threshold' },
          },
          {
            kind: 'step',
            id: createRunStepId(),
            label: 'Jog Rest',
            intensity: 'recovery',
            durationType: 'time',
            durationValue: 90,
            target: { type: 'open' },
          },
        ],
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Cooldown',
        intensity: 'cooldown',
        durationType: 'distance',
        durationValue: unit === 'km' ? 1.5 : 1,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
    ],
  },
  {
    id: 'long_run',
    label: 'Long Run',
    title: 'Progression Long Run',
    runCategory: 'long_run',
    priority: 'long_run',
    buildSteps: (unit) => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Relaxed Miles',
        intensity: 'active',
        durationType: 'distance',
        durationValue: unit === 'km' ? 14 : 9,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Steady Finish',
        intensity: 'active',
        durationType: 'distance',
        durationValue: unit === 'km' ? 5 : 3,
        durationUnit: unit,
        target: { type: 'pace_zone', paceZone: 'marathon' },
      },
    ],
  },
  {
    id: 'race',
    label: 'Race Day',
    title: 'Race Day Goal Run',
    runCategory: 'race',
    priority: 'race',
    buildSteps: (unit) => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Warmup',
        intensity: 'warmup',
        durationType: 'time',
        durationValue: 10 * 60,
        target: { type: 'pace_zone', paceZone: 'easy' },
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Race Effort',
        intensity: 'active',
        durationType: 'distance',
        durationValue: unit === 'km' ? 21.1 : 13.1,
        durationUnit: unit,
        target: { type: 'rpe', rpeMin: 8, rpeMax: 9 },
      },
    ],
  },
];

export const BIKE_WORKOUT_TEMPLATES: RunTemplatePreset[] = [
  {
    id: 'bike_endurance',
    label: 'Endurance Z2',
    title: '60m Endurance Z2 Ride',
    runCategory: 'easy',
    priority: 'easy',
    buildSteps: () => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Aerobic Z2 Spin',
        intensity: 'active',
        durationType: 'time',
        durationValue: 60 * 60,
        target: { type: 'power_zone', powerZone: 2 },
      },
    ],
  },
  {
    id: 'bike_sweet_spot',
    label: 'Sweet Spot 2×20',
    title: 'Sweet Spot (2 × 20m)',
    runCategory: 'tempo',
    priority: 'key',
    buildSteps: () => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Warmup',
        intensity: 'warmup',
        durationType: 'time',
        durationValue: 10 * 60,
        target: { type: 'power_zone', powerZone: 2 },
      },
      {
        kind: 'repeat',
        id: createRunStepId(),
        repeatCount: 2,
        steps: [
          {
            kind: 'step',
            id: createRunStepId(),
            label: 'Sweet Spot Block',
            intensity: 'active',
            durationType: 'time',
            durationValue: 20 * 60,
            target: { type: 'power_zone', powerZone: 3 },
          },
          {
            kind: 'step',
            id: createRunStepId(),
            label: 'Easy Spin',
            intensity: 'recovery',
            durationType: 'time',
            durationValue: 5 * 60,
            target: { type: 'power_zone', powerZone: 1 },
          },
        ],
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Cooldown',
        intensity: 'cooldown',
        durationType: 'time',
        durationValue: 10 * 60,
        target: { type: 'power_zone', powerZone: 1 },
      },
    ],
  },
  {
    id: 'bike_threshold',
    label: 'FTP 3×10m',
    title: 'Threshold Intervals (3 × 10m)',
    runCategory: 'workout',
    priority: 'key',
    buildSteps: () => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Warmup',
        intensity: 'warmup',
        durationType: 'time',
        durationValue: 10 * 60,
        target: { type: 'power_zone', powerZone: 2 },
      },
      {
        kind: 'repeat',
        id: createRunStepId(),
        repeatCount: 3,
        steps: [
          {
            kind: 'step',
            id: createRunStepId(),
            label: 'Threshold Effort',
            intensity: 'active',
            durationType: 'time',
            durationValue: 10 * 60,
            target: { type: 'power_zone', powerZone: 4 },
          },
          {
            kind: 'step',
            id: createRunStepId(),
            label: 'Recovery Spin',
            intensity: 'recovery',
            durationType: 'time',
            durationValue: 5 * 60,
            target: { type: 'power_zone', powerZone: 1 },
          },
        ],
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Cooldown',
        intensity: 'cooldown',
        durationType: 'time',
        durationValue: 10 * 60,
        target: { type: 'power_zone', powerZone: 1 },
      },
    ],
  },
  {
    id: 'bike_vo2',
    label: 'VO2 5×4m',
    title: 'VO2max Climbs (5 × 4m)',
    runCategory: 'workout',
    priority: 'key',
    buildSteps: () => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Warmup',
        intensity: 'warmup',
        durationType: 'time',
        durationValue: 10 * 60,
        target: { type: 'power_zone', powerZone: 2 },
      },
      {
        kind: 'repeat',
        id: createRunStepId(),
        repeatCount: 5,
        steps: [
          {
            kind: 'step',
            id: createRunStepId(),
            label: 'VO2 Effort',
            intensity: 'active',
            durationType: 'time',
            durationValue: 4 * 60,
            target: { type: 'power_zone', powerZone: 5 },
          },
          {
            kind: 'step',
            id: createRunStepId(),
            label: 'Recovery Spin',
            intensity: 'recovery',
            durationType: 'time',
            durationValue: 4 * 60,
            target: { type: 'power_zone', powerZone: 1 },
          },
        ],
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Cooldown',
        intensity: 'cooldown',
        durationType: 'time',
        durationValue: 10 * 60,
        target: { type: 'power_zone', powerZone: 1 },
      },
    ],
  },
  {
    id: 'bike_long_ride',
    label: 'Long Ride',
    title: '2-Hour Endurance Ride',
    runCategory: 'long_run',
    priority: 'long_run',
    buildSteps: () => [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Endurance Base',
        intensity: 'active',
        durationType: 'time',
        durationValue: 120 * 60,
        target: { type: 'power_zone', powerZone: 2 },
      },
    ],
  },
];

/**
 * Builds a Strides repeat block: defaults to 25s strides (switchable to distance)
 * paired with a built-in 1 minute recovery.
 */
export function createStridesRepeatBlock(repeatCount = 4): RunRepeatBlock {
  const count = Math.max(2, Math.min(30, Math.round(repeatCount || 4)));
  return {
    kind: 'repeat',
    id: createRunStepId(),
    repeatCount: count,
    steps: [
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Stride',
        intensity: 'active',
        durationType: 'time',
        durationValue: 25,
        target: { type: 'pace_zone', paceZone: 'repetition' },
      },
      {
        kind: 'step',
        id: createRunStepId(),
        label: 'Recovery',
        intensity: 'recovery',
        durationType: 'time',
        durationValue: 60,
        target: { type: 'open' },
      },
    ],
  };
}
