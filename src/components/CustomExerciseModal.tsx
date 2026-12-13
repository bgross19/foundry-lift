import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { EQUIPMENT_CATEGORIES, EQUIPMENT_LABELS, MUSCLE_LABELS } from '../data/splits';
import { useBackHandler } from '../lib/useBackHandler';
import type {
  EquipmentKey,
  ExerciseCategory,
  ExerciseDef,
  LoadType,
  MovementPattern,
  MuscleGroup,
} from '../types/workout';

interface Props {
  initialExercise?: ExerciseDef | null;
  showRunnerOption?: boolean;
  onSave: (exercise: ExerciseDef) => void;
  onClose: () => void;
}

const MUSCLES = Object.keys(MUSCLE_LABELS) as MuscleGroup[];

const PATTERN_BY_MUSCLE: Record<MuscleGroup, MovementPattern> = {
  quads: 'squat',
  hamstrings: 'hinge',
  glutes: 'hinge',
  calves: 'calf',
  chest: 'horizontal_push',
  shoulders: 'vertical_push',
  back: 'horizontal_pull',
  biceps: 'biceps',
  triceps: 'triceps',
  core: 'core',
  neck: 'neck',
};

export function CustomExerciseModal({
  initialExercise,
  showRunnerOption = false,
  onSave,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [name, setName] = useState(initialExercise?.name ?? '');
  const [category, setCategory] = useState<ExerciseCategory>(
    initialExercise?.category ?? 'compound'
  );
  const [loadType, setLoadType] = useState<LoadType>(
    initialExercise?.loadType ?? 'dumbbell'
  );
  const [primaryMuscles, setPrimaryMuscles] = useState<MuscleGroup[]>(
    initialExercise?.primaryMuscles ?? ['quads']
  );
  const [requiredEquipment, setRequiredEquipment] = useState<EquipmentKey[]>(
    initialExercise?.requiredEquipment ?? ['dumbbell']
  );
  const [runnerFriendly, setRunnerFriendly] = useState(
    initialExercise?.runnerFriendly ?? true
  );
  const [formCue, setFormCue] = useState(initialExercise?.formCue ?? '');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const toggleMuscle = (m: MuscleGroup) => {
    if (primaryMuscles.includes(m)) {
      if (primaryMuscles.length <= 1) return;
      setPrimaryMuscles(primaryMuscles.filter((x) => x !== m));
    } else {
      setPrimaryMuscles([...primaryMuscles, m]);
    }
  };

  const toggleEquipment = (eq: EquipmentKey) => {
    if (requiredEquipment.includes(eq)) {
      if (requiredEquipment.length <= 1) return;
      setRequiredEquipment(requiredEquipment.filter((x) => x !== eq));
    } else {
      setRequiredEquipment([...requiredEquipment, eq]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    const id =
      initialExercise?.id ??
      `custom_${cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 28)}_${Date.now().toString(36)}`;

    const pattern =
      initialExercise?.movementPattern ??
      PATTERN_BY_MUSCLE[primaryMuscles[0]] ??
      'core';

    onSave({
      id,
      name: cleanName,
      category,
      movementPattern: pattern,
      primaryMuscles,
      secondaryMuscles: initialExercise?.secondaryMuscles ?? [],
      requiredEquipment,
      loadType,
      ...(loadType === 'dumbbell' && initialExercise?.dumbbellMode
        ? { dumbbellMode: initialExercise.dumbbellMode }
        : {}),
      runnerFriendly,
      formCue: formCue.trim() || 'Control the eccentric and keep 1–2 reps in reserve.',
      isCustom: true,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label={initialExercise ? 'Edit Custom Exercise' : 'Create Custom Exercise'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">
              {initialExercise ? 'Edit Custom Exercise' : 'Create Custom Exercise'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Saved to your library & synced across devices
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4 safe-bottom">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Exercise Name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Zercher Squat, Copenhagen Plank, Belt Squat"
              className="w-full h-11 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">Category</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['compound', 'isolation'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`h-10 rounded-xl font-semibold capitalize border ${
                      category === cat
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <label className="space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">Load Type</span>
              <select
                value={loadType}
                onChange={(e) => setLoadType(e.target.value as LoadType)}
                className="w-full h-10 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-medium"
              >
                <option value="barbell">Barbell (Plate Calc)</option>
                <option value="dumbbell">Dumbbell / Kettlebell (per hand)</option>
                <option value="bodyweight_plus">Bodyweight + Load (BW+)</option>
                <option value="band">Band</option>
                <option value="machine">Machine / Cable</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)] block">
              Primary Muscles
            </span>
            <div className="flex flex-wrap gap-1.5">
              {MUSCLES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMuscle(m)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    primaryMuscles.includes(m)
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  {MUSCLE_LABELS[m]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[var(--text-secondary)] block">
              Required Equipment
            </span>
            <div className="space-y-2">
              {EQUIPMENT_CATEGORIES.map((cat) => (
                <div key={cat.id} className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {cat.label}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {cat.keys.map((eq) => (
                      <button
                        key={eq}
                        type="button"
                        onClick={() => toggleEquipment(eq)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                          requiredEquipment.includes(eq)
                            ? 'bg-[var(--blue)] text-white'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {EQUIPMENT_LABELS[eq]}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {showRunnerOption && (
            <label className="flex items-center justify-between text-xs py-1 cursor-pointer">
              <span className="font-medium">Runner-friendly (low joint/DOMS stress)</span>
              <input
                type="checkbox"
                checked={runnerFriendly}
                onChange={(e) => setRunnerFriendly(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
          )}

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Form Cue (optional)</span>
            <input
              type="text"
              value={formCue}
              onChange={(e) => setFormCue(e.target.value)}
              placeholder="e.g. Brace hard, pause 1s at bottom..."
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs"
            />
          </label>

          <button
            type="submit"
            className="w-full h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm"
          >
            {initialExercise ? 'Save Changes' : 'Save Custom Exercise'}
          </button>
        </form>
      </div>
    </div>
  );
}
