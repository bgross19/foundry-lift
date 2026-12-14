import { resolveLeafStepPowerWatts } from '../lib/enduranceSports';
import type {
  PaceZoneId,
  PlannedWorkout,
  RunDistanceUnit,
  RunLeafStep,
  RunningPaceProfile,
  RunWorkoutNode,
} from '../types/running';
import {
  formatPaceClock,
  resolveLeafStepPaceBounds,
  secPerKmToDisplaySec,
} from './runningZones';

const ZONE_FALLBACK_PACE_LABEL: Record<PaceZoneId, string> = {
  easy: 'Z2 Pace',
  marathon: 'Z3 Pace',
  threshold: 'Z4 Pace',
  interval: 'Z5 Pace',
  repetition: 'Z6 Pace',
};

function formatIntervalsDuration(step: RunLeafStep): string {
  if (step.durationType === 'distance') {
    const val = step.durationValue ?? 1;
    const unit = step.durationUnit ?? 'mi';
    if (unit === 'm') return `${Math.round(val)}mtr`;
    return `${Number(val.toFixed(2))}${unit}`;
  }
  if (step.durationType === 'time') {
    const sec = Math.max(1, Math.round(step.durationValue ?? 60));
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    if (mins > 0 && rem === 0) return `${mins}m`;
    if (mins > 0) return `${mins}m${rem}s`;
    return `${sec}s`;
  }
  return 'Press lap';
}

function formatIntervalsTarget(
  step: RunLeafStep,
  unit: RunDistanceUnit,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): string {
  const powerWatts = resolveLeafStepPowerWatts(step, cyclingFtpWatts);
  if (powerWatts) {
    return `${powerWatts.lowWatts}-${powerWatts.highWatts}w`;
  }
  const t = step.target;
  if (t.type === 'power_zone' && t.powerZone) {
    return `Z${Math.max(1, Math.min(7, Math.round(t.powerZone)))}`;
  }

  const bounds = resolveLeafStepPaceBounds(step, paceProfile);
  if (bounds) {
    const fast = formatPaceClock(secPerKmToDisplaySec(bounds.fastSecPerKm, unit));
    const slow = formatPaceClock(secPerKmToDisplaySec(bounds.slowSecPerKm, unit));
    return `${fast}-${slow}/${unit} Pace`;
  }

  if (t.type === 'pace_zone' && t.paceZone) {
    return ZONE_FALLBACK_PACE_LABEL[t.paceZone];
  }
  if (t.type === 'hr_zone' && t.hrZone) {
    return `Z${Math.max(1, Math.min(5, Math.round(t.hrZone)))} HR`;
  }
  if (t.type === 'hr_range' && t.hrLowBpm && t.hrHighBpm) {
    const low = Math.min(t.hrLowBpm, t.hrHighBpm);
    const high = Math.max(t.hrLowBpm, t.hrHighBpm);
    return `${Math.round(low)}-${Math.round(high)}bpm HR`;
  }
  if (t.type === 'rpe' && (t.rpeMin || t.rpeMax)) {
    const low = t.rpeMin ?? t.rpeMax ?? 5;
    const high = t.rpeMax ?? low;
    return low === high ? `RPE ${low}` : `RPE ${low}-${high}`;
  }
  if (step.intensity === 'recovery' || step.intensity === 'rest') {
    return 'recovery';
  }
  return '';
}

function formatLeafLine(
  step: RunLeafStep,
  unit: RunDistanceUnit,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): string {
  const dur = formatIntervalsDuration(step);
  const tgt = formatIntervalsTarget(step, unit, paceProfile, cyclingFtpWatts);
  const cue = step.label?.trim() ? `${step.label.trim()} ` : '';
  const body = tgt ? `${cue}${dur} ${tgt}` : `${cue}${dur}`.trim();
  return `- ${body}`;
}

function renderNodeSection(
  node: RunWorkoutNode,
  unit: RunDistanceUnit,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): string {
  if (node.kind === 'repeat') {
    const heading = node.steps.some((s) => (s.label ?? '').toLowerCase().includes('stride'))
      ? 'Strides'
      : 'Main Set';
    const lines = [`${heading} ${Math.max(2, Math.round(node.repeatCount || 2))}x`];
    for (const child of node.steps) {
      lines.push(formatLeafLine(child, unit, paceProfile, cyclingFtpWatts));
    }
    return lines.join('\n');
  }

  const line = formatLeafLine(node, unit, paceProfile, cyclingFtpWatts);
  if (node.intensity === 'warmup') return `Warmup\n${line}`;
  if (node.intensity === 'cooldown') return `Cooldown\n${line}`;
  return line;
}

/**
 * Compiles a canonical Foundry running or cycling workout into Intervals.icu structured workout syntax,
 * preserving `mtr` vs `m`, pace/power ranges, HR zones/bpm, RPE cues, and repeat blocks.
 */
export function compilePlannedRunToIntervalsDsl(
  workout: PlannedWorkout,
  unit: RunDistanceUnit,
  paceProfile?: RunningPaceProfile | null,
  cyclingFtpWatts?: number | null
): string {
  const nodes = workout.steps ?? [];
  if (nodes.length === 0) {
    return workout.notes?.trim() || workout.title;
  }

  const blocks = nodes.map((node) =>
    renderNodeSection(node, unit, paceProfile, cyclingFtpWatts)
  );
  const body = blocks.join('\n\n');
  return workout.notes?.trim() ? `${body}\n\n${workout.notes.trim()}` : body;
}
