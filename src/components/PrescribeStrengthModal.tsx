import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Dumbbell,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { buildExerciseMap, getAllExercises } from '../data/exercises';
import { MUSCLE_LABELS } from '../data/splits';
import {
  buildWorkoutSnapshotFromPrescription,
  expandCoachExerciseDates,
} from '../engine/coachPrescription';
import { isTimedExercise } from '../lib/liftDetail';
import { useBackHandler } from '../lib/useBackHandler';
import type { PrescribedExerciseDraft } from '../types/coach';
import type { PlannedWorkoutSport } from '../types/running';
import type { ExerciseDef, Units, Workout } from '../types/workout';

export interface PrescribedStrengthSessionItem {
  sport: PlannedWorkoutSport;
  strengthDayKey: string;
  title: string;
  scheduledDate: string;
  coachComment: string;
  strengthSnapshot?: Workout | null;
}

interface Props {
  targetLabel: string;
  defaultDate: string;
  units: Units;
  customExercises?: ExerciseDef[];
  onSave: (payload: { sessions: PrescribedStrengthSessionItem[] }) => void;
  onClose: () => void;
}

const STRENGTH_FOCUSES: Array<{
  dayKey: string;
  sport: PlannedWorkoutSport;
  label: string;
  defaultTitle: string;
}> = [
  { dayKey: 'legs', sport: 'strength', label: 'Legs & Posterior Chain', defaultTitle: 'Strength: Legs' },
  { dayKey: 'push', sport: 'strength', label: 'Upper Push', defaultTitle: 'Strength: Push' },
  { dayKey: 'pull', sport: 'strength', label: 'Upper Pull', defaultTitle: 'Strength: Pull' },
  {
    dayKey: 'runner_lower',
    sport: 'strength',
    label: 'Lower Stability & Power',
    defaultTitle: 'Lower Stability & Power',
  },
  {
    dayKey: 'runner_upper',
    sport: 'strength',
    label: 'Upper Posture & Trunk',
    defaultTitle: 'Upper Posture & Trunk',
  },
  {
    dayKey: 'full_a',
    sport: 'strength',
    label: 'Full Body Balanced',
    defaultTitle: 'Full Body Strength',
  },
  {
    dayKey: 'mobility',
    sport: 'mobility',
    label: 'Stretching & Mobility',
    defaultTitle: 'Stretching & Mobility',
  },
];

type LibraryFilter = 'all' | 'strength' | 'mobility' | 'core';
const DAY_CHIPS = [
  { dow: 1, label: 'Mon' },
  { dow: 2, label: 'Tue' },
  { dow: 3, label: 'Wed' },
  { dow: 4, label: 'Thu' },
  { dow: 5, label: 'Fri' },
  { dow: 6, label: 'Sat' },
  { dow: 0, label: 'Sun' },
];

export function PrescribeStrengthModal({
  targetLabel,
  defaultDate,
  units,
  customExercises = [],
  onSave,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [mode, setMode] = useState<'exercises' | 'split_day'>('exercises');

  // Shared scheduling + notes
  const [scheduledDate, setScheduledDate] = useState(defaultDate);
  const [coachComment, setCoachComment] = useState('');

  // Mode 1: Exercise-level builder state
  const [sessionSport, setSessionSport] = useState<'strength' | 'mobility'>('strength');
  const [exerciseTitle, setExerciseTitle] = useState('Coach Strength Session');
  const [drafts, setDrafts] = useState<PrescribedExerciseDraft[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKind, setFilterKind] = useState<LibraryFilter>('all');
  const [repeatWeekly, setRepeatWeekly] = useState(false);
  const [repeatWeeks, setRepeatWeeks] = useState(4);
  const [weekdays, setWeekdays] = useState<number[]>(() => [
    new Date(`${defaultDate}T12:00:00`).getDay(),
  ]);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Mode 2: Auto-adaptive split day state
  const [selectedFocusKey, setSelectedFocusKey] = useState(STRENGTH_FOCUSES[3].dayKey);
  const [splitTitle, setSplitTitle] = useState(STRENGTH_FOCUSES[3].defaultTitle);

  const allExercises = useMemo(() => getAllExercises(customExercises), [customExercises]);
  const exerciseMap = useMemo(() => buildExerciseMap(customExercises), [customExercises]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allExercises
      .filter((ex) => {
        if (filterKind === 'mobility') {
          if (ex.movementPattern !== 'mobility') return false;
        } else if (filterKind === 'core') {
          if (ex.movementPattern !== 'core' && !ex.primaryMuscles.includes('core')) return false;
        } else if (filterKind === 'strength') {
          if (ex.movementPattern === 'mobility' || ex.movementPattern === 'physical_therapy') {
            return false;
          }
        }
        if (!q) return true;
        const muscles = ex.primaryMuscles
          .map((m) => MUSCLE_LABELS[m] ?? m)
          .join(' ')
          .toLowerCase();
        return (
          ex.name.toLowerCase().includes(q) ||
          muscles.includes(q) ||
          ex.movementPattern.replace(/_/g, ' ').includes(q)
        );
      })
      .slice(0, 36);
  }, [allExercises, filterKind, searchQuery]);

  const activeFocus =
    STRENGTH_FOCUSES.find((f) => f.dayKey === selectedFocusKey) ?? STRENGTH_FOCUSES[0];

  const handleAddExercise = (ex: ExerciseDef) => {
    setValidationError(null);
    const timed = isTimedExercise(ex);
    setDrafts((prev) => [
      ...prev,
      {
        exerciseId: ex.id,
        sets: timed ? 2 : ex.category === 'compound' ? 3 : 3,
        targetRepMin: timed ? 45 : ex.category === 'compound' ? 6 : 10,
        targetRepMax: timed ? 60 : ex.category === 'compound' ? 8 : 12,
        targetWeight: null,
        loadInstruction: '',
        restSec: timed ? 45 : ex.category === 'compound' ? 150 : 75,
        supersetGroup: null,
        coachCue: '',
      },
    ]);
  };

  const updateDraft = (idx: number, patch: Partial<PrescribedExerciseDraft>) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const moveDraft = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= drafts.length) return;
    setDrafts((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      return next;
    });
  };

  const toggleWeekday = (dow: number) => {
    setWeekdays((prev) => {
      if (prev.includes(dow)) {
        return prev.length > 1 ? prev.filter((d) => d !== dow) : prev;
      }
      return [...prev, dow];
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'split_day') {
      onSave({
        sessions: [
          {
            sport: activeFocus.sport,
            strengthDayKey: activeFocus.dayKey,
            title: splitTitle.trim() || activeFocus.defaultTitle,
            scheduledDate,
            coachComment: coachComment.trim(),
            strengthSnapshot: null,
          },
        ],
      });
      return;
    }

    if (drafts.length === 0) {
      setValidationError('Add at least one exercise from the library below.');
      return;
    }

    const dates = expandCoachExerciseDates({
      startDate: scheduledDate,
      repeatWeekly,
      weekdays,
      weeks: repeatWeeks,
    });
    const finalTitle =
      exerciseTitle.trim() ||
      (sessionSport === 'mobility' ? 'Coach Mobility Session' : 'Coach Strength Session');
    const dayKey = sessionSport === 'mobility' ? 'mobility' : 'custom';

    const sessions: PrescribedStrengthSessionItem[] = dates.map((dStr) => ({
      sport: sessionSport,
      strengthDayKey: dayKey,
      title: finalTitle,
      scheduledDate: dStr,
      coachComment: coachComment.trim(),
      strengthSnapshot: buildWorkoutSnapshotFromPrescription({
        title: finalTitle,
        dayKey,
        splitId: 'custom',
        exercises: drafts,
        exerciseMap,
        notes: coachComment.trim(),
      }),
    }));

    onSave({ sessions });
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
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Dumbbell className="h-4 w-4 text-[var(--accent)] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">Prescribe Exercises / Session</h3>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                For {targetLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
            aria-label="Close prescribe exercises modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Toggle */}
        <div className="px-4 pt-3 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-surface)] text-xs">
            <button
              type="button"
              onClick={() => setMode('exercises')}
              className={`h-8 rounded-lg font-bold transition flex items-center justify-center gap-1.5 ${
                mode === 'exercises'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Dumbbell className="h-3.5 w-3.5" />
              Build Exercise List
            </button>
            <button
              type="button"
              onClick={() => setMode('split_day')}
              className={`h-8 rounded-lg font-bold transition flex items-center justify-center gap-1.5 ${
                mode === 'split_day'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Adaptive Split Day
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 space-y-4 text-xs safe-bottom">
          {mode === 'exercises' ? (
            <>
              <div className="grid sm:grid-cols-3 gap-2.5">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="font-medium text-[var(--text-secondary)] block">
                    Session Title
                  </span>
                  <input
                    type="text"
                    required
                    value={exerciseTitle}
                    onChange={(e) => setExerciseTitle(e.target.value)}
                    placeholder="e.g. Upper Push + Core Stability"
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium text-[var(--text-secondary)] block">
                    Session Type
                  </span>
                  <select
                    value={sessionSport}
                    onChange={(e) => {
                      const next = e.target.value as 'strength' | 'mobility';
                      setSessionSport(next);
                      if (
                        exerciseTitle === 'Coach Strength Session' &&
                        next === 'mobility'
                      ) {
                        setExerciseTitle('Coach Mobility Session');
                      } else if (
                        exerciseTitle === 'Coach Mobility Session' &&
                        next === 'strength'
                      ) {
                        setExerciseTitle('Coach Strength Session');
                      }
                    }}
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                  >
                    <option value="strength">Strength / Lifts</option>
                    <option value="mobility">Mobility Flow</option>
                  </select>
                </label>
              </div>

              {/* Prescribed Exercises Stack */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--text-primary)]">
                    Prescribed Exercises ({drafts.length})
                  </span>
                  {drafts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDrafts([])}
                      className="text-[11px] text-[var(--text-muted)] hover:text-red-400"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {drafts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 p-3 text-center text-[var(--text-muted)]">
                    Pick exercises from the library below to specify exact sets, reps/holds, weight targets &amp; cues.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {drafts.map((item, idx) => {
                      const def = exerciseMap[item.exerciseId];
                      const timed = def ? isTimedExercise(def) : false;
                      return (
                        <div
                          key={`${item.exerciseId}-${idx}`}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-xs truncate">
                              {idx + 1}. {def?.name ?? item.exerciseId}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveDraft(idx, -1)}
                                className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center disabled:opacity-35"
                                aria-label="Move exercise up"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === drafts.length - 1}
                                onClick={() => moveDraft(idx, 1)}
                                className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center disabled:opacity-35"
                                aria-label="Move exercise down"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDrafts((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                                aria-label="Remove exercise"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[var(--text-muted)] block">Sets</span>
                              <input
                                type="number"
                                min={1}
                                max={10}
                                value={item.sets}
                                onChange={(e) =>
                                  updateDraft(idx, { sets: Number(e.target.value) || 1 })
                                }
                                className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] tabular-nums font-semibold"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[var(--text-muted)] block">
                                {timed ? 'Hold (s)' : 'Rep Min'}
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={180}
                                value={item.targetRepMin}
                                onChange={(e) => {
                                  const v = Number(e.target.value) || 1;
                                  updateDraft(idx, {
                                    targetRepMin: v,
                                    targetRepMax: Math.max(v, item.targetRepMax),
                                  });
                                }}
                                className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] tabular-nums font-semibold"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[var(--text-muted)] block">
                                {timed ? 'Max (s)' : 'Rep Max'}
                              </span>
                              <input
                                type="number"
                                min={item.targetRepMin}
                                max={180}
                                value={item.targetRepMax}
                                onChange={(e) =>
                                  updateDraft(idx, {
                                    targetRepMax: Math.max(
                                      item.targetRepMin,
                                      Number(e.target.value) || item.targetRepMin
                                    ),
                                  })
                                }
                                className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] tabular-nums font-semibold"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[var(--text-muted)] block">
                                Wt ({units})
                              </span>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                placeholder="Auto"
                                value={item.targetWeight ?? ''}
                                onChange={(e) =>
                                  updateDraft(idx, {
                                    targetWeight:
                                      e.target.value === '' ? null : Number(e.target.value),
                                  })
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
                                max={300}
                                step={5}
                                value={item.restSec}
                                onChange={(e) =>
                                  updateDraft(idx, { restSec: Number(e.target.value) || 60 })
                                }
                                className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] tabular-nums font-semibold"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-[var(--text-muted)] block">
                                Superset
                              </span>
                              <select
                                value={item.supersetGroup ?? ''}
                                onChange={(e) =>
                                  updateDraft(idx, {
                                    supersetGroup: e.target.value || null,
                                  })
                                }
                                className="w-full h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                              >
                                <option value="">None</option>
                                <option value="A">SS A</option>
                                <option value="B">SS B</option>
                                <option value="C">SS C</option>
                              </select>
                            </label>
                          </div>

                          <div className="grid sm:grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              value={item.loadInstruction ?? ''}
                              onChange={(e) =>
                                updateDraft(idx, { loadInstruction: e.target.value })
                              }
                              placeholder="Load guide (e.g. RPE 8, 2 RIR, 75% 1RM)"
                              className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[11px]"
                            />
                            <input
                              type="text"
                              value={item.coachCue ?? ''}
                              onChange={(e) => updateDraft(idx, { coachCue: e.target.value })}
                              placeholder="Coaching cue (e.g. 2s pause off chest)"
                              className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[11px]"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {validationError && (
                  <p className="text-[11px] font-semibold text-[var(--accent)]">
                    {validationError}
                  </p>
                )}
              </div>

              {/* Searchable Exercise Library Picker */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/45 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Exercise Library
                  </span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'strength', label: 'Strength' },
                        { id: 'mobility', label: 'Mobility' },
                        { id: 'core', label: 'Core' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFilterKind(f.id)}
                        className={`h-6 px-2 rounded-md text-[10px] font-semibold ${
                          filterKind === f.id
                            ? 'bg-[var(--accent)] text-white'
                            : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {f.label}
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
                    placeholder="Search exercises (bench press, RDL, pull-up, plank, hip...)"
                    className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs"
                  />
                </div>

                <div className="max-h-40 overflow-y-auto grid sm:grid-cols-2 gap-1.5 pr-0.5">
                  {filteredCatalog.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => handleAddExercise(ex)}
                      className="text-left rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--accent)] px-2.5 py-1.5 flex items-center justify-between gap-2 transition"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{ex.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m] ?? m).join(', ')}
                        </div>
                      </div>
                      <Plus className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Date + Optional Recurrence */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/45 p-3 space-y-2.5">
                <div className="grid sm:grid-cols-2 gap-2.5 items-end">
                  <label className="block space-y-1">
                    <span className="font-medium text-[var(--text-secondary)] block">
                      {repeatWeekly ? 'Start Date' : 'Scheduled Date'}
                    </span>
                    <input
                      type="date"
                      required
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] cursor-pointer">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Repeat weekly
                    </span>
                    <input
                      type="checkbox"
                      checked={repeatWeekly}
                      onChange={(e) => setRepeatWeekly(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                  </label>
                </div>

                {repeatWeekly && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {DAY_CHIPS.map((d) => {
                          const on = weekdays.includes(d.dow);
                          return (
                            <button
                              key={d.dow}
                              type="button"
                              onClick={() => toggleWeekday(d.dow)}
                              className={`h-7 px-2 rounded-lg text-[11px] font-bold ${
                                on
                                  ? 'bg-[var(--accent)] text-white'
                                  : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {d.label}
                            </button>
                          );
                        })}
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px]">
                        <span className="text-[var(--text-secondary)]">Weeks:</span>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={repeatWeeks}
                          onChange={(e) =>
                            setRepeatWeeks(Math.max(1, Math.min(12, Number(e.target.value) || 1)))
                          }
                          className="w-14 h-7 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold tabular-nums"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="font-medium text-[var(--text-secondary)] block">Session Focus</span>
                <select
                  value={selectedFocusKey}
                  onChange={(e) => {
                    const key = e.target.value;
                    setSelectedFocusKey(key);
                    const found = STRENGTH_FOCUSES.find((f) => f.dayKey === key);
                    if (found) setSplitTitle(found.defaultTitle);
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                >
                  {STRENGTH_FOCUSES.map((f) => (
                    <option key={f.dayKey} value={f.dayKey}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-[var(--text-secondary)] block">Display Title</span>
                <input
                  type="text"
                  required
                  value={splitTitle}
                  onChange={(e) => setSplitTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-[var(--text-secondary)] block">Scheduled Date</span>
                <input
                  type="date"
                  required
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                />
              </label>

              <p className="text-[11px] text-[var(--text-muted)] rounded-xl bg-[var(--bg-surface)] p-2.5">
                Each athlete’s Foundry app automatically swaps movements to fit their saved equipment
                (commercial, school, or home gym) and applies their personal progressive-overload
                targets.
              </p>
            </>
          )}

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">
              Coach Notes / Intent
            </span>
            <textarea
              rows={2}
              value={coachComment}
              onChange={(e) => setCoachComment(e.target.value)}
              placeholder="e.g. Control eccentric 2s, keep 1–2 reps in reserve on primary lifts..."
              className="w-full p-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] resize-none"
            />
          </label>

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm"
          >
            {mode === 'exercises' && repeatWeekly
              ? `Prescribe Exercise Series (${
                  expandCoachExerciseDates({
                    startDate: scheduledDate,
                    repeatWeekly,
                    weekdays,
                    weeks: repeatWeeks,
                  }).length
                } dates)`
              : mode === 'exercises'
              ? `Prescribe Exercises (${drafts.length})`
              : 'Prescribe Auto-Adaptive Session'}
          </button>
        </form>
      </div>
    </div>
  );
}
