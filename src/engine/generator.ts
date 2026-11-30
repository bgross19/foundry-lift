import { EXERCISES, EXERCISE_MAP } from '../data/exercises';
import { SPLITS } from '../data/splits';
import type {
  EquipmentMap,
  ExerciseDef,
  ExercisePreference,
  MuscleGroup,
  SplitDayDef,
  SplitId,
  SplitSlot,
  UserSettings,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';
import { generateWarmupSets, suggestExerciseTargets } from './progression';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isExerciseAvailable(ex: ExerciseDef, equipment: EquipmentMap): boolean {
  return ex.requiredEquipment.every((eq) => Boolean(equipment[eq]));
}

/**
 * Builds a single WorkoutExercise with suggested weights/reps and optional warmup sets.
 */
export function buildWorkoutExercise(
  exercise: ExerciseDef,
  orderIndex: number,
  completedWorkouts: Workout[],
  settings: UserSettings,
  includeWarmups = false
): WorkoutExercise {
  const now = new Date().toISOString();
  const suggestion = suggestExerciseTargets(exercise, completedWorkouts, settings);

  const sets: WorkoutSet[] = [];
  let setIdx = 0;

  if (includeWarmups && settings.autoWarmups && exercise.category === 'compound') {
    const warmups = generateWarmupSets(suggestion.suggestedWeight, exercise, settings);
    for (const wu of warmups) {
      sets.push({
        id: createId(),
        setIndex: setIdx++,
        isWarmup: true,
        weight: wu.weight,
        reps: wu.reps,
        completed: false,
        isPr: false,
        completedAt: null,
        updatedAt: now,
      });
    }
  }

  for (let i = 0; i < settings.setsPerLift; i++) {
    sets.push({
      id: createId(),
      setIndex: setIdx++,
      isWarmup: false,
      weight: suggestion.suggestedWeight,
      reps: suggestion.suggestedReps,
      completed: false,
      isPr: false,
      completedAt: null,
      updatedAt: now,
    });
  }

  return {
    id: createId(),
    exerciseId: exercise.id,
    orderIndex,
    supersetGroup: null,
    targetRepMin: suggestion.targetRepMin,
    targetRepMax: suggestion.targetRepMax,
    restSec: suggestion.restSec,
    effortRating: null,
    sets,
    updatedAt: now,
    progressionNote: suggestion.progressionNote,
    progressionBadge: suggestion.progressionBadge,
  };
}

function buildCustomSlots(customMuscles: MuscleGroup[], count: number): SplitSlot[] {
  const muscles: MuscleGroup[] =
    customMuscles.length > 0 ? customMuscles : ['chest', 'back', 'quads', 'core'];
  const slots: SplitSlot[] = [];

  // First half compound slots across selected muscles, second half isolations
  const compoundCount = Math.min(3, Math.max(1, Math.floor(count / 2)));
  for (let i = 0; i < count; i++) {
    const m = muscles[i % muscles.length];
    slots.push({
      muscles: [m],
      category: i < compoundCount ? 'compound' : 'isolation',
    });
  }
  return slots;
}

/**
 * Generates a Fitbod-style Huberman lifting session for the active split, day, and gym equipment.
 */
export function generateWorkout(params: {
  splitId: SplitId;
  dayKey?: string;
  customMuscles?: MuscleGroup[];
  settings: UserSettings;
  completedWorkouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  variationSeed?: number;
}): Workout {
  const {
    splitId,
    dayKey,
    customMuscles = [],
    settings,
    completedWorkouts,
    preferences,
    variationSeed = 0,
  } = params;

  const split = SPLITS[splitId];
  const day: SplitDayDef =
    split.days.find((d) => d.key === dayKey) ?? split.days[0];

  const targetCount = Math.max(4, Math.min(10, settings.liftsPerWorkout));
  const rawSlots =
    splitId === 'custom'
      ? buildCustomSlots(customMuscles, targetCount)
      : day.slots;

  // Ensure we always have enough slots even if liftsPerWorkout > day.slots.length
  const slots: SplitSlot[] = [];
  for (let i = 0; i < targetCount; i++) {
    slots.push(rawSlots[i % rawSlots.length]);
  }

  // Last workout for this split+day (used to rotate non-pinned exercises for variety)
  const lastSameDay = [...completedWorkouts]
    .filter((w) => w.completedAt && w.splitId === splitId && w.dayKey === day.key)
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime())[0];
  const lastUsedIds = new Set(lastSameDay?.exercises.map((e) => e.exerciseId) ?? []);

  // Available pool filtered by gym equipment and user exclusions
  const available = EXERCISES.filter(
    (ex) => isExerciseAvailable(ex, settings.equipment) && !preferences[ex.id]?.excluded
  );

  const chosenDefs: ExerciseDef[] = [];
  const chosenIds = new Set<string>();

  // Helper to score an exercise for a slot
  const scoreForSlot = (ex: ExerciseDef, slot: SplitSlot): number => {
    let score = 0;
    const isPinned = Boolean(preferences[ex.id]?.pinned);
    if (isPinned) score += 100;

    if (ex.category === slot.category) score += 35;

    // Primary muscle match
    const primaryMatches = ex.primaryMuscles.filter((m) => slot.muscles.includes(m)).length;
    const secondaryMatches = ex.secondaryMuscles.filter((m) => slot.muscles.includes(m)).length;
    if (primaryMatches > 0) score += 45 * primaryMatches;
    else if (secondaryMatches > 0) score += 12 * secondaryMatches;
    else return -999; // Does not hit slot target muscles

    if (slot.preferredPatterns?.includes(ex.movementPattern)) {
      score += 22;
    }

    // Runner-friendly boost when in Marathon/Runner split
    if (splitId === 'runner') {
      score += ex.runnerFriendly ? 25 : -40;
    }

    // Variety penalty if used in the immediately previous session of this day (unless pinned)
    if (!isPinned && lastUsedIds.has(ex.id)) {
      score -= 18;
    }

    return score;
  };

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const candidates = available
      .filter((ex) => !chosenIds.has(ex.id))
      .map((ex) => ({ ex, score: scoreForSlot(ex, slot) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) continue;

    // When variationSeed > 0 (e.g., user tapped Regenerate), rotate among top-tied/close candidates
    let picked = candidates[0].ex;
    if (variationSeed > 0 && !preferences[picked.id]?.pinned) {
      const topScore = candidates[0].score;
      const pool = candidates.filter((c) => c.score >= topScore - 22).slice(0, 4);
      if (pool.length > 1) {
        picked = pool[(variationSeed + i) % pool.length].ex;
      }
    }

    chosenIds.add(picked.id);
    chosenDefs.push(picked);
  }

  // Enforce Huberman ordering: Compounds (5-8 reps) first, Isolations (8-12 reps) second
  chosenDefs.sort((a, b) => {
    if (a.category === b.category) return 0;
    return a.category === 'compound' ? -1 : 1;
  });

  const workoutExercises = chosenDefs.map((def, idx) =>
    buildWorkoutExercise(def, idx, completedWorkouts, settings, idx === 0)
  );

  // Auto-pair compatible trailing isolation exercises into supersets (e.g. Biceps+Triceps or Calves+Core)
  if (settings.autoSupersets) {
    assignDefaultSupersets(workoutExercises);
  }

  const now = new Date().toISOString();
  return {
    id: createId(),
    splitId,
    dayKey: day.key,
    title: splitId === 'custom' ? 'Custom Lift' : `${day.label}`,
    gymProfile: settings.activeGymProfile,
    startedAt: now,
    completedAt: null,
    durationSec: 0,
    totalVolume: 0,
    notes: '',
    cooldownCompleted: false,
    exercises: workoutExercises,
    updatedAt: now,
  };
}

/**
 * Pairs adjacent isolation exercises that target non-overlapping primary muscles into Supersets A, B...
 */
export function assignDefaultSupersets(exercises: WorkoutExercise[]): void {
  const letters = ['A', 'B', 'C'];
  let groupIdx = 0;

  let i = 0;
  while (i < exercises.length - 1 && groupIdx < letters.length) {
    const a = exercises[i];
    const b = exercises[i + 1];
    const defA = EXERCISE_MAP[a.exerciseId];
    const defB = EXERCISE_MAP[b.exerciseId];

    if (
      defA &&
      defB &&
      defA.category === 'isolation' &&
      defB.category === 'isolation' &&
      !a.supersetGroup &&
      !b.supersetGroup
    ) {
      const overlaps = defA.primaryMuscles.some((m) => defB.primaryMuscles.includes(m));
      if (!overlaps) {
        const label = letters[groupIdx++];
        a.supersetGroup = label;
        b.supersetGroup = label;
        i += 2;
        continue;
      }
    }
    i += 1;
  }
}

/**
 * Returns ranked swap alternatives matching movement pattern or primary muscles.
 */
export function getSwapCandidates(
  exerciseId: string,
  excludeIds: string[],
  settings: UserSettings,
  preferences: Record<string, ExercisePreference>,
  includeUnavailable = false
): ExerciseDef[] {
  const current = EXERCISE_MAP[exerciseId];
  if (!current) return EXERCISES;

  const excluded = new Set(excludeIds);

  return EXERCISES.filter((ex) => {
    if (ex.id === exerciseId || excluded.has(ex.id)) return false;
    if (preferences[ex.id]?.excluded) return false;
    if (!includeUnavailable && !isExerciseAvailable(ex, settings.equipment)) return false;
    return true;
  }).sort((a, b) => {
    const score = (ex: ExerciseDef) => {
      let s = 0;
      if (ex.movementPattern === current.movementPattern) s += 50;
      if (ex.category === current.category) s += 20;
      const overlap = ex.primaryMuscles.filter((m) => current.primaryMuscles.includes(m)).length;
      s += overlap * 25;
      if (preferences[ex.id]?.pinned) s += 15;
      return s;
    };
    return score(b) - score(a);
  });
}
