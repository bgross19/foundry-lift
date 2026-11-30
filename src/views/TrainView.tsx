import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Dumbbell,
  Link2,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { EXERCISE_MAP } from '../data/exercises';
import { MUSCLE_LABELS, SPLITS } from '../data/splits';
import { calculateMuscleFreshness, recommendNextDay } from '../engine/freshness';
import { buildWorkoutExercise, generateWorkout } from '../engine/generator';
import { formatRest } from '../lib/format';
import type {
  ExerciseDef,
  ExercisePreference,
  GymProfileId,
  MuscleGroup,
  UserSettings,
  Workout,
} from '../types/workout';
import { SwapExerciseModal } from '../components/SwapExerciseModal';

interface Props {
  settings: UserSettings;
  completedWorkouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  customMuscles: MuscleGroup[];
  onChangeCustomMuscles: (muscles: MuscleGroup[]) => void;
  onQuickSwitchGym: (profile: Exclude<GymProfileId, 'custom'>) => void;
  onUpdatePreference: (exerciseId: string, patch: Partial<ExercisePreference>) => void;
  onStartWorkout: (workout: Workout) => void;
}

const ALL_MUSCLES = Object.keys(MUSCLE_LABELS) as MuscleGroup[];

export function TrainView({
  settings,
  completedWorkouts,
  preferences,
  customMuscles,
  onChangeCustomMuscles,
  onQuickSwitchGym,
  onUpdatePreference,
  onStartWorkout,
}: Props) {
  const split = SPLITS[settings.activeSplit];
  const recommendedDay = useMemo(
    () => recommendNextDay(settings.activeSplit, completedWorkouts),
    [settings.activeSplit, completedWorkouts]
  );

  const [selectedDayKey, setSelectedDayKey] = useState<string>(recommendedDay.key);
  const [variationSeed, setVariationSeed] = useState(0);
  const [editedPreview, setEditedPreview] = useState<Workout | null>(null);
  const [swapModal, setSwapModal] = useState<{ mode: 'swap' | 'add'; targetExRowId?: string } | null>(
    null
  );

  // Keep selectedDayKey valid if user switched splits in Settings
  const activeDay =
    split.days.find((d) => d.key === selectedDayKey) ?? recommendedDay;

  const freshness = useMemo(
    () => calculateMuscleFreshness(completedWorkouts),
    [completedWorkouts]
  );

  const generatedWorkout = useMemo(() => {
    return generateWorkout({
      splitId: settings.activeSplit,
      dayKey: activeDay.key,
      customMuscles,
      settings,
      completedWorkouts,
      preferences,
      variationSeed,
    });
  }, [
    settings,
    activeDay.key,
    customMuscles,
    completedWorkouts,
    preferences,
    variationSeed,
  ]);

  const previewWorkout = editedPreview ?? generatedWorkout;

  const handleRegenerate = () => {
    setEditedPreview(null);
    setVariationSeed((s) => s + 1);
  };

  const handleSelectDay = (dayKey: string) => {
    setEditedPreview(null);
    setSelectedDayKey(dayKey);
  };

  const toggleCustomMuscle = (muscle: MuscleGroup) => {
    setEditedPreview(null);
    if (customMuscles.includes(muscle)) {
      if (customMuscles.length <= 1) return;
      onChangeCustomMuscles(customMuscles.filter((m) => m !== muscle));
    } else {
      onChangeCustomMuscles([...customMuscles, muscle]);
    }
  };

  const handleSwapOrAdd = (selected: ExerciseDef) => {
    if (!swapModal) return;
    const base = previewWorkout;

    if (swapModal.mode === 'swap' && swapModal.targetExRowId) {
      const idx = base.exercises.findIndex((e) => e.id === swapModal.targetExRowId);
      if (idx === -1) return;
      const replacement = buildWorkoutExercise(
        selected,
        idx,
        completedWorkouts,
        settings,
        idx === 0
      );
      replacement.supersetGroup = base.exercises[idx].supersetGroup;
      const next = [...base.exercises];
      next[idx] = replacement;
      setEditedPreview({ ...base, exercises: next });
    } else {
      const added = buildWorkoutExercise(
        selected,
        base.exercises.length,
        completedWorkouts,
        settings,
        false
      );
      setEditedPreview({ ...base, exercises: [...base.exercises, added] });
    }
    setSwapModal(null);
  };

  const handleRemovePreviewEx = (exRowId: string) => {
    if (previewWorkout.exercises.length <= 1) return;
    setEditedPreview({
      ...previewWorkout,
      exercises: previewWorkout.exercises
        .filter((e) => e.id !== exRowId)
        .map((e, i) => ({ ...e, orderIndex: i })),
    });
  };

  const targetMuscles =
    settings.activeSplit === 'custom' ? customMuscles : activeDay.targetMuscles;

  return (
    <div className="space-y-4 pb-28">
      {/* Split & Quick Gym Switcher */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              {split.shortName}
            </div>
            <h2 className="text-lg font-bold leading-tight mt-0.5">
              {activeDay.key === recommendedDay.key ? 'Next Up: ' : ''}
              {previewWorkout.title}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {activeDay.description}
            </p>
          </div>

          <button
            onClick={() =>
              onQuickSwitchGym(
                settings.activeGymProfile === 'school' ? 'commercial' : 'school'
              )
            }
            className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1.5 shrink-0 active:scale-95 transition"
            title="Switch Gym Equipment Profile"
          >
            <Building2 className="h-3.5 w-3.5 text-[var(--accent)]" />
            {settings.activeGymProfile === 'commercial'
              ? 'Commercial'
              : settings.activeGymProfile === 'custom'
              ? 'Custom Gym'
              : 'School Gym'}
          </button>
        </div>

        {/* Day Selector Pills */}
        {split.days.length > 1 && (
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {split.days.map((d) => {
              const active = d.key === activeDay.key;
              const isRec = d.key === recommendedDay.key;
              return (
                <button
                  key={d.key}
                  onClick={() => handleSelectDay(d.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 border transition flex items-center gap-1.5 ${
                    active
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                      : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)]'
                  }`}
                >
                  {d.shortLabel}
                  {isRec && !active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--emerald)]" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Custom Muscle Picker */}
        {settings.activeSplit === 'custom' && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
            <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-2">
              Tap muscles to train today:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_MUSCLES.map((m) => {
                const selected = customMuscles.includes(m);
                return (
                  <button
                    key={m}
                    onClick={() => toggleCustomMuscle(m)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                      selected
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {MUSCLE_LABELS[m]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Target Muscle Freshness Strip */}
        <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-2">
            <span>Target Muscle Readiness</span>
            <span>
              {previewWorkout.exercises.length} lifts · {settings.setsPerLift} sets · ~50m
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {targetMuscles.map((m) => {
              const f = freshness[m];
              const barColor =
                f.freshnessPct >= 80
                  ? 'bg-[var(--emerald)]'
                  : f.freshnessPct >= 50
                  ? 'bg-[var(--amber)]'
                  : 'bg-[var(--accent)]';
              return (
                <div key={m} className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5">
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="font-medium">{MUSCLE_LABELS[m]}</span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {f.freshnessPct}%
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-[var(--bg-card)] overflow-hidden">
                    <div
                      className={`h-full ${barColor}`}
                      style={{ width: `${f.freshnessPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Primary Start CTA + Regenerate */}
      <div className="flex gap-2">
        <button
          onClick={() =>
            onStartWorkout({
              ...previewWorkout,
              id: crypto.randomUUID(),
              startedAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            })
          }
          className="flex-1 h-13 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg shadow-[var(--accent)]/20 active:scale-[0.99] transition"
        >
          <Play className="h-5 w-5 fill-current" />
          Start Workout
        </button>
        <button
          onClick={handleRegenerate}
          className="h-13 px-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5 active:scale-95 transition"
          title="Generate a fresh variation"
        >
          <RefreshCw className="h-4 w-4 text-[var(--accent)]" />
          Shuffle
        </button>
      </div>

      {/* Generated Workout List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            Today’s Lineup (Compounds → Isolations)
          </h3>
          <button
            onClick={() => setSwapModal({ mode: 'add' })}
            className="text-xs font-semibold text-[var(--accent)] flex items-center gap-1"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Lift
          </button>
        </div>

        {previewWorkout.exercises.map((exRow) => {
          const def = EXERCISE_MAP[exRow.exerciseId];
          if (!def) return null;
          const workingSets = exRow.sets.filter((s) => !s.isWarmup);
          const firstWorking = workingSets[0];
          const isPinned = Boolean(preferences[exRow.exerciseId]?.pinned);

          return (
            <div
              key={exRow.id}
              className={`rounded-2xl border bg-[var(--bg-card)] p-3.5 flex items-center justify-between gap-3 ${
                exRow.supersetGroup
                  ? 'border-l-4 border-l-[var(--blue)] border-[var(--border-subtle)]'
                  : 'border-[var(--border-subtle)]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  {exRow.supersetGroup && (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--blue-soft)] text-[var(--blue)] flex items-center gap-1">
                      <Link2 className="h-2.5 w-2.5" />
                      SS {exRow.supersetGroup}
                    </span>
                  )}
                  <span
                    className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                      def.category === 'compound'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {def.category}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {workingSets.length} × {exRow.targetRepMin}–{exRow.targetRepMax} ·{' '}
                    {formatRest(exRow.restSec)}
                  </span>
                </div>

                <div className="font-semibold text-sm truncate">{def.name}</div>
                <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1">
                    <Dumbbell className="h-3 w-3 text-[var(--text-muted)]" />
                    {firstWorking && firstWorking.weight > 0
                      ? `Target: ${firstWorking.weight} ${settings.units} × ${firstWorking.reps}`
                      : `Target: ${firstWorking?.reps ?? exRow.targetRepMin} reps`}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() =>
                    onUpdatePreference(exRow.exerciseId, { pinned: !isPinned })
                  }
                  className={`h-9 w-9 rounded-xl flex items-center justify-center transition ${
                    isPinned
                      ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                  aria-label="Pin exercise"
                >
                  <Pin className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setSwapModal({ mode: 'swap', targetExRowId: exRow.id })}
                  className="h-9 w-9 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] flex items-center justify-center"
                  aria-label="Swap exercise"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </button>
                {previewWorkout.exercises.length > 1 && (
                  <button
                    onClick={() => handleRemovePreviewEx(exRow.id)}
                    className="h-9 w-9 rounded-xl bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-red-400 flex items-center justify-center"
                    aria-label="Remove exercise"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {swapModal && (
        <SwapExerciseModal
          mode={swapModal.mode}
          currentExerciseId={
            swapModal.targetExRowId
              ? previewWorkout.exercises.find((e) => e.id === swapModal.targetExRowId)?.exerciseId
              : undefined
          }
          excludeIds={previewWorkout.exercises.map((e) => e.exerciseId)}
          settings={settings}
          completedWorkouts={completedWorkouts}
          preferences={preferences}
          onSelect={handleSwapOrAdd}
          onClose={() => setSwapModal(null)}
        />
      )}
    </div>
  );
}
