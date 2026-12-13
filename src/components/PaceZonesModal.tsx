import { useState } from 'react';
import { Calculator, X } from 'lucide-react';
import {
  buildPaceProfileFromThreshold,
  calculateThresholdPaceFromRace,
  displaySecToSecPerKm,
  formatPaceClock,
  formatRaceClock,
  PACE_ZONE_META,
  PACE_ZONE_ORDER,
  parseTimeToSec,
  RACE_DISTANCE_LABELS,
  secPerKmToDisplaySec,
} from '../engine/runningZones';
import type {
  PaceZoneId,
  RaceDistanceKey,
  RunDistanceUnit,
  RunningPaceProfile,
} from '../types/running';
import { useBackHandler } from '../lib/useBackHandler';

interface Props {
  initialProfile: RunningPaceProfile | null | undefined;
  initialUnit: RunDistanceUnit;
  onSave: (profile: RunningPaceProfile | null, unit: RunDistanceUnit) => void;
  onClose: () => void;
}

const RACE_KEYS: RaceDistanceKey[] = ['5k', '10k', 'half', 'marathon'];

function defaultDraftProfile(profile: RunningPaceProfile | null | undefined): RunningPaceProfile {
  if (profile) return profile;
  // Default 1:40 half / ~4:32/km threshold baseline so fields start populated cleanly
  return buildPaceProfileFromThreshold(272, {
    source: 'race',
    raceDistance: 'half',
    raceTimeSec: 100 * 60,
  });
}

export function PaceZonesModal({ initialProfile, initialUnit, onSave, onClose }: Props) {
  useBackHandler(onClose);
  const initialDraft = defaultDraftProfile(initialProfile);
  const [unit, setUnit] = useState<RunDistanceUnit>(initialUnit);
  const [mode, setMode] = useState<'race' | 'threshold'>(
    initialDraft.source === 'threshold' ? 'threshold' : 'race'
  );
  const [raceDist, setRaceDist] = useState<RaceDistanceKey>(
    initialDraft.raceDistance ?? 'half'
  );
  const [raceTimeText, setRaceTimeText] = useState<string>(
    initialDraft.raceTimeSec ? formatRaceClock(initialDraft.raceTimeSec) : '1:40:00'
  );
  const [thresholdText, setThresholdText] = useState<string>(
    formatPaceClock(secPerKmToDisplaySec(initialDraft.thresholdSecPerKm, initialUnit))
  );
  const [profile, setProfile] = useState<RunningPaceProfile>(initialDraft);
  const [calcError, setCalcError] = useState<string | null>(null);

  const handleChangeUnit = (nextUnit: RunDistanceUnit) => {
    setUnit(nextUnit);
    setThresholdText(
      formatPaceClock(secPerKmToDisplaySec(profile.thresholdSecPerKm, nextUnit))
    );
  };

  const handleCompute = () => {
    setCalcError(null);
    if (mode === 'race') {
      const sec = parseTimeToSec(raceTimeText);
      if (!sec) {
        setCalcError('Enter race time as MM:SS or H:MM:SS (e.g. 22:30 or 1:42:00).');
        return;
      }
      const thr = calculateThresholdPaceFromRace(raceDist, sec);
      const next = buildPaceProfileFromThreshold(thr, {
        source: 'race',
        raceDistance: raceDist,
        raceTimeSec: sec,
      });
      setProfile(next);
      setThresholdText(formatPaceClock(secPerKmToDisplaySec(thr, unit)));
    } else {
      const displaySec = parseTimeToSec(thresholdText);
      if (!displaySec) {
        setCalcError(`Enter threshold pace as M:SS (per /${unit}).`);
        return;
      }
      const thr = displaySecToSecPerKm(displaySec, unit);
      setProfile(buildPaceProfileFromThreshold(thr, { source: 'threshold' }));
    }
  };

  const handleZoneBoundEdit = (
    zone: PaceZoneId,
    bound: 'fastSecPerKm' | 'slowSecPerKm',
    raw: string
  ) => {
    const parsedDisplay = parseTimeToSec(raw);
    if (!parsedDisplay) return;
    const secPerKm = displaySecToSecPerKm(parsedDisplay, unit);
    setProfile((prev) => ({
      ...prev,
      source: 'manual',
      zones: {
        ...prev.zones,
        [zone]: {
          ...prev.zones[zone],
          [bound]: secPerKm,
        },
      },
      updatedAt: new Date().toISOString(),
    }));
  };

  return (
    <div
      data-no-ptr="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h3 className="text-base font-bold">Training Pace Zones</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Auto-fills pace targets on watch `.fit` exports & run builder
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close pace zones"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 safe-bottom text-xs">
          {/* Distance Unit */}
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-secondary)]">Display Run Unit</span>
            <div className="flex rounded-xl bg-[var(--bg-surface)] p-1 font-semibold">
              {(['mi', 'km'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => handleChangeUnit(u)}
                  className={`px-3 py-1 rounded-lg transition ${
                    unit === u
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  /{u}
                </button>
              ))}
            </div>
          </div>

          {/* Anchor Method */}
          <div className="rounded-xl bg-[var(--bg-surface)] p-3 space-y-3">
            <div className="flex rounded-xl bg-[var(--bg-card)] p-1 font-semibold">
              <button
                type="button"
                onClick={() => setMode('race')}
                className={`flex-1 py-1.5 rounded-lg transition ${
                  mode === 'race'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                From Recent Race
              </button>
              <button
                type="button"
                onClick={() => setMode('threshold')}
                className={`flex-1 py-1.5 rounded-lg transition ${
                  mode === 'threshold'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                From Threshold Pace
              </button>
            </div>

            {mode === 'race' ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)] block">Distance</span>
                  <select
                    value={raceDist}
                    onChange={(e) => setRaceDist(e.target.value as RaceDistanceKey)}
                    className="w-full h-10 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                  >
                    {RACE_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {RACE_DISTANCE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)] block">
                    Finish Time (MM:SS or H:MM:SS)
                  </span>
                  <input
                    type="text"
                    value={raceTimeText}
                    onChange={(e) => setRaceTimeText(e.target.value)}
                    placeholder="22:30 or 1:40:00"
                    className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-bold tabular-nums"
                  />
                </label>
              </div>
            ) : (
              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)] block">
                  Threshold Pace (M:SS per /{unit})
                </span>
                <input
                  type="text"
                  value={thresholdText}
                  onChange={(e) => setThresholdText(e.target.value)}
                  placeholder={unit === 'mi' ? '7:05' : '4:24'}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-bold tabular-nums"
                />
              </label>
            )}

            {calcError && <p className="text-[11px] text-[var(--amber)]">{calcError}</p>}

            <button
              type="button"
              onClick={handleCompute}
              className="w-full h-9 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] font-bold hover:border-[var(--accent)]"
            >
              Calculate Zones
            </button>
          </div>

          {/* 5 Pace Zones Editable List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span className="font-semibold uppercase tracking-wider">Computed Zones (/{unit})</span>
              <span>Edit bounds inline if desired</span>
            </div>
            {PACE_ZONE_ORDER.map((z) => {
              const meta = PACE_ZONE_META[z];
              const bounds = profile.zones[z];
              return (
                <div
                  key={z}
                  className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold">{meta.shortLabel}</div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                      {meta.description}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 tabular-nums">
                    <input
                      key={`${z}-fast-${unit}-${bounds.fastSecPerKm}`}
                      type="text"
                      defaultValue={formatPaceClock(secPerKmToDisplaySec(bounds.fastSecPerKm, unit))}
                      onBlur={(e) => handleZoneBoundEdit(z, 'fastSecPerKm', e.target.value)}
                      aria-label={`${meta.shortLabel} fast pace`}
                      className="w-14 h-8 px-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
                    />
                    <span className="text-[var(--text-muted)]">–</span>
                    <input
                      key={`${z}-slow-${unit}-${bounds.slowSecPerKm}`}
                      type="text"
                      defaultValue={formatPaceClock(secPerKmToDisplaySec(bounds.slowSecPerKm, unit))}
                      onBlur={(e) => handleZoneBoundEdit(z, 'slowSecPerKm', e.target.value)}
                      aria-label={`${meta.shortLabel} slow pace`}
                      className="w-14 h-8 px-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-2 pt-1">
            {initialProfile && (
              <button
                type="button"
                onClick={() => onSave(null, unit)}
                className="h-11 px-3 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] font-semibold"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => onSave({ ...profile, updatedAt: new Date().toISOString() }, unit)}
              className="flex-1 h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm"
            >
              Save Pace Zones
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
