import { buildExerciseMap, getAllExercises } from '../data/exercises';
import { MOBILITY_DAY_DEF, MOBILITY_DAY_KEY, SPLITS } from '../data/splits';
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

const LOWER_MUSCLES: MuscleGroup[] = ['quads', 'hamstrings', 'glutes', 'calves'];
const HIGH_DOMS_EXERCISES = new Set([
  'bb_conventional_dl',
  'nordic_curl',
  'bb_back_squat',
  'bb_rdl',
]);
const PRE_LONG_RUN_FAVORED = new Set([
  'trap_bar_deadlift',
  'db_step_up',
  'bb_hip_thrust',
  'single_leg_db_calf_raise',
  'seated_db_calf_raise',
  'band_pallof_press',
  'goblet_squat',
]);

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

  const isLower = exercise.primaryMuscles.some((m) => LOWER_MUSCLES.includes(m));
  const baseSets =
    exercise.category === 'isolation'
      ? (settings.isolationSetsPerLift ?? 2)
      : settings.setsPerLift;
  let workingSetCount = baseSets;
  if (settings.trainingModifier === 'deload') {
    workingSetCount = Math.min(2, baseSets);
  } else if (
    settings.runnerFeaturesEnabled &&
    settings.trainingModifier === 'pre_long_run' &&
    isLower
  ) {
    workingSetCount = Math.min(2, baseSets);
  }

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

  for (let i = 0; i < workingSetCount; i++) {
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
 * Generates a structured lifting or mobility session for the active split, day, and gym equipment.
 */
export function generateWorkout(params: {
  splitId: SplitId;
  dayKey?: string;
  customMuscles?: MuscleGroup[];
  settings: UserSettings;
  completedWorkouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  customExercises?: ExerciseDef[];
  variationSeed?: number;
}): Workout {
  const {
    splitId,
    dayKey,
    customMuscles = [],
    settings,
    completedWorkouts,
    preferences,
    customExercises = [],
    variationSeed = 0,
  } = params;

  const allExercises = getAllExercises(customExercises);
  const exerciseMap = buildExerciseMap(customExercises);
  const repeatLast = (settings.defaultLineupMode ?? 'shuffle') === 'repeat' && variationSeed === 0;

  if (dayKey === MOBILITY_DAY_KEY) {
    const mobilityPool = allExercises.filter(
      (ex) =>
        ex.movementPattern === 'mobility' &&
        isExerciseAvailable(ex, settings.equipment) &&
        !preferences[ex.id]?.excluded
    );
    let ordered: ExerciseDef[] = [];
    if (repeatLast) {
      const lastMobility = [...completedWorkouts]
        .filter((w) => w.completedAt && w.dayKey === MOBILITY_DAY_KEY)
        .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime())[0];
      if (lastMobility) {
        ordered = [...lastMobility.exercises]
          .sort((a, b) => a.orderIndex - b.orderIndex)
          .map((e) => exerciseMap[e.exerciseId])
          .filter(
            (def): def is ExerciseDef =>
              Boolean(def) &&
              def.movementPattern === 'mobility' &&
              isExerciseAvailable(def, settings.equipment) &&
              !preferences[def.id]?.excluded
          );
      }
    }
    if (ordered.length === 0) {
      const count = Math.min(mobilityPool.length, 7);
      for (let i = 0; i < count; i++) {
        ordered.push(mobilityPool[(i + variationSeed) % mobilityPool.length]);
      }
    }
    const now = new Date().toISOString();
    const workoutExercises: WorkoutExercise[] = ordered.map((def, idx) => ({
      id: createId(),
      exerciseId: def.id,
      orderIndex: idx,
      supersetGroup: null,
      targetRepMin: 45,
      targetRepMax: 60,
      restSec: 20,
      effortRating: null,
      progressionNote: 'Hold 45–60s · slow nasal breathing',
      progressionBadge: 'hold',
      updatedAt: now,
      sets: [0, 1].map((setIdx) => ({
        id: createId(),
        setIndex: setIdx,
        isWarmup: false,
        weight: 0,
        reps: 45,
        completed: false,
        isPr: false,
        completedAt: null,
        updatedAt: now,
      })),
    }));

    return {
      id: createId(),
      splitId,
      dayKey: MOBILITY_DAY_KEY,
      title: MOBILITY_DAY_DEF.label,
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

  const split = SPLITS[splitId];
  const day: SplitDayDef =
    split.days.find((d) => d.key === dayKey) ?? split.days[0];

  const targetCount = Math.max(4, Math.min(10, settings.liftsPerWorkout));
  const rawSlots =
    splitId === 'custom'
      ? buildCustomSlots(customMuscles, targetCount)
      : day.slots;

  const slots: SplitSlot[] = [];
  for (let i = 0; i < targetCount; i++) {
    slots.push(rawSlots[i % rawSlots.length]);
  }

  const lastSameDay = [...completedWorkouts]
    .filter((w) => w.completedAt && w.splitId === splitId && w.dayKey === day.key)
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime())[0];
  const lastUsedIds = new Set(lastSameDay?.exercises.map((e) => e.exerciseId) ?? []);

  const available = allExercises.filter(
    (ex) =>
      ex.movementPattern !== 'mobility' &&
      isExerciseAvailable(ex, settings.equipment) &&
      !preferences[ex.id]?.excluded
  );

  const chosenDefs: ExerciseDef[] = [];
  const chosenIds = new Set<string>();

  const scoreForSlot = (ex: ExerciseDef, slot: SplitSlot): number => {
    let score = 0;
    const isPinned = Boolean(preferences[ex.id]?.pinned);
    if (isPinned) score += 100;

    if (ex.category === slot.category) score += 35;

    const primaryMatches = ex.primaryMuscles.filter((m) => slot.muscles.includes(m)).length;
    const secondaryMatches = ex.secondaryMuscles.filter((m) => slot.muscles.includes(m)).length;
    if (primaryMatches > 0) score += 45 * primaryMatches;
    else if (secondaryMatches > 0) score += 12 * secondaryMatches;
    else return -999;

    if (slot.preferredPatterns?.includes(ex.movementPattern)) {
      score += 22;
    }

    if (splitId === 'runner') {
      score += ex.runnerFriendly ? 25 : -40;
    }

    // Pre-long-run low-DOMS bias (unless user explicitly pinned a movement)
    if (
      settings.runnerFeaturesEnabled &&
      settings.trainingModifier === 'pre_long_run' &&
      !isPinned
    ) {
      if (HIGH_DOMS_EXERCISES.has(ex.id)) score -= 45;
      if (PRE_LONG_RUN_FAVORED.has(ex.id)) score += 28;
    }

    if (!isPinned && lastUsedIds.has(ex.id)) {
      score -= 18;
    }

    const hasLoadedEquipment =
      settings.equipment.barbell ||
      settings.equipment.dumbbell ||
      settings.equipment.kettlebell ||
      settings.equipment.cable ||
      settings.equipment.machine;
    const isPureBodyweight =
      ex.requiredEquipment.length > 0 &&
      ex.requiredEquipment.every((eq) => eq === 'bodyweight');
    if (hasLoadedEquipment && isPureBodyweight && !isPinned && ex.movementPattern !== 'core') {
      score -= 14;
    }

    return score;
  };

  if (repeatLast && lastSameDay) {
    const orderedPrev = [...lastSameDay.exercises].sort(
      (a, b) => a.orderIndex - b.orderIndex
    );
    const compatiblePrev = orderedPrev
      .map((prev) => ({ prev, def: exerciseMap[prev.exerciseId] }))
      .filter(
        (item): item is { prev: WorkoutExercise; def: ExerciseDef } =>
          Boolean(item.def) &&
          item.def.movementPattern !== 'mobility' &&
          isExerciseAvailable(item.def, settings.equipment) &&
          !preferences[item.def.id]?.excluded
      );

    if (compatiblePrev.length > 0) {
      const repeatedExercises: WorkoutExercise[] = compatiblePrev.map(({ prev, def }, idx) => {
        const rebuilt = buildWorkoutExercise(
          def,
          idx,
          completedWorkouts,
          settings,
          idx === 0
        );
        rebuilt.supersetGroup = prev.supersetGroup;
        chosenIds.add(def.id);
        return rebuilt;
      });

      const groupCounts = new Map<string, number>();
      for (const ex of repeatedExercises) {
        if (ex.supersetGroup) {
          groupCounts.set(ex.supersetGroup, (groupCounts.get(ex.supersetGroup) ?? 0) + 1);
        }
      }
      for (const ex of repeatedExercises) {
        if (ex.supersetGroup && (groupCounts.get(ex.supersetGroup) ?? 0) <= 1) {
          ex.supersetGroup = null;
        }
      }

      if (compatiblePrev.length < orderedPrev.length) {
        const desiredTotal = Math.min(targetCount, orderedPrev.length);
        for (let i = 0; i < slots.length && repeatedExercises.length < desiredTotal; i++) {
          const slot = slots[i];
          const candidates = available
            .filter((ex) => !chosenIds.has(ex.id))
            .map((ex) => ({ ex, score: scoreForSlot(ex, slot) }))
            .filter((item) => item.score > 0)
            .sort((a, b) => b.score - a.score);
          if (candidates.length === 0) continue;
          const picked = candidates[0].ex;
          chosenIds.add(picked.id);
          repeatedExercises.push(
            buildWorkoutExercise(
              picked,
              repeatedExercises.length,
              completedWorkouts,
              settings,
              repeatedExercises.length === 0
            )
          );
        }
      }

      const repeatNow = new Date().toISOString();
      return {
        id: createId(),
        splitId,
        dayKey: day.key,
        title: splitId === 'custom' ? 'Custom Lift' : `${day.label}`,
        gymProfile: settings.activeGymProfile,
        startedAt: repeatNow,
        completedAt: null,
        durationSec: 0,
        totalVolume: 0,
        notes: '',
        cooldownCompleted: false,
        exercises: repeatedExercises.map((ex, idx) => ({ ...ex, orderIndex: idx })),
        updatedAt: repeatNow,
      };
    }
  }

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const candidates = available
      .filter((ex) => !chosenIds.has(ex.id))
      .map((ex) => ({ ex, score: scoreForSlot(ex, slot) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) continue;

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

  chosenDefs.sort((a, b) => {
    if (a.category === b.category) return 0;
    return a.category === 'compound' ? -1 : 1;
  });

  const workoutExercises = chosenDefs.map((def, idx) =>
    buildWorkoutExercise(def, idx, completedWorkouts, settings, idx === 0)
  );

  if (settings.autoSupersets) {
    assignDefaultSupersets(workoutExercises, exerciseMap);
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
export function assignDefaultSupersets(
  exercises: WorkoutExercise[],
  exerciseMap: Record<string, ExerciseDef> = buildExerciseMap()
): void {
  const letters = ['A', 'B', 'C'];
  let groupIdx = 0;

  let i = 0;
  while (i < exercises.length - 1 && groupIdx < letters.length) {
    const a = exercises[i];
    const b = exercises[i + 1];
    const defA = exerciseMap[a.exerciseId];
    const defB = exerciseMap[b.exerciseId];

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
  includeUnavailable = false,
  customExercises: ExerciseDef[] = []
): ExerciseDef[] {
  const allExercises = getAllExercises(customExercises);
  const exerciseMap = buildExerciseMap(customExercises);
  const current = exerciseMap[exerciseId];
  if (!current) return allExercises;

  const excluded = new Set(excludeIds);
  const isMobility = current.movementPattern === 'mobility';

  return allExercises
    .filter((ex) => {
      if (ex.id === exerciseId || excluded.has(ex.id)) return false;
      if (preferences[ex.id]?.excluded) return false;
      if (isMobility ? ex.movementPattern !== 'mobility' : ex.movementPattern === 'mobility') {
        return false;
      }
      if (!includeUnavailable && !isExerciseAvailable(ex, settings.equipment)) return false;
      return true;
    })
    .sort((a, b) => {
      const score = (ex: ExerciseDef) => {
        let s = 0;
        if (ex.movementPattern === current.movementPattern) s += 50;
        if (ex.category === current.category) s += 20;
        const overlap = ex.primaryMuscles.filter((m) => current.primaryMuscles.includes(m)).length;
        s += overlap * 25;
        if (preferences[ex.id]?.pinned) s += 15;
        if (ex.isCustom) s += 5;
        return s;
      };
      return score(b) - score(a);
    });
}

/**
 * Reorders an exercise array from fromIndex to toIndex and normalizes orderIndex.
 */
export function reorderWorkoutExercises(
  exercises: WorkoutExercise[],
  fromIndex: number,
  toIndex: number
): WorkoutExercise[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= exercises.length ||
    toIndex >= exercises.length
  ) {
    return exercises;
  }
  const copy = [...exercises];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy.map((ex, idx) => ({ ...ex, orderIndex: idx }));
}

/**
 * Rebuilds a past workout with its exact exercise lineup and superset pairings,
 * applying fresh double-progression weights/reps and current gym profile settings.
 */
export function buildRepeatWorkout(
  source: Workout,
  completedWorkouts: Workout[],
  settings: UserSettings,
  customExercises: ExerciseDef[] = []
): Workout {
  const now = new Date().toISOString();
  const exerciseMap = buildExerciseMap(customExercises);

  const orderedSource = [...source.exercises].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );

  const exercises: WorkoutExercise[] = [];
  for (const prevEx of orderedSource) {
    const def = exerciseMap[prevEx.exerciseId];
    if (!def) continue;
    const idx = exercises.length;
    const rebuilt = buildWorkoutExercise(
      def,
      idx,
      completedWorkouts,
      settings,
      idx === 0
    );
    rebuilt.supersetGroup = prevEx.supersetGroup;
    exercises.push(rebuilt);
  }

  return {
    id: createId(),
    splitId: source.splitId,
    dayKey: source.dayKey,
    title: source.title,
    gymProfile: settings.activeGymProfile,
    startedAt: now,
    completedAt: null,
    durationSec: 0,
    totalVolume: 0,
    notes: '',
    cooldownCompleted: false,
    exercises,
    updatedAt: now,
  };
}
