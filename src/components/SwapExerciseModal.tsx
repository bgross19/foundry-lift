import { useEffect, useMemo, useState } from 'react';
import { Dumbbell, Pin, Plus, Search, X } from 'lucide-react';
import { buildExerciseMap, getAllExercises } from '../data/exercises';
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from '../data/splits';
import { getSwapCandidates, isExerciseAvailable } from '../engine/generator';
import { formatWeightDisplay, getExerciseHistory } from '../engine/progression';
import { getExercisePoseMedia } from '../lib/exerciseMedia';
import { isTimedExercise } from '../lib/liftDetail';
import { useBackHandler } from '../lib/useBackHandler';
import type {
  ExerciseDef,
  ExercisePreference,
  UserSettings,
  Workout,
} from '../types/workout';

interface Props {
  mode: 'swap' | 'add';
  currentExerciseId?: string;
  excludeIds: string[];
  settings: UserSettings;
  completedWorkouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  customExercises?: ExerciseDef[];
  onSelect: (exercise: ExerciseDef) => void;
  onCreateCustom?: () => void;
  onClose: () => void;
}

export function SwapExerciseModal({
  mode,
  currentExerciseId,
  excludeIds,
  settings,
  completedWorkouts,
  preferences,
  customExercises = [],
  onSelect,
  onCreateCustom,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [query, setQuery] = useState('');
  const [showUnavailable, setShowUnavailable] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const exerciseMap = useMemo(
    () => buildExerciseMap(customExercises),
    [customExercises]
  );
  const currentDef = currentExerciseId ? exerciseMap[currentExerciseId] : null;

  const lastHistoryById = useMemo(() => {
    const map: Record<string, ReturnType<typeof getExerciseHistory>[0] | undefined> = {};
    for (const ex of getAllExercises(customExercises)) {
      const h = getExerciseHistory(ex.id, completedWorkouts);
      if (h[0]) map[ex.id] = h[0];
    }
    return map;
  }, [completedWorkouts, customExercises]);

  const list = useMemo(() => {
    const all = getAllExercises(customExercises);
    const base =
      mode === 'swap' && currentExerciseId
        ? getSwapCandidates(
            currentExerciseId,
            excludeIds,
            settings,
            preferences,
            showUnavailable,
            customExercises
          )
        : all.filter((ex) => {
            if (excludeIds.includes(ex.id)) return false;
            if (!showUnavailable && !isExerciseAvailable(ex, settings.equipment)) return false;
            return true;
          });

    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (ex) =>
        ex.name.toLowerCase().includes(q) ||
        ex.primaryMuscles.some((m) => MUSCLE_LABELS[m].toLowerCase().includes(q)) ||
        ex.category.includes(q)
    );
  }, [
    mode,
    currentExerciseId,
    excludeIds,
    settings,
    preferences,
    showUnavailable,
    customExercises,
    query,
  ]);

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'swap' ? `Swap ${currentDef?.name ?? 'Exercise'}` : 'Add Exercise'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[86vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">
              {mode === 'swap' ? `Swap ${currentDef?.name ?? 'Exercise'}` : 'Add Exercise'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {mode === 'swap'
                ? 'Ranked by matching pattern & gym equipment'
                : 'Choose any movement to add to today’s lift'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onCreateCustom && (
              <button
                onClick={onCreateCustom}
                className="h-9 px-2.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Custom
              </button>
            )}
            <button
              onClick={onClose}
              className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-3 border-b border-[var(--border-subtle)] space-y-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search exercise or muscle (e.g. RDL, trap bar, chest)..."
              className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] px-1 cursor-pointer">
            <span>Show exercises requiring unavailable equipment</span>
            <input
              type="checkbox"
              checked={showUnavailable}
              onChange={(e) => setShowUnavailable(e.target.checked)}
              className="accent-[var(--accent)] h-4 w-4"
            />
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2 safe-bottom">
          {list.length === 0 ? (
            <div className="text-center py-10 text-sm text-[var(--text-secondary)] space-y-2">
              <p>No matching exercises found.</p>
              {onCreateCustom && (
                <button
                  onClick={onCreateCustom}
                  className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold"
                >
                  + Create Custom Exercise
                </button>
              )}
            </div>
          ) : (
            list.map((ex) => {
              const last = lastHistoryById[ex.id];
              const available = isExerciseAvailable(ex, settings.equipment);
              const pinned = preferences[ex.id]?.pinned;
              const isTimed = isTimedExercise(ex);
              const poseMedia = getExercisePoseMedia(
                ex.id,
                settings.showExerciseImages ?? true
              );
              const repRange =
                ex.category === 'compound'
                  ? `${settings.compoundRepMin}-${settings.compoundRepMax}`
                  : `${settings.isolationRepMin}-${settings.isolationRepMax}`;

              return (
                <button
                  key={ex.id}
                  onClick={() => onSelect(ex)}
                  className="w-full text-left rounded-xl p-3 bg-[var(--bg-surface)] hover:border-[var(--accent)] border border-transparent transition flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {poseMedia && (
                      <img
                        src={poseMedia.src}
                        alt={poseMedia.alt}
                        loading="lazy"
                        className="h-10 w-14 rounded-lg object-cover border border-[var(--border-subtle)] bg-[#F4F6FA] shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                      <span className="font-medium text-sm truncate">{ex.name}</span>
                      {ex.isCustom && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--emerald-soft)] text-[var(--emerald)]">
                          Custom
                        </span>
                      )}
                      {pinned && <Pin className="h-3.5 w-3.5 text-[var(--amber)] shrink-0" />}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span
                        className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                          isTimed
                            ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                            : ex.category === 'compound'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--blue-soft)] text-[var(--blue)]'
                        }`}
                      >
                        {isTimed ? `${repRange}s hold` : `${repRange} reps`}
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(' · ')}
                      </span>
                      {!available && (
                        <span className="text-[10px] text-[var(--amber)] bg-[var(--amber-soft)] px-1.5 py-0.5 rounded">
                          Needs{' '}
                          {ex.requiredEquipment
                            .map((eq) => EQUIPMENT_LABELS[eq] ?? eq)
                            .join(' / ')}
                        </span>
                      )}
                    </div>
                  </div>
                  </div>
                  <div className="text-right shrink-0">
                    {last ? (
                      <div className="text-xs font-medium tabular-nums text-[var(--emerald)]">
                        {last.topWeight > 0
                          ? `${formatWeightDisplay(
                              last.topWeight,
                              ex.loadType,
                              settings.units,
                              ex.dumbbellMode
                            )} × ${last.topReps}${isTimed ? 's' : ''}`
                          : `${last.topReps}${isTimed ? 's' : ' reps'}`}
                      </div>
                    ) : (
                      <Dumbbell className="h-4 w-4 text-[var(--text-muted)] ml-auto" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
