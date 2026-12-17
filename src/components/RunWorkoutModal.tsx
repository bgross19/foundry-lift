import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Bell, Bike, Footprints, Plus, Repeat, Trash2, X, Zap } from 'lucide-react';
import {
  BIKE_WORKOUT_TEMPLATES,
  createRunStepId,
  createStridesRepeatBlock,
  displaySecToSecPerKm,
  estimateRunWorkoutTotals,
  formatDistanceMeters,
  formatPaceClock,
  PACE_ZONE_META,
  PACE_ZONE_ORDER,
  parseTimeToSec,
  RUN_WORKOUT_TEMPLATES,
  secPerKmToDisplaySec,
} from '../engine/runningZones';
import { CYCLING_POWER_ZONE_META } from '../lib/enduranceSports';
import { formatDuration } from '../lib/format';
import {
  requestNotificationPermission,
  useNotificationStatus,
} from '../lib/notifications';
import { useBackHandler } from '../lib/useBackHandler';
import type {
  PaceZoneId,
  PlannedWorkout,
  RunCategory,
  RunDistanceUnit,
  RunLeafStep,
  RunningPaceProfile,
  RunPriority,
  RunStepDistanceUnit,
  RunStepDurationType,
  RunStepIntensity,
  RunTargetType,
  RunWorkoutNode,
} from '../types/running';

interface Props {
  initialWorkout?: PlannedWorkout | null;
  defaultDate: string;
  defaultSport?: 'run' | 'bike';
  allowRun?: boolean;
  allowBike?: boolean;
  unit: RunDistanceUnit;
  paceProfile?: RunningPaceProfile | null;
  cyclingFtpWatts?: number | null;
  onSave: (workout: PlannedWorkout) => void;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: RunCategory; label: string; defaultPriority: RunPriority }> = [
  { id: 'easy', label: 'Easy', defaultPriority: 'easy' },
  { id: 'recovery', label: 'Recovery', defaultPriority: 'easy' },
  { id: 'tempo', label: 'Tempo', defaultPriority: 'key' },
  { id: 'workout', label: 'Workout / Intervals', defaultPriority: 'key' },
  { id: 'long_run', label: 'Long Run', defaultPriority: 'long_run' },
  { id: 'race', label: 'Race', defaultPriority: 'race' },
];

const PRIORITIES: Array<{ id: RunPriority; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'key', label: 'Key Session' },
  { id: 'long_run', label: 'Long Run' },
  { id: 'race', label: 'Race' },
];

function createDefaultLeaf(
  unit: RunDistanceUnit,
  sport: 'run' | 'bike' = 'run'
): RunLeafStep {
  if (sport === 'bike') {
    return {
      kind: 'step',
      id: createRunStepId(),
      label: 'Ride',
      intensity: 'active',
      durationType: 'time',
      durationValue: 45 * 60,
      target: { type: 'power_zone', powerZone: 2 },
    };
  }
  return {
    kind: 'step',
    id: createRunStepId(),
    label: 'Run',
    intensity: 'active',
    durationType: 'distance',
    durationValue: unit === 'km' ? 5 : 3,
    durationUnit: unit,
    target: { type: 'pace_zone', paceZone: 'easy' },
  };
}

interface LeafEditorProps {
  step: RunLeafStep;
  sport: 'run' | 'bike';
  unit: RunDistanceUnit;
  paceProfile?: RunningPaceProfile | null;
  cyclingFtpWatts?: number | null;
  onChange: (next: RunLeafStep) => void;
  onDelete?: () => void;
  canDelete?: boolean;
}

function LeafStepEditor({
  step,
  sport,
  unit,
  paceProfile,
  cyclingFtpWatts,
  onChange,
  onDelete,
  canDelete = true,
}: LeafEditorProps) {
  const isBike = sport === 'bike';
  const defaultFtp = cyclingFtpWatts && cyclingFtpWatts > 0 ? cyclingFtpWatts : 220;
  const defaultThrSec = paceProfile?.thresholdSecPerKm ?? 275;
  const resolvedFast = step.target.fastSecPerKm ?? Math.round(defaultThrSec * 0.98);
  const resolvedSlow = step.target.slowSecPerKm ?? Math.round(defaultThrSec * 1.03);

  const handleDurationTypeChange = (nextType: RunStepDurationType) => {
    const isStride = (step.label ?? '').toLowerCase().includes('stride');
    if (nextType === 'distance') {
      onChange({
        ...step,
        durationType: 'distance',
        durationValue:
          step.durationType === 'distance' ? step.durationValue ?? 1 : isStride ? 100 : 1,
        durationUnit:
          step.durationType === 'distance' ? step.durationUnit ?? unit : isStride ? 'm' : unit,
      });
    } else if (nextType === 'time') {
      onChange({
        ...step,
        durationType: 'time',
        durationValue: step.durationType === 'time' ? step.durationValue ?? 300 : isStride ? 25 : 300,
      });
    } else {
      onChange({ ...step, durationType: 'open', durationValue: undefined });
    }
  };

  const handleTargetTypeChange = (nextType: RunTargetType) => {
    if (nextType === 'power_zone') {
      onChange({ ...step, target: { type: 'power_zone', powerZone: step.target.powerZone ?? 3 } });
    } else if (nextType === 'power_range') {
      onChange({
        ...step,
        target: {
          type: 'power_range',
          powerLowWatts: step.target.powerLowWatts ?? Math.round(defaultFtp * 0.85),
          powerHighWatts: step.target.powerHighWatts ?? Math.round(defaultFtp * 0.95),
        },
      });
    } else if (nextType === 'pace_zone') {
      onChange({ ...step, target: { type: 'pace_zone', paceZone: step.target.paceZone ?? 'threshold' } });
    } else if (nextType === 'pace_range') {
      onChange({
        ...step,
        target: { type: 'pace_range', fastSecPerKm: resolvedFast, slowSecPerKm: resolvedSlow },
      });
    } else if (nextType === 'hr_zone') {
      onChange({ ...step, target: { type: 'hr_zone', hrZone: step.target.hrZone ?? 2 } });
    } else if (nextType === 'hr_range') {
      onChange({
        ...step,
        target: {
          type: 'hr_range',
          hrLowBpm: step.target.hrLowBpm ?? 140,
          hrHighBpm: step.target.hrHighBpm ?? 155,
        },
      });
    } else if (nextType === 'rpe') {
      onChange({
        ...step,
        target: {
          type: 'rpe',
          rpeMin: step.target.rpeMin ?? 6,
          rpeMax: step.target.rpeMax ?? 7,
        },
      });
    } else {
      onChange({ ...step, target: { type: 'open' } });
    }
  };

  return (
    <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-2.5 space-y-2 text-[11px]">
      <div className="flex items-center gap-1.5">
        <select
          value={step.intensity}
          onChange={(e) => onChange({ ...step, intensity: e.target.value as RunStepIntensity })}
          className="h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
        >
          <option value="warmup">Warmup</option>
          <option value="active">{isBike ? 'Ride' : 'Run'}</option>
          <option value="recovery">Recovery</option>
          <option value="rest">Rest</option>
          <option value="cooldown">Cooldown</option>
        </select>
        <input
          type="text"
          value={step.label ?? ''}
          onChange={(e) => onChange({ ...step, label: e.target.value })}
          placeholder="Step name (e.g. 800m Fast)"
          className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]"
        />
        {canDelete && onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400 shrink-0"
            aria-label="Remove step"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Duration row */}
      <div className="flex items-center gap-1.5">
        <select
          value={step.durationType}
          onChange={(e) => handleDurationTypeChange(e.target.value as RunStepDurationType)}
          className="h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-medium"
        >
          <option value="distance">Distance</option>
          <option value="time">Time</option>
          <option value="open">Open / Lap</option>
        </select>

        {step.durationType === 'distance' && (
          <>
            <input
              type="number"
              min={0.01}
              step="any"
              inputMode="decimal"
              value={step.durationValue ?? ''}
              onChange={(e) => {
                if (e.target.value === '') {
                  onChange({ ...step, durationValue: undefined });
                  return;
                }
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed) && parsed >= 0) {
                  onChange({ ...step, durationValue: parsed });
                }
              }}
              onBlur={() => {
                if (!step.durationValue || step.durationValue <= 0) {
                  onChange({
                    ...step,
                    durationValue: step.durationUnit === 'm' ? 400 : 1,
                  });
                }
              }}
              className="w-20 h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold tabular-nums"
            />
            <select
              value={step.durationUnit ?? unit}
              onChange={(e) =>
                onChange({ ...step, durationUnit: e.target.value as RunStepDistanceUnit })
              }
              className="h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
            >
              <option value="mi">mi</option>
              <option value="km">km</option>
              <option value="m">m</option>
            </select>
          </>
        )}

        {step.durationType === 'time' && (
          <div className="flex items-center gap-1">
            <input
              key={`dur-${step.id}-${step.durationValue ?? 300}`}
              type="text"
              defaultValue={formatPaceClock(step.durationValue ?? 300)}
              onBlur={(e) => {
                const parsed = parseTimeToSec(e.target.value);
                if (parsed) {
                  onChange({ ...step, durationValue: parsed });
                } else {
                  const mins = Number(e.target.value);
                  if (Number.isFinite(mins) && mins > 0) {
                    onChange({ ...step, durationValue: Math.round(mins * 60) });
                  }
                }
              }}
              placeholder="MM:SS"
              className="w-20 h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold tabular-nums"
            />
            <span className="text-[var(--text-muted)]">mm:ss</span>
          </div>
        )}
      </div>

      {/* Target row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={step.target.type}
          onChange={(e) => handleTargetTypeChange(e.target.value as RunTargetType)}
          className="h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-medium"
        >
          {(isBike || step.target.type === 'power_zone' || step.target.type === 'power_range') && (
            <>
              <option value="power_zone">Power Zone</option>
              <option value="power_range">Custom Watts</option>
            </>
          )}
          {(!isBike || step.target.type === 'pace_zone' || step.target.type === 'pace_range') && (
            <>
              <option value="pace_zone">Pace Zone</option>
              <option value="pace_range">Custom Pace</option>
            </>
          )}
          <option value="hr_zone">HR Zone</option>
          <option value="hr_range">HR BPM Range</option>
          <option value="rpe">RPE Effort</option>
          <option value="open">Open / Feel</option>
        </select>

        {step.target.type === 'power_zone' && (
          <select
            value={step.target.powerZone ?? 2}
            onChange={(e) =>
              onChange({
                ...step,
                target: { type: 'power_zone', powerZone: Number(e.target.value) || 2 },
              })
            }
            className="flex-1 min-w-[130px] h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
          >
            {[1, 2, 3, 4, 5, 6, 7].map((z) => {
              const meta = CYCLING_POWER_ZONE_META[z];
              const wattsSuffix = cyclingFtpWatts
                ? ` (${Math.round(cyclingFtpWatts * meta.lowPct)}–${Math.round(
                    cyclingFtpWatts * meta.highPct
                  )} W)`
                : ` (${meta.desc})`;
              return (
                <option key={z} value={z}>
                  Z{z} {meta.shortLabel.replace(/^Z\d\s*/, '')}
                  {wattsSuffix}
                </option>
              );
            })}
          </select>
        )}

        {step.target.type === 'power_range' && (
          <div className="flex items-center gap-1 tabular-nums">
            <input
              type="number"
              min={40}
              max={1500}
              value={step.target.powerLowWatts ?? Math.round(defaultFtp * 0.85)}
              onChange={(e) =>
                onChange({
                  ...step,
                  target: {
                    ...step.target,
                    type: 'power_range',
                    powerLowWatts: Number(e.target.value) || 150,
                    powerHighWatts: step.target.powerHighWatts ?? Math.round(defaultFtp * 0.95),
                  },
                })
              }
              className="w-16 h-8 px-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
            />
            <span>–</span>
            <input
              type="number"
              min={40}
              max={1500}
              value={step.target.powerHighWatts ?? Math.round(defaultFtp * 0.95)}
              onChange={(e) =>
                onChange({
                  ...step,
                  target: {
                    ...step.target,
                    type: 'power_range',
                    powerLowWatts: step.target.powerLowWatts ?? Math.round(defaultFtp * 0.85),
                    powerHighWatts: Number(e.target.value) || 200,
                  },
                })
              }
              className="w-16 h-8 px-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
            />
            <span className="text-[var(--text-muted)]">W</span>
          </div>
        )}

        {step.target.type === 'pace_zone' && (
          <select
            value={step.target.paceZone ?? 'easy'}
            onChange={(e) =>
              onChange({
                ...step,
                target: { type: 'pace_zone', paceZone: e.target.value as PaceZoneId },
              })
            }
            className="flex-1 min-w-[130px] h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
          >
            {PACE_ZONE_ORDER.map((z) => {
              const bounds = paceProfile?.zones[z];
              const paceSuffix = bounds
                ? ` (${formatPaceClock(secPerKmToDisplaySec(bounds.fastSecPerKm, unit))}–${formatPaceClock(secPerKmToDisplaySec(bounds.slowSecPerKm, unit))} /${unit})`
                : '';
              return (
                <option key={z} value={z}>
                  {PACE_ZONE_META[z].shortLabel}
                  {paceSuffix}
                </option>
              );
            })}
          </select>
        )}

        {step.target.type === 'pace_range' && (
          <div className="flex items-center gap-1 tabular-nums">
            <input
              key={`pr-f-${step.id}-${unit}-${resolvedFast}`}
              type="text"
              defaultValue={formatPaceClock(secPerKmToDisplaySec(resolvedFast, unit))}
              onBlur={(e) => {
                const sec = parseTimeToSec(e.target.value);
                if (!sec) return;
                onChange({
                  ...step,
                  target: {
                    ...step.target,
                    type: 'pace_range',
                    fastSecPerKm: displaySecToSecPerKm(sec, unit),
                    slowSecPerKm: resolvedSlow,
                  },
                });
              }}
              className="w-16 h-8 px-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
            />
            <span>–</span>
            <input
              key={`pr-s-${step.id}-${unit}-${resolvedSlow}`}
              type="text"
              defaultValue={formatPaceClock(secPerKmToDisplaySec(resolvedSlow, unit))}
              onBlur={(e) => {
                const sec = parseTimeToSec(e.target.value);
                if (!sec) return;
                onChange({
                  ...step,
                  target: {
                    ...step.target,
                    type: 'pace_range',
                    fastSecPerKm: resolvedFast,
                    slowSecPerKm: displaySecToSecPerKm(sec, unit),
                  },
                });
              }}
              className="w-16 h-8 px-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
            />
            <span className="text-[var(--text-muted)]">/{unit}</span>
          </div>
        )}

        {step.target.type === 'hr_zone' && (
          <select
            value={step.target.hrZone ?? 2}
            onChange={(e) =>
              onChange({
                ...step,
                target: { type: 'hr_zone', hrZone: Number(e.target.value) || 2 },
              })
            }
            className="h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
          >
            {[1, 2, 3, 4, 5].map((z) => (
              <option key={z} value={z}>
                Zone {z}
              </option>
            ))}
          </select>
        )}

        {step.target.type === 'hr_range' && (
          <div className="flex items-center gap-1 tabular-nums">
            <input
              type="number"
              min={60}
              max={220}
              value={step.target.hrLowBpm ?? 140}
              onChange={(e) =>
                onChange({
                  ...step,
                  target: {
                    ...step.target,
                    type: 'hr_range',
                    hrLowBpm: Number(e.target.value) || 140,
                    hrHighBpm: step.target.hrHighBpm ?? 155,
                  },
                })
              }
              className="w-16 h-8 px-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
            />
            <span>–</span>
            <input
              type="number"
              min={60}
              max={230}
              value={step.target.hrHighBpm ?? 155}
              onChange={(e) =>
                onChange({
                  ...step,
                  target: {
                    ...step.target,
                    type: 'hr_range',
                    hrLowBpm: step.target.hrLowBpm ?? 140,
                    hrHighBpm: Number(e.target.value) || 155,
                  },
                })
              }
              className="w-16 h-8 px-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
            />
            <span className="text-[var(--text-muted)]">bpm</span>
          </div>
        )}

        {step.target.type === 'rpe' && (
          <div className="flex items-center gap-1 tabular-nums">
            <span className="text-[var(--text-muted)]">RPE</span>
            <input
              type="number"
              min={1}
              max={10}
              value={step.target.rpeMin ?? 6}
              onChange={(e) =>
                onChange({
                  ...step,
                  target: {
                    type: 'rpe',
                    rpeMin: Math.max(1, Math.min(10, Number(e.target.value) || 6)),
                    rpeMax: step.target.rpeMax ?? 7,
                  },
                })
              }
              className="w-12 h-8 px-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
            />
            <span>–</span>
            <input
              type="number"
              min={1}
              max={10}
              value={step.target.rpeMax ?? 7}
              onChange={(e) =>
                onChange({
                  ...step,
                  target: {
                    type: 'rpe',
                    rpeMin: step.target.rpeMin ?? 6,
                    rpeMax: Math.max(1, Math.min(10, Number(e.target.value) || 7)),
                  },
                })
              }
              className="w-12 h-8 px-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function RunWorkoutModal({
  initialWorkout,
  defaultDate,
  defaultSport = 'run',
  allowRun = true,
  allowBike = false,
  unit,
  paceProfile,
  cyclingFtpWatts,
  onSave,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const initialSport: 'run' | 'bike' =
    initialWorkout?.sport === 'bike'
      ? 'bike'
      : initialWorkout?.sport === 'run'
      ? 'run'
      : defaultSport === 'bike' && allowBike
      ? 'bike'
      : allowRun
      ? 'run'
      : allowBike
      ? 'bike'
      : 'run';
  const [sport, setSport] = useState<'run' | 'bike'>(initialSport);
  const templates = sport === 'bike' ? BIKE_WORKOUT_TEMPLATES : RUN_WORKOUT_TEMPLATES;
  const defaultTemplate = templates[0];
  const [title, setTitle] = useState(initialWorkout?.title ?? defaultTemplate.title);
  const [scheduledDate, setScheduledDate] = useState(
    initialWorkout?.scheduledDate ?? defaultDate
  );
  const [runCategory, setRunCategory] = useState<RunCategory>(
    initialWorkout?.runCategory ?? defaultTemplate.runCategory
  );
  const [priority, setPriority] = useState<RunPriority>(
    initialWorkout?.priority ?? defaultTemplate.priority
  );
  const [notes, setNotes] = useState(initialWorkout?.notes ?? '');
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(
    Boolean(initialWorkout?.reminderEnabled)
  );
  const [reminderTime, setReminderTime] = useState<string>(
    initialWorkout?.reminderTime ?? '07:00'
  );
  const [saving, setSaving] = useState(false);
  const {
    supported: notifSupported,
    permission: notifPermission,
    platform: notifPlatform,
  } = useNotificationStatus();
  const [steps, setSteps] = useState<RunWorkoutNode[]>(
    initialWorkout?.steps && initialWorkout.steps.length > 0
      ? initialWorkout.steps
      : defaultTemplate.buildSteps(unit)
  );

  const totals = useMemo(
    () => estimateRunWorkoutTotals(steps, paceProfile, sport),
    [steps, paceProfile, sport]
  );

  const handleSwitchSport = (nextSport: 'run' | 'bike') => {
    if (nextSport === sport || initialWorkout) return;
    setSport(nextSport);
    const nextTpl =
      (nextSport === 'bike' ? BIKE_WORKOUT_TEMPLATES : RUN_WORKOUT_TEMPLATES)[0];
    setTitle(nextTpl.title);
    setRunCategory(nextTpl.runCategory);
    setPriority(nextTpl.priority);
    setSteps(nextTpl.buildSteps(unit));
  };

  const applyTemplate = (templateId: string) => {
    const preset = templates.find((t) => t.id === templateId);
    if (!preset) return;
    setTitle(preset.title);
    setRunCategory(preset.runCategory);
    setPriority(preset.priority);
    setSteps(preset.buildSteps(unit));
  };

  const moveNode = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= steps.length) return;
    const copy = [...steps];
    const [picked] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, picked);
    setSteps(copy);
  };

  const addRepeatBlock = () => {
    setSteps([
      ...steps,
      {
        kind: 'repeat',
        id: createRunStepId(),
        repeatCount: sport === 'bike' ? 3 : 4,
        steps:
          sport === 'bike'
            ? [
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
              ]
            : [
                {
                  kind: 'step',
                  id: createRunStepId(),
                  label: 'Interval',
                  intensity: 'active',
                  durationType: 'distance',
                  durationValue: 400,
                  durationUnit: 'm',
                  target: { type: 'pace_zone', paceZone: 'interval' },
                },
                {
                  kind: 'step',
                  id: createRunStepId(),
                  label: 'Recovery Jog',
                  intensity: 'recovery',
                  durationType: 'time',
                  durationValue: 90,
                  target: { type: 'open' },
                },
              ],
      },
    ]);
  };

  const addStridesBlock = () => {
    setSteps([...steps, createStridesRepeatBlock(4)]);
  };

  const sanitizeLeaf = (leaf: RunLeafStep): RunLeafStep =>
    leaf.durationType === 'distance' && (!leaf.durationValue || leaf.durationValue <= 0)
      ? { ...leaf, durationValue: leaf.durationUnit === 'm' ? 400 : 1 }
      : leaf;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (reminderEnabled && notifSupported && notifPermission === 'default') {
        await requestNotificationPermission().catch(() => {});
      }
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone ||
        'America/Indiana/Indianapolis';
      const cleanTitle = title.trim() || (sport === 'bike' ? 'Planned Ride' : 'Planned Run');
      const sanitizedSteps: RunWorkoutNode[] = steps.map((node) =>
        node.kind === 'step'
          ? sanitizeLeaf(node)
          : { ...node, steps: node.steps.map(sanitizeLeaf) }
      );
      const sanitizedTotals = estimateRunWorkoutTotals(sanitizedSteps, paceProfile, sport);
      const now = new Date().toISOString();
      await onSave({
        ...(initialWorkout ?? {}),
        id: initialWorkout?.id ?? `plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        scheduledDate,
        sport,
        title: cleanTitle,
        notes: notes.trim(),
        status: initialWorkout?.status ?? 'planned',
        runCategory,
        priority,
        estimatedDistanceMeters: sanitizedTotals.distanceMeters,
        estimatedDurationSec: sanitizedTotals.durationSec,
        steps: sanitizedSteps,
        reminderEnabled,
        reminderTime: reminderEnabled ? reminderTime : null,
        reminderTimezone: reminderEnabled ? tz : null,
        reminderSentAt: reminderEnabled ? initialWorkout?.reminderSentAt ?? null : null,
        updatedAt: now,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-no-ptr="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">
              {initialWorkout
                ? sport === 'bike'
                  ? 'Edit Planned Ride'
                  : 'Edit Planned Run'
                : sport === 'bike'
                ? 'Schedule Cycling Workout'
                : 'Schedule Run Workout'}
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Shapes strength readiness &amp; syncs directly to Garmin, Wahoo &amp; watch .fit files
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close run modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4 safe-bottom text-xs">
          {!initialWorkout && allowRun && allowBike && (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-surface)] p-1">
              <button
                type="button"
                onClick={() => handleSwitchSport('run')}
                className={`h-8 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
                  sport === 'run'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Footprints className="h-3.5 w-3.5" />
                Run
              </button>
              <button
                type="button"
                onClick={() => handleSwitchSport('bike')}
                className={`h-8 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
                  sport === 'bike'
                    ? 'bg-[var(--blue)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Bike className="h-3.5 w-3.5" />
                Bike / Cycling
              </button>
            </div>
          )}

          {!initialWorkout && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
                Quick Templates
              </span>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-semibold shrink-0 hover:border-[var(--accent)]"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1 sm:col-span-2">
              <span className="font-medium text-[var(--text-secondary)] block">Workout Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Track Intervals (6 × 800m)"
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-semibold"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">Scheduled Date</span>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">Category</span>
              <select
                value={runCategory}
                onChange={(e) => {
                  const cat = e.target.value as RunCategory;
                  setRunCategory(cat);
                  const found = CATEGORIES.find((c) => c.id === cat);
                  if (found) setPriority(found.defaultPriority);
                }}
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Priority Pill */}
          <div className="space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">
              Hybrid Strength Impact
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--bg-surface)] p-1">
              {PRIORITIES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPriority(p.id)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold transition ${
                    priority === p.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Structured Steps */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs">Workout Steps</span>
              <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                Est. {formatDistanceMeters(totals.distanceMeters, unit)} ·{' '}
                {formatDuration(totals.durationSec)}
              </span>
            </div>

            <div className="space-y-2">
              {steps.map((node, idx) => {
                const isStridesBlock =
                  node.kind === 'repeat' &&
                  node.steps.some((s) => (s.label ?? '').toLowerCase().includes('stride'));
                return (
                  <div
                    key={node.id}
                    className="rounded-xl bg-[var(--bg-surface)] p-2.5 space-y-2 border border-[var(--border-subtle)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        {node.kind === 'repeat'
                          ? isStridesBlock
                            ? `Strides #${idx + 1}`
                            : `Repeat Block #${idx + 1}`
                          : `Step #${idx + 1}`}
                      </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveNode(idx, -1)}
                        className="h-6 w-6 rounded bg-[var(--bg-card)] flex items-center justify-center disabled:opacity-35"
                        aria-label="Move step up"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === steps.length - 1}
                        onClick={() => moveNode(idx, 1)}
                        className="h-6 w-6 rounded bg-[var(--bg-card)] flex items-center justify-center disabled:opacity-35"
                        aria-label="Move step down"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      {steps.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSteps(steps.filter((s) => s.id !== node.id))}
                          className="h-6 w-6 rounded bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                          aria-label="Delete block"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {node.kind === 'step' ? (
                    <LeafStepEditor
                      step={node}
                      sport={sport}
                      unit={unit}
                      paceProfile={paceProfile}
                      cyclingFtpWatts={cyclingFtpWatts}
                      canDelete={false}
                      onChange={(updated) =>
                        setSteps(steps.map((n) => (n.id === node.id ? updated : n)))
                      }
                    />
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-1.5 font-semibold">
                          {isStridesBlock ? (
                            <Zap className="h-3.5 w-3.5 text-[var(--accent)]" />
                          ) : (
                            <Repeat className="h-3.5 w-3.5 text-[var(--accent)]" />
                          )}
                          <span>{isStridesBlock ? 'Strides' : 'Repeat'}</span>
                          <input
                            type="number"
                            min={2}
                            max={30}
                            value={node.repeatCount}
                            onChange={(e) => {
                              const nextCount = Math.max(
                                2,
                                Math.min(30, Number(e.target.value) || 2)
                              );
                              setSteps(
                                steps.map((n) =>
                                  n.id === node.id && n.kind === 'repeat'
                                    ? { ...n, repeatCount: nextCount }
                                    : n
                                )
                              );
                            }}
                            className="w-14 h-7 px-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-center font-bold tabular-nums"
                          />
                          <span>times</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setSteps(
                              steps.map((n) =>
                                n.id === node.id && n.kind === 'repeat'
                                  ? { ...n, steps: [...n.steps, createDefaultLeaf(unit, sport)] }
                                  : n
                              )
                            )
                          }
                          className="text-[11px] font-semibold text-[var(--accent)] flex items-center gap-0.5"
                        >
                          <Plus className="h-3 w-3" />
                          Sub-step
                        </button>
                      </div>

                      <div className="space-y-1.5 pl-2 border-l-2 border-[var(--accent)]/40">
                        {node.steps.map((child) => (
                          <LeafStepEditor
                            key={child.id}
                            step={child}
                            sport={sport}
                            unit={unit}
                            paceProfile={paceProfile}
                            cyclingFtpWatts={cyclingFtpWatts}
                            canDelete={node.steps.length > 1}
                            onChange={(updatedChild) =>
                              setSteps(
                                steps.map((n) =>
                                  n.id === node.id && n.kind === 'repeat'
                                    ? {
                                        ...n,
                                        steps: n.steps.map((c) =>
                                          c.id === child.id ? updatedChild : c
                                        ),
                                      }
                                    : n
                                )
                              )
                            }
                            onDelete={() =>
                              setSteps(
                                steps.map((n) =>
                                  n.id === node.id && n.kind === 'repeat'
                                    ? {
                                        ...n,
                                        steps: n.steps.filter((c) => c.id !== child.id),
                                      }
                                    : n
                                )
                              )
                            }
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                );
              })}
            </div>

            <div className={`grid ${sport === 'bike' ? 'grid-cols-2' : 'grid-cols-3'} gap-2`}>
              <button
                type="button"
                onClick={() => setSteps([...steps, createDefaultLeaf(unit, sport)])}
                className="h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-semibold flex items-center justify-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Step
              </button>
              <button
                type="button"
                onClick={addRepeatBlock}
                className="h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-semibold flex items-center justify-center gap-1"
              >
                <Repeat className="h-3.5 w-3.5 text-[var(--accent)]" />
                Add Repeat
              </button>
              {sport !== 'bike' && (
                <button
                  type="button"
                  onClick={addStridesBlock}
                  className="h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-semibold flex items-center justify-center gap-1"
                >
                  <Zap className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Add Strides
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <Bell
                  className={`h-4 w-4 mt-0.5 shrink-0 ${
                    reminderEnabled ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    Send Reminder Notification?
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
                    Sends a phone alert (native app) and in-app banner at the chosen time.
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
                className="h-4 w-4 mt-0.5 accent-[var(--accent)] shrink-0"
              />
            </label>

            {reminderEnabled && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Reminder Time
                  </label>
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={(e) => {
                      if (e.target.value) setReminderTime(e.target.value);
                    }}
                    aria-label="Run reminder time"
                    className="h-8 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 text-xs font-semibold tabular-nums text-[var(--text-primary)]"
                  />
                </div>
                {notifPermission === 'denied' && (
                  <p className="text-[11px] text-[var(--amber)] leading-snug">
                    {notifPlatform === 'ios'
                      ? 'Phone alerts are blocked — enable Notifications in iOS Settings → Foundry → Notifications.'
                      : notifPlatform === 'android'
                      ? 'Phone alerts are blocked — enable Notifications in Android Settings → Apps → Foundry → Notifications.'
                      : 'Browser alerts are blocked in site settings — in-app reminder banners will still appear.'}
                  </p>
                )}
              </div>
            )}
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">
              Coach / Athlete Notes (optional)
            </span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Fueling cues, track lanes, strides afterward..."
              className="w-full p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs resize-none"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm disabled:opacity-50"
          >
            {saving
              ? 'Saving…'
              : initialWorkout
              ? 'Save Workout Changes'
              : 'Add to Plan Calendar'}
          </button>
        </form>
      </div>
    </div>
  );
}
