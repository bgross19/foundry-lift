import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  ChevronDown,
  ChevronUp,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { EXERCISES } from '../data/exercises';
import { DEFAULT_SETTINGS } from '../data/splits';
import {
  EXPERIENCE_LEVEL_OPTIONS,
  estimateStartingWeights,
  estimateStartingWeightsFromBigThree,
  getEstimatedStartingWeightForExercise,
  type EstimatorGender,
  type ExperienceLevel,
} from '../engine/startingWeights';
import type { StartingWeightBaselines, Units, UserSettings } from '../types/workout';

interface Props {
  initialUnits: Units;
  hasExistingEstimates?: boolean;
  initialBaselines?: StartingWeightBaselines | null;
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

const KEY_ADVANCED_OTHER_IDS = [
  'bb_ohp',
  'bb_incline_bench',
  'bb_bent_row',
  'bb_rdl',
  'leg_press',
  'lat_pulldown',
  'db_bench_press',
  'db_single_arm_row',
  'db_seated_ohp',
  'bb_curl',
] as const;

export function StartingWeightEstimatorForm({
  initialUnits,
  hasExistingEstimates = false,
  initialBaselines = null,
  onApply,
  onSkip,
  onBack,
  onResetDefaults,
}: Props) {
  const existingOverrides = initialBaselines?.exerciseOverrides ?? {};
  const hasInitialBigThree = Boolean(
    existingOverrides.bb_bench_press ||
      existingOverrides.bb_back_squat ||
      existingOverrides.bb_conventional_dl
  );

  const [mode, setMode] = useState<'quick' | 'advanced'>(
    hasInitialBigThree ? 'advanced' : 'quick'
  );

  // Quick estimate strictly ephemeral local state — discarded on unmount and never saved or synced
  const [units, setUnits] = useState<Units>(initialUnits);
  const [gender, setGender] = useState<EstimatorGender>('unspecified');
  const [heightFeet, setHeightFeet] = useState<string>('5');
  const [heightInches, setHeightInches] = useState<string>('9');
  const [heightCm, setHeightCm] = useState<string>('175');
  const [bodyWeight, setBodyWeight] = useState<string>('');
  const [experience, setExperience] = useState<ExperienceLevel>('novice');

  // Advanced Mode state (Big 3 inputs + per-lift customization)
  const [benchInput, setBenchInput] = useState<string>(() =>
    existingOverrides.bb_bench_press ? String(existingOverrides.bb_bench_press) : ''
  );
  const [squatInput, setSquatInput] = useState<string>(() =>
    existingOverrides.bb_back_squat ? String(existingOverrides.bb_back_squat) : ''
  );
  const [deadliftInput, setDeadliftInput] = useState<string>(() =>
    existingOverrides.bb_conventional_dl ? String(existingOverrides.bb_conventional_dl) : ''
  );
  const [derivedBaselines, setDerivedBaselines] = useState<StartingWeightBaselines | null>(
    initialBaselines
  );
  const [customOverrides, setCustomOverrides] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(existingOverrides)) {
      if (
        k !== 'bb_bench_press' &&
        k !== 'bb_back_squat' &&
        k !== 'bb_conventional_dl' &&
        v > 0
      ) {
        out[k] = String(v);
      }
    }
    return out;
  });
  const [showOtherLifts, setShowOtherLifts] = useState<boolean>(hasInitialBigThree);
  const [liftQuery, setLiftQuery] = useState<string>('');

  const parsedWeight = Number(bodyWeight);
  const parsedHeightIn =
    units === 'kg'
      ? (Number(heightCm) || 0) / 2.54
      : (Number(heightFeet) || 0) * 12 + (Number(heightInches) || 0);

  const isValidQuick =
    Number.isFinite(parsedWeight) &&
    parsedWeight > 0 &&
    Number.isFinite(parsedHeightIn) &&
    parsedHeightIn >= 40 &&
    parsedHeightIn <= 96;

  const preview = useMemo(() => {
    if (!isValidQuick) return null;
    return estimateStartingWeights({
      gender,
      heightInches: parsedHeightIn,
      bodyWeight: parsedWeight,
      units,
      experience,
    });
  }, [isValidQuick, gender, parsedHeightIn, parsedWeight, units, experience]);

  const parsedBench = Number(benchInput);
  const parsedSquat = Number(squatInput);
  const parsedDeadlift = Number(deadliftInput);

  const bigThreeEstimated = useMemo(
    () =>
      estimateStartingWeightsFromBigThree({
        benchPress: Number.isFinite(parsedBench) && parsedBench > 0 ? parsedBench : null,
        backSquat: Number.isFinite(parsedSquat) && parsedSquat > 0 ? parsedSquat : null,
        deadlift:
          Number.isFinite(parsedDeadlift) && parsedDeadlift > 0 ? parsedDeadlift : null,
        units,
      }),
    [parsedBench, parsedSquat, parsedDeadlift, units]
  );

  const activeAdvancedBaselines = bigThreeEstimated ?? derivedBaselines;

  const weightedExercises = useMemo(
    () =>
      EXERCISES.filter(
        (ex) =>
          ex.loadType !== 'bodyweight_plus' &&
          ex.loadType !== 'band' &&
          ex.movementPattern !== 'mobility' &&
          ex.movementPattern !== 'physical_therapy' &&
          ex.id !== 'bb_bench_press' &&
          ex.id !== 'bb_back_squat' &&
          ex.id !== 'bb_conventional_dl'
      ),
    []
  );

  const displayedOtherLifts = useMemo(() => {
    const q = liftQuery.trim().toLowerCase();
    if (!q) {
      const byId = new Map(weightedExercises.map((ex) => [ex.id, ex]));
      const defaults = KEY_ADVANCED_OTHER_IDS.map((id) => byId.get(id)).filter(
        (ex): ex is NonNullable<typeof ex> => Boolean(ex)
      );
      return defaults;
    }
    return weightedExercises
      .filter((ex) => ex.name.toLowerCase().includes(q))
      .slice(0, 18);
  }, [liftQuery, weightedExercises]);

  const tempSettingsForPreview: UserSettings = useMemo(
    () => ({
      ...DEFAULT_SETTINGS,
      units,
      barbellWeight: units === 'kg' ? 20 : 45,
    }),
    [units]
  );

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

  const handleEstimateFromBigThree = () => {
    if (!bigThreeEstimated) return;
    setDerivedBaselines(bigThreeEstimated);
    setShowOtherLifts(true);
  };

  const buildFinalAdvancedBaselines = (): StartingWeightBaselines | null => {
    const base: StartingWeightBaselines | null =
      activeAdvancedBaselines ??
      (Object.values(customOverrides).some((v) => Number(v) > 0)
        ? estimateStartingWeights({
            gender: 'unspecified',
            heightInches: 69,
            bodyWeight: units === 'kg' ? 75 : 165,
            units,
            experience: 'novice',
          })
        : null);
    if (!base) return null;

    const mergedOverrides: Record<string, number> = {
      ...(base.exerciseOverrides ?? {}),
    };
    for (const [id, rawVal] of Object.entries(customOverrides)) {
      const n = Number(rawVal);
      if (Number.isFinite(n) && n > 0) {
        mergedOverrides[id] = n;
      }
    }

    return {
      ...base,
      exerciseOverrides:
        Object.keys(mergedOverrides).length > 0 ? mergedOverrides : undefined,
    };
  };

  const customOverrideCount = Object.values(customOverrides).filter(
    (v) => Number(v) > 0
  ).length;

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
            {mode === 'advanced' ? (
              <SlidersHorizontal className="h-4 w-4" />
            ) : (
              <Calculator className="h-4 w-4" />
            )}
          </div>
          <div>
            <h2 className="text-base font-extrabold leading-tight">
              Starting Weights
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {mode === 'advanced'
                ? 'Enter Big 3 weights & customize individual lifts'
                : 'Optional — estimate safe first-session weights automatically'}
            </p>
          </div>
        </div>
      </div>

      {/* Mode Switch + Units toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5 text-xs font-bold flex-1">
          <button
            type="button"
            onClick={() => setMode('quick')}
            className={`h-8 rounded-lg transition ${
              mode === 'quick'
                ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Quick Estimate
          </button>
          <button
            type="button"
            onClick={() => setMode('advanced')}
            className={`h-8 rounded-lg transition ${
              mode === 'advanced'
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Advanced Mode
          </button>
        </div>

        <div className="flex rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5 text-[11px] font-semibold shrink-0">
          {(['lbs', 'kg'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => handleToggleUnits(u)}
              className={`px-2.5 h-8 rounded-lg ${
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

      {mode === 'quick' ? (
        <>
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

          {/* Gender */}
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Gender
            </span>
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
                Clear custom estimates &amp; restore default weights
              </button>
            )}
          </div>
        </>
      ) : (
        /* ==================== ADVANCED MODE ==================== */
        <div className="space-y-3.5 text-xs">
          <div className="rounded-xl bg-[var(--bg-surface)]/80 border border-[var(--border-subtle)] p-3 space-y-2.5">
            <div>
              <div className="text-xs font-bold text-[var(--text-primary)]">
                Your Big 3 Working Weights ({units}, ~6–10 reps)
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Fill in one, two, or all three — then estimate every other lift automatically or
                customize individual exercises below.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                  Bench Press
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={units === 'kg' ? 2.5 : 5}
                  value={benchInput}
                  onChange={(e) => setBenchInput(e.target.value)}
                  placeholder={units === 'kg' ? '60' : '135'}
                  aria-label="Bench Press starting weight"
                  className="w-full h-10 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-bold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                  Back Squat
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={units === 'kg' ? 2.5 : 5}
                  value={squatInput}
                  onChange={(e) => setSquatInput(e.target.value)}
                  placeholder={units === 'kg' ? '85' : '185'}
                  aria-label="Back Squat starting weight"
                  className="w-full h-10 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-bold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                  Deadlift
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={units === 'kg' ? 2.5 : 5}
                  value={deadliftInput}
                  onChange={(e) => setDeadliftInput(e.target.value)}
                  placeholder={units === 'kg' ? '100' : '225'}
                  aria-label="Deadlift starting weight"
                  className="w-full h-10 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-bold tabular-nums focus:outline-none focus:border-[var(--accent)]"
                />
              </label>
            </div>

            <button
              type="button"
              disabled={!bigThreeEstimated}
              onClick={handleEstimateFromBigThree}
              className="w-full h-9 rounded-xl bg-[var(--blue)] text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Estimate All Other Lifts from Big 3
            </button>
          </div>

          {activeAdvancedBaselines && (
            <div className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)] flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
              <span className="font-semibold text-[var(--text-primary)]">Derived:</span>
              <span>
                Squat/Hinge {activeAdvancedBaselines.barbellLower} {units}
              </span>
              <span>
                Row {activeAdvancedBaselines.barbellUpperPull} {units}
              </span>
              <span>
                DB {activeAdvancedBaselines.dumbbellCompound} {units}
              </span>
              <span>
                Machine {activeAdvancedBaselines.machineBase} {units}
              </span>
            </div>
          )}

          {/* Customize Other Lifts accordion */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOtherLifts((v) => !v)}
              className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left"
            >
              <span className="font-bold text-xs text-[var(--text-primary)]">
                Customize Other Lifts
                {customOverrideCount > 0 ? ` (${customOverrideCount} custom)` : ''}
              </span>
              {showOtherLifts ? (
                <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
              )}
            </button>

            {showOtherLifts && (
              <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-[var(--border-subtle)]">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={liftQuery}
                    onChange={(e) => setLiftQuery(e.target.value)}
                    placeholder="Search any lift (e.g. OHP, RDL, Leg Press, Curl)..."
                    aria-label="Search exercises to customize"
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                  {displayedOtherLifts.map((ex) => {
                    const estVal = activeAdvancedBaselines
                      ? getEstimatedStartingWeightForExercise(
                          ex,
                          activeAdvancedBaselines,
                          tempSettingsForPreview
                        )
                      : 0;
                    const overrideRaw = customOverrides[ex.id] ?? '';
                    const isCustomized = Number(overrideRaw) > 0;
                    return (
                      <div
                        key={ex.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                            {ex.name}
                          </div>
                          {isCustomized && (
                            <span className="text-[9px] font-bold uppercase text-[var(--accent)]">
                              Custom
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step={units === 'kg' ? 2.5 : 5}
                            value={overrideRaw}
                            onChange={(e) =>
                              setCustomOverrides((prev) => ({
                                ...prev,
                                [ex.id]: e.target.value,
                              }))
                            }
                            placeholder={estVal > 0 ? String(estVal) : units}
                            aria-label={`Starting weight for ${ex.name}`}
                            className="w-18 h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-bold text-right tabular-nums focus:outline-none focus:border-[var(--accent)]"
                          />
                          <span className="text-[10px] text-[var(--text-muted)] w-5">
                            {units}
                          </span>
                          {isCustomized && (
                            <button
                              type="button"
                              onClick={() =>
                                setCustomOverrides((prev) => {
                                  const next = { ...prev };
                                  delete next[ex.id];
                                  return next;
                                })
                              }
                              aria-label={`Clear custom weight for ${ex.name}`}
                              className="h-6 w-6 rounded-md bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {displayedOtherLifts.length === 0 && (
                    <div className="text-[11px] text-[var(--text-muted)] text-center py-3">
                      No matching weighted lifts found.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={!activeAdvancedBaselines && customOverrideCount === 0}
              onClick={() => {
                const finalBaselines = buildFinalAdvancedBaselines();
                if (!finalBaselines) return;
                onApply({ baselines: finalBaselines, units });
              }}
              className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white font-bold text-sm transition"
            >
              {activeAdvancedBaselines || customOverrideCount > 0
                ? 'Apply Custom Starting Weights'
                : `Enter Bench, Squat, or Deadlift (${units})`}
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
                Clear custom estimates &amp; restore default weights
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
