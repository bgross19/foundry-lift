import { useMemo, useState } from 'react';
import { ArrowLeft, Calculator, ShieldCheck } from 'lucide-react';
import {
  EXPERIENCE_LEVEL_OPTIONS,
  estimateStartingWeights,
  type EstimatorGender,
  type ExperienceLevel,
} from '../engine/startingWeights';
import type { StartingWeightBaselines, Units } from '../types/workout';

interface Props {
  initialUnits: Units;
  hasExistingEstimates?: boolean;
  onApply: (result: { baselines: StartingWeightBaselines; units: Units }) => void;
  onSkip: (units: Units) => void;
  onBack?: () => void;
  onResetDefaults?: () => void;
}

const GENDER_OPTIONS: Array<{ id: EstimatorGender; label: string }> = [
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' },
  { id: 'unspecified', label: 'Prefer not to say' },
];

export function StartingWeightEstimatorForm({
  initialUnits,
  hasExistingEstimates = false,
  onApply,
  onSkip,
  onBack,
  onResetDefaults,
}: Props) {
  // Strictly ephemeral local state — discarded on unmount and never saved or synced
  const [units, setUnits] = useState<Units>(initialUnits);
  const [gender, setGender] = useState<EstimatorGender>('unspecified');
  const [heightFeet, setHeightFeet] = useState<string>('5');
  const [heightInches, setHeightInches] = useState<string>('9');
  const [heightCm, setHeightCm] = useState<string>('175');
  const [bodyWeight, setBodyWeight] = useState<string>('');
  const [experience, setExperience] = useState<ExperienceLevel>('novice');

  const parsedWeight = Number(bodyWeight);
  const parsedHeightIn =
    units === 'kg'
      ? (Number(heightCm) || 0) / 2.54
      : (Number(heightFeet) || 0) * 12 + (Number(heightInches) || 0);

  const isValid =
    Number.isFinite(parsedWeight) &&
    parsedWeight > 0 &&
    Number.isFinite(parsedHeightIn) &&
    parsedHeightIn >= 40 &&
    parsedHeightIn <= 96;

  const preview = useMemo(() => {
    if (!isValid) return null;
    return estimateStartingWeights({
      gender,
      heightInches: parsedHeightIn,
      bodyWeight: parsedWeight,
      units,
      experience,
    });
  }, [isValid, gender, parsedHeightIn, parsedWeight, units, experience]);

  const handleToggleUnits = (nextUnits: Units) => {
    if (nextUnits === units) return;
    if (nextUnits === 'kg') {
      const ft = heightFeet.trim() === '' ? 5 : Number(heightFeet);
      const inc = heightInches.trim() === '' ? 0 : Number(heightInches);
      const totalIn =
        (Number.isFinite(ft) ? ft : 5) * 12 + (Number.isFinite(inc) ? inc : 0);
      setHeightCm(String(Math.round(totalIn * 2.54)));
      if (parsedWeight > 0) {
        setBodyWeight(String(Math.round(parsedWeight / 2.20462)));
      }
    } else {
      const rawCm = heightCm.trim() === '' ? 175 : Number(heightCm);
      const totalIn = Math.round((Number.isFinite(rawCm) ? rawCm : 175) / 2.54);
      setHeightFeet(String(Math.floor(totalIn / 12)));
      setHeightInches(String(totalIn % 12));
      if (parsedWeight > 0) {
        setBodyWeight(String(Math.round(parsedWeight * 2.20462)));
      }
    }
    setUnits(nextUnits);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="h-9 w-9 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
              aria-label="Back to previous step"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Calculator className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-extrabold leading-tight">
              Estimate Starting Weights
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Optional — tailor your first-session weights automatically
            </p>
          </div>
        </div>
      </div>

      {/* Explicit One-Time / Zero-Storage Privacy Guarantee */}
      <div className="rounded-xl border border-[var(--emerald)]/35 bg-[var(--emerald-soft)] p-3 flex items-start gap-2.5 text-xs">
        <ShieldCheck className="h-4 w-4 text-[var(--emerald)] shrink-0 mt-0.5" />
        <div className="text-[var(--text-primary)] leading-relaxed">
          <span className="font-bold">Privacy note:</span> Your gender, height, weight, and
          experience level are used <span className="font-semibold">once in memory</span> right
          now to estimate safe starting loads. This personal info is{' '}
          <span className="font-semibold">never saved or sent anywhere</span>, and you can skip
          this step.
        </div>
      </div>

      {/* Units toggle + Gender */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Gender
          </span>
          <div className="flex rounded-lg bg-[var(--bg-surface)] p-0.5 text-[11px] font-semibold">
            {(['lbs', 'kg'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => handleToggleUnits(u)}
                className={`px-2.5 py-0.5 rounded ${
                  units === u
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {u.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {GENDER_OPTIONS.map((opt) => {
            const active = gender === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGender(opt.id)}
                className={`h-9 px-2 rounded-xl border text-xs font-semibold transition ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 text-[var(--text-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Height & Body Weight */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block mb-1.5">
            Height ({units === 'kg' ? 'cm' : 'ft / in'})
          </span>
          {units === 'kg' ? (
            <input
              type="number"
              inputMode="numeric"
              min={120}
              max={230}
              value={heightCm}
              onChange={(e) => setHeightCm(e.target.value)}
              placeholder="175"
              aria-label="Height in centimeters"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-semibold tabular-nums focus:outline-none focus:border-[var(--accent)]"
            />
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <div className="relative">
                <input
                  type="number"
                  inputMode="numeric"
                  min={4}
                  max={7}
                  value={heightFeet}
                  onChange={(e) => setHeightFeet(e.target.value)}
                  aria-label="Height feet"
                  className="w-full h-10 pl-2.5 pr-6 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-semibold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-[var(--text-muted)]">
                  ft
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={11}
                  value={heightInches}
                  onChange={(e) => setHeightInches(e.target.value)}
                  aria-label="Height inches"
                  className="w-full h-10 pl-2.5 pr-6 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-semibold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-[var(--text-muted)]">
                  in
                </span>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block mb-1.5">
              Weight ({units})
            </span>
            <input
              type="number"
              inputMode="decimal"
              min={units === 'kg' ? 30 : 60}
              max={units === 'kg' ? 250 : 500}
              value={bodyWeight}
              onChange={(e) => setBodyWeight(e.target.value)}
              placeholder={units === 'kg' ? 'e.g. 78' : 'e.g. 170'}
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-semibold tabular-nums focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
        </div>
      </div>

      {/* Experience Level */}
      <div className="space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
          Level of Weightlifting Experience
        </span>
        <div className="grid grid-cols-1 gap-1.5">
          {EXPERIENCE_LEVEL_OPTIONS.map((lvl) => {
            const active = experience === lvl.id;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setExperience(lvl.id)}
                className={`w-full text-left rounded-xl px-3 py-2 border transition ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60'
                }`}
              >
                <div className="text-xs font-bold">{lvl.label}</div>
                <div className="text-[11px] text-[var(--text-muted)]">{lvl.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Preview */}
      {preview && (
        <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-xs space-y-1 tabular-nums">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Estimated First-Session Weights
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 font-semibold">
            <span>
              Squat ~{preview.barbellLower} {units}
            </span>
            <span>
              Bench ~{preview.barbellUpperPush} {units}
            </span>
            <span>
              DB Press ~{preview.dumbbellCompound} {units} ea
            </span>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="space-y-2 pt-1">
        <button
          type="button"
          disabled={!preview}
          onClick={() => {
            if (!preview) return;
            onApply({ baselines: preview, units });
          }}
          className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white font-bold text-sm transition"
        >
          {preview ? 'Apply Estimated Weights' : `Enter weight (${units}) to estimate`}
        </button>

        <button
          type="button"
          onClick={() => onSkip(units)}
          className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)]"
        >
          Skip (Use Standard Default Weights)
        </button>

        {hasExistingEstimates && onResetDefaults && (
          <button
            type="button"
            onClick={onResetDefaults}
            className="w-full py-1 text-[11px] text-[var(--text-muted)] underline"
          >
            Clear custom estimates & restore default weights
          </button>
        )}
      </div>
    </div>
  );
}
