import { addDaysToDateString } from './hybridPlan';
import { isTimedExercise } from '../lib/liftDetail';
import type { AthleteRosterSummary, PrescribedExerciseDraft } from '../types/coach';
import type {
  ExerciseDef,
  GymProfileId,
  SplitId,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';

/**
 * Generates an ordered list of YYYY-MM-DD dates from a start date, optional weekly recurrence,
 * weekdays (0=Sun..6=Sat), and week count (1..12).
 */
export function expandCoachExerciseDates(params: {
  startDate: string;
  repeatWeekly: boolean;
  weekdays: number[];
  weeks: number;
}): string[] {
  const { startDate, repeatWeekly, weekdays, weeks } = params;
  if (!repeatWeekly) return [startDate];

  const clampedWeeks = Math.max(1, Math.min(12, Math.round(weeks || 1)));
  const startDow = new Date(`${startDate}T12:00:00`).getDay();
  const validDays = weekdays
    .map(Number)
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  const daySet = new Set(validDays.length > 0 ? validDays : [startDow]);

  const out: string[] = [];
  const totalDays = clampedWeeks * 7;
  for (let i = 0; i < totalDays; i++) {
    const dStr = addDaysToDateString(startDate, i);
    const dow = new Date(`${dStr}T12:00:00`).getDay();
    if (daySet.has(dow)) {
      out.push(dStr);
    }
  }
  return out.length > 0 ? out : [startDate];
}

function makeLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Builds a concrete Workout snapshot from a coach's ordered exercise prescription list
 * so athletes can launch the exact sets, reps/holds, target weights, supersets, and cues.
 */
export function buildWorkoutSnapshotFromPrescription(params: {
  id?: string;
  title: string;
  dayKey?: string;
  splitId?: SplitId;
  gymProfile?: GymProfileId;
  exercises: PrescribedExerciseDraft[];
  exerciseMap: Record<string, ExerciseDef>;
  notes?: string;
  nowIso?: string;
}): Workout {
  const {
    id = makeLocalId('coach-wk'),
    title,
    dayKey = 'custom',
    splitId = 'custom',
    gymProfile = 'commercial',
    exercises,
    exerciseMap,
    notes = '',
    nowIso = new Date().toISOString(),
  } = params;

  const workoutExercises: WorkoutExercise[] = exercises.map((draft, idx) => {
    const def = exerciseMap[draft.exerciseId];
    const isTimed = def ? isTimedExercise(def) : false;
    const setCount = Math.max(1, Math.min(10, Math.round(Number(draft.sets) || 3)));
    const repMin = Math.max(1, Math.min(180, Math.round(Number(draft.targetRepMin) || (isTimed ? 30 : 8))));
    const repMax = Math.max(repMin, Math.min(180, Math.round(Number(draft.targetRepMax) || repMin)));
    const restSec = Math.max(10, Math.min(300, Math.round(Number(draft.restSec) || 90)));
    const targetWeight =
      draft.targetWeight != null && Number.isFinite(Number(draft.targetWeight))
        ? Math.max(0, Number(draft.targetWeight))
        : 0;

    const noteParts: string[] = [];
    if (draft.loadInstruction?.trim()) {
      noteParts.push(draft.loadInstruction.trim());
    }
    if (draft.coachCue?.trim()) {
      noteParts.push(draft.coachCue.trim());
    }

    const sets: WorkoutSet[] = Array.from({ length: setCount }, (_, sIdx) => ({
      id: makeLocalId(`set-${idx}-${sIdx}`),
      setIndex: sIdx,
      isWarmup: false,
      weight: targetWeight,
      reps: repMin,
      completed: false,
      isPr: false,
      completedAt: null,
      updatedAt: nowIso,
    }));

    return {
      id: makeLocalId(`ex-${idx}`),
      exerciseId: draft.exerciseId,
      orderIndex: idx,
      supersetGroup: draft.supersetGroup ?? null,
      targetRepMin: repMin,
      targetRepMax: repMax,
      restSec,
      effortRating: null,
      sets,
      updatedAt: nowIso,
      ...(noteParts.length > 0 ? { progressionNote: `Coach: ${noteParts.join(' · ')}` } : {}),
    };
  });

  return {
    id,
    splitId,
    dayKey,
    title: title.trim() || 'Coach Assigned Session',
    gymProfile,
    startedAt: nowIso,
    completedAt: null,
    durationSec: 0,
    totalVolume: 0,
    notes: notes.trim(),
    cooldownCompleted: false,
    sessionRpe: null,
    painScore: null,
    exercises: workoutExercises,
    updatedAt: nowIso,
  };
}

export interface AthleteExerciseProgressSummary {
  exerciseId: string;
  sessionCount: number;
  latestDate: string | null;
  latestTopSet: { weight: number; reps: number; isPr: boolean } | null;
  bestWeight: number;
  bestRepsAtBestWeight: number;
  avgSessionRpe: number | null;
  sessions: Array<{
    workoutId: string;
    workoutTitle: string;
    completedAt: string;
    sessionRpe: number | null;
    effortRating: string | null;
    workingSets: Array<{ weight: number; reps: number; isPr: boolean }>;
  }>;
}

/**
 * Aggregates set-level performance for a single exercise across an athlete's completed sessions.
 */
export function summarizeAthleteExerciseProgress(
  completedLifts: AthleteRosterSummary['completedLifts'],
  exerciseId: string
): AthleteExerciseProgressSummary {
  const sessions: AthleteExerciseProgressSummary['sessions'] = [];
  let bestWeight = -1;
  let bestRepsAtBestWeight = 0;
  let rpeSum = 0;
  let rpeCount = 0;

  const sorted = [...completedLifts].sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );

  for (const lift of sorted) {
    const matchingEx = (lift.exercises ?? []).find((ex) => ex.exerciseId === exerciseId);
    if (!matchingEx) continue;

    const workingSets = matchingEx.sets
      .filter((s) => !s.isWarmup && s.completed)
      .map((s) => ({
        weight: Number(s.weight) || 0,
        reps: Number(s.reps) || 0,
        isPr: Boolean(s.isPr),
      }));

    if (workingSets.length === 0) continue;

    for (const s of workingSets) {
      if (s.weight > bestWeight || (s.weight === bestWeight && s.reps > bestRepsAtBestWeight)) {
        bestWeight = s.weight;
        bestRepsAtBestWeight = s.reps;
      }
    }

    if (lift.sessionRpe != null && Number.isFinite(lift.sessionRpe)) {
      rpeSum += lift.sessionRpe;
      rpeCount++;
    }

    sessions.push({
      workoutId: lift.id,
      workoutTitle: lift.title,
      completedAt: lift.completedAt,
      sessionRpe: lift.sessionRpe ?? null,
      effortRating: matchingEx.effortRating ?? null,
      workingSets,
    });
  }

  let latestTopSet: AthleteExerciseProgressSummary['latestTopSet'] = null;
  if (sessions.length > 0) {
    for (const s of sessions[0].workingSets) {
      if (
        !latestTopSet ||
        s.weight > latestTopSet.weight ||
        (s.weight === latestTopSet.weight && s.reps > latestTopSet.reps)
      ) {
        latestTopSet = s;
      }
    }
  }

  return {
    exerciseId,
    sessionCount: sessions.length,
    latestDate: sessions[0]?.completedAt ?? null,
    latestTopSet,
    bestWeight: bestWeight >= 0 ? bestWeight : 0,
    bestRepsAtBestWeight,
    avgSessionRpe: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null,
    sessions,
  };
}
