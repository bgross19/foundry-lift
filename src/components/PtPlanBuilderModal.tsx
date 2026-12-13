import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  HeartPulse,
  Mail,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { buildExerciseMap, getAllExercises } from '../data/exercises';
import { MUSCLE_LABELS } from '../data/splits';
import { toLocalDateString } from '../engine/hybridPlan';
import {
  clampPtDurationWeeks,
  clampPtFrequency,
  PT_REGION_ORDER,
  PT_REGION_PRESETS,
  suggestWeekdaysForFrequency,
} from '../engine/physicalTherapy';
import { getExercisePoseMedia } from '../lib/exerciseMedia';
import { isTimedExercise } from '../lib/liftDetail';
import { useBackHandler } from '../lib/useBackHandler';
import type {
  PtPrescription,
  PtPrescriptionDraft,
  PtPrescriptionExercise,
} from '../types/ptWorkspace';
import type { ExerciseDef, PtBodyRegion } from '../types/workout';

interface Props {
  initialPrescription?: PtPrescription | null;
  initialRegion?: PtBodyRegion;
  customExercises?: ExerciseDef[];
  saving?: boolean;
  onSaveDraft: (draft: PtPrescriptionDraft) => Promise<void>;
  onSaveAndEmail: (draft: PtPrescriptionDraft) => Promise<void>;
  onClose: () => void;
}

type PtCatalogFilter = 'pt' | 'mobility' | 'all';

const WEEKDAY_CHIPS = [
  { dow: 1, label: 'Mon' },
  { dow: 2, label: 'Tue' },
  { dow: 3, label: 'Wed' },
  { dow: 4, label: 'Thu' },
  { dow: 5, label: 'Fri' },
  { dow: 6, label: 'Sat' },
  { dow: 0, label: 'Sun' },
];

export function PtPlanBuilderModal({
  initialPrescription,
  initialRegion = 'knee',
  customExercises = [],
  saving = false,
  onSaveDraft,
  onSaveAndEmail,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const exerciseMap = useMemo(() => buildExerciseMap(customExercises), [customExercises]);
  const allExercises = useMemo(() => getAllExercises(customExercises), [customExercises]);

  const seedRegion: PtBodyRegion = initialPrescription?.focusRegion ?? initialRegion;
  const seedPreset = PT_REGION_PRESETS[seedRegion] ?? PT_REGION_PRESETS.knee;

  const enrichExercises = (items: PtPrescriptionExercise[]): PtPrescriptionExercise[] =>
    items.map((item) => {
      const def = exerciseMap[item.exerciseId];
      return {
        ...item,
        exerciseName: item.exerciseName ?? def?.name ?? item.exerciseId,
        isHold: item.isHold ?? (def ? isTimedExercise(def) : false),
      };
    });

  const [patientName, setPatientName] = useState(initialPrescription?.patientName ?? '');
  const [patientEmail, setPatientEmail] = useState(initialPrescription?.patientEmail ?? '');
  const [focusRegion, setFocusRegion] = useState<PtBodyRegion>(seedRegion);
  const [programName, setProgramName] = useState(
    initialPrescription?.programName ?? seedPreset.defaultProgramName
  );
  const [sessionsPerWeek, setSessionsPerWeek] = useState(
    initialPrescription?.sessionsPerWeek ?? 3
  );
  const [durationWeeks, setDurationWeeks] = useState(
    initialPrescription?.durationWeeks ?? 6
  );
  const [startDate, setStartDate] = useState(
    initialPrescription?.startDate ?? toLocalDateString(new Date())
  );
  const [weekdays, setWeekdays] = useState<number[]>(
    initialPrescription?.weekdays?.length
      ? initialPrescription.weekdays
      : suggestWeekdaysForFrequency(initialPrescription?.sessionsPerWeek ?? 3)
  );
  const [trackPainScore, setTrackPainScore] = useState(
    initialPrescription?.trackPainScore ?? true
  );
  const [clinicianNotes, setClinicianNotes] = useState(
    initialPrescription?.clinicianNotes ?? ''
  );
  const [precautions, setPrecautions] = useState(initialPrescription?.precautions ?? '');
  const [exercises, setExercises] = useState<PtPrescriptionExercise[]>(() =>
    enrichExercises(
      initialPrescription?.exercises?.length
        ? initialPrescription.exercises
        : seedPreset.defaultExercises
    )
  );

  const [catalogFilter, setCatalogFilter] = useState<PtCatalogFilter>('pt');
  const [searchQuery, setSearchQuery] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allExercises
      .filter((ex) => {
        if (catalogFilter === 'pt' && ex.movementPattern !== 'physical_therapy') {
          return false;
        }
        if (catalogFilter === 'mobility' && ex.movementPattern !== 'mobility') {
          return false;
        }
        if (!q) return true;
        const muscles = ex.primaryMuscles
          .map((m) => MUSCLE_LABELS[m] ?? m)
          .join(' ')
          .toLowerCase();
        return ex.name.toLowerCase().includes(q) || muscles.includes(q);
      })
      .slice(0, 32);
  }, [allExercises, catalogFilter, searchQuery]);

  const applyPreset = (region: PtBodyRegion) => {
    const preset = PT_REGION_PRESETS[region];
    if (!preset) return;
    setFocusRegion(region);
    setProgramName(preset.defaultProgramName);
    setExercises(enrichExercises(preset.defaultExercises));
    setFormError(null);
  };

  const toggleWeekday = (dow: number) => {
    setWeekdays((prev) => {
      if (prev.includes(dow)) {
        return prev.length > 1 ? prev.filter((d) => d !== dow) : prev;
      }
      return [...prev, dow].sort((a, b) => a - b);
    });
  };

  const addExercise = (def: ExerciseDef) => {
    setFormError(null);
    const hold = isTimedExercise(def);
    setExercises((prev) => [
      ...prev,
      {
        exerciseId: def.id,
        exerciseName: def.name,
        isHold: hold,
        sets: 3,
        reps: hold ? 30 : 12,
        restSec: 30,
        note: '',
      },
    ]);
  };

  const updateExercise = (idx: number, patch: Partial<PtPrescriptionExercise>) => {
    setExercises((prev) => prev.map((ex, i) => (i === idx ? { ...ex, ...patch } : ex)));
  };

  const moveExercise = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= exercises.length) return;
    setExercises((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const buildDraft = (requireEmail: boolean): PtPrescriptionDraft | null => {
    if (!programName.trim()) {
      setFormError('Enter a program name.');
      return null;
    }
    if (exercises.length === 0) {
      setFormError('Include at least one prescribed PT exercise.');
      return null;
    }
    const cleanEmail = patientEmail.trim();
    if (requireEmail && (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
      setFormError('Enter a valid patient email address to send this plan.');
      return null;
    }
    setFormError(null);
    return {
      ...(initialPrescription?.id ? { id: initialPrescription.id } : {}),
      ...(initialPrescription?.shareToken ? { shareToken: initialPrescription.shareToken } : {}),
      patientName: patientName.trim(),
      patientEmail: cleanEmail,
      programName: programName.trim(),
      focusRegion,
      sessionsPerWeek: clampPtFrequency(sessionsPerWeek),
      durationWeeks: clampPtDurationWeeks(durationWeeks),
      weekdays: weekdays.length > 0 ? weekdays : suggestWeekdaysForFrequency(sessionsPerWeek),
      startDate,
      clinicianNotes: clinicianNotes.trim(),
      precautions: precautions.trim(),
      trackPainScore,
      exercises: enrichExercises(exercises),
    };
  };

  return (
    <div
      data-no-ptr="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <HeartPulse className="h-4 w-4 text-[var(--emerald)] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                {initialPrescription ? 'Edit & Re-Send PT Plan' : 'Build Physical Therapy Plan'}
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                Prescribe rehab exercises &amp; email interactive plan to patient
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close PT plan builder"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs safe-bottom">
          {/* Patient & Program Details */}
          <div className="grid sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">
                Patient Name
              </span>
              <input
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="e.g. Jordan Smith"
                className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">
                Patient Email Address
              </span>
              <input
                type="email"
                value={patientEmail}
                onChange={(e) => setPatientEmail(e.target.value)}
                placeholder="patient@example.com"
                className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="font-medium text-[var(--text-secondary)] block">
                Program Title
              </span>
              <input
                type="text"
                value={programName}
                onChange={(e) => setProgramName(e.target.value)}
                placeholder="e.g. Right Knee Patellar Tendon Phase 1"
                className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              />
            </label>
          </div>

          {/* Body Region Preset Quick-Fill */}
          <div className="space-y-1.5">
            <span className="font-medium text-[var(--text-secondary)] block">
              Quick-Fill Body Region Preset
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PT_REGION_ORDER.map((rKey) => {
                const preset = PT_REGION_PRESETS[rKey];
                const active = focusRegion === rKey;
                return (
                  <button
                    key={rKey}
                    type="button"
                    onClick={() => applyPreset(rKey)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition ${
                      active
                        ? 'bg-[var(--emerald)] text-white'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cadence & Schedule */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/45 p-3 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-[var(--text-muted)] block">Sessions / Wk</span>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={sessionsPerWeek}
                  onChange={(e) => {
                    const next = clampPtFrequency(Number(e.target.value));
                    setSessionsPerWeek(next);
                    setWeekdays(suggestWeekdaysForFrequency(next));
                  }}
                  className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-bold tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[var(--text-muted)] block">Weeks</span>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={durationWeeks}
                  onChange={(e) =>
                    setDurationWeeks(clampPtDurationWeeks(Number(e.target.value)))
                  }
                  className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-bold tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[var(--text-muted)] block">Start Date</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-1">
                {WEEKDAY_CHIPS.map((d) => {
                  const on = weekdays.includes(d.dow);
                  return (
                    <button
                      key={d.dow}
                      type="button"
                      onClick={() => toggleWeekday(d.dow)}
                      className={`h-7 px-2 rounded-lg text-[11px] font-bold ${
                        on
                          ? 'bg-[var(--emerald)] text-white'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>

              <label className="flex items-center gap-1.5 text-[11px] font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={trackPainScore}
                  onChange={(e) => setTrackPainScore(e.target.checked)}
                  className="h-4 w-4 accent-[var(--emerald)]"
                />
                <span>Track 0–10 pain check-in</span>
              </label>
            </div>
          </div>

          {/* Prescribed Exercises */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold">Prescribed Rehab Drills ({exercises.length})</span>
            </div>

            {exercises.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-center text-[var(--text-muted)]">
                Add PT or mobility drills from the library below.
              </div>
            ) : (
              <div className="space-y-2">
                {exercises.map((item, idx) => {
                  const def = exerciseMap[item.exerciseId];
                  const pose = getExercisePoseMedia(item.exerciseId, true);
                  const isHold = item.isHold ?? (def ? isTimedExercise(def) : false);
                  return (
                    <div
                      key={`${item.exerciseId}-${idx}`}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {pose && (
                            <img
                              src={pose.src}
                              alt={pose.alt}
                              className="h-9 w-12 rounded-md object-cover bg-white shrink-0 border border-[var(--border-subtle)]"
                            />
                          )}
                          <span className="font-bold text-xs truncate">
                            {idx + 1}. {item.exerciseName ?? def?.name ?? item.exerciseId}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveExercise(idx, -1)}
                            className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center disabled:opacity-35"
                            aria-label="Move drill up"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === exercises.length - 1}
                            onClick={() => moveExercise(idx, 1)}
                            className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center disabled:opacity-35"
                            aria-label="Move drill down"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExercises((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                            aria-label="Remove drill"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[var(--text-muted)] block">Sets</span>
                          <input
                            type="number"
                            min={1}
                            max={6}
                            value={item.sets}
                            onChange={(e) =>
                              updateExercise(idx, { sets: Number(e.target.value) || 1 })
                            }
                            className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] tabular-nums font-semibold"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[var(--text-muted)] block">
                            {isHold ? 'Hold (sec)' : 'Reps'}
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={180}
                            value={item.reps}
                            onChange={(e) =>
                              updateExercise(idx, { reps: Number(e.target.value) || 1 })
                            }
                            className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] tabular-nums font-semibold"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[var(--text-muted)] block">
                            Rest (s)
                          </span>
                          <input
                            type="number"
                            min={10}
                            max={180}
                            step={5}
                            value={item.restSec ?? 30}
                            onChange={(e) =>
                              updateExercise(idx, { restSec: Number(e.target.value) || 30 })
                            }
                            className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] tabular-nums font-semibold"
                          />
                        </label>
                      </div>

                      <input
                        type="text"
                        value={item.note ?? ''}
                        onChange={(e) => updateExercise(idx, { note: e.target.value })}
                        placeholder="Clinician cue (e.g. 3s slow lower, keep knee aligned over 2nd toe)"
                        className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[11px]"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Searchable Exercise Catalog */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/45 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                Add PT / Mobility Exercises
              </span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'pt', label: 'PT Library' },
                    { id: 'mobility', label: 'Mobility' },
                    { id: 'all', label: 'All' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCatalogFilter(tab.id)}
                    className={`h-6 px-2 rounded-md text-[10px] font-semibold ${
                      catalogFilter === tab.id
                        ? 'bg-[var(--emerald)] text-white'
                        : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search PT exercises (clamshell, TKE, heel drop, wall slide...)"
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs"
              />
            </div>

            <div className="max-h-36 overflow-y-auto grid sm:grid-cols-2 gap-1.5">
              {filteredCatalog.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => addExercise(ex)}
                  className="text-left rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--emerald)] px-2.5 py-1.5 flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{ex.name}</div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                      {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(', ')}
                    </div>
                  </div>
                  <Plus className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0" />
                </button>
              ))}
            </div>
          </div>

          {/* Notes & Precautions */}
          <div className="grid sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">
                Clinician Notes
              </span>
              <textarea
                rows={2}
                value={clinicianNotes}
                onChange={(e) => setClinicianNotes(e.target.value)}
                placeholder="General home program focus, progression milestones..."
                className="w-full p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] resize-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">
                Precautions / Red Flags
              </span>
              <textarea
                rows={2}
                value={precautions}
                onChange={(e) => setPrecautions(e.target.value)}
                placeholder="e.g. Keep pain <= 3/10; stop if sharp joint catching occurs."
                className="w-full p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] resize-none"
              />
            </label>
          </div>

          {formError && (
            <p className="text-xs font-semibold text-red-400">{formError}</p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row gap-2 shrink-0 safe-bottom">
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              const draft = buildDraft(false);
              if (draft) void onSaveDraft(draft);
            }}
            className="h-11 px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              const draft = buildDraft(true);
              if (draft) void onSaveAndEmail(draft);
            }}
            className="flex-1 h-11 px-4 rounded-xl bg-[var(--emerald)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
          >
            <Mail className="h-4 w-4" />
            {saving ? 'Sending Plan…' : 'Save & Email Plan to Patient'}
          </button>
        </div>
      </div>
    </div>
  );
}
