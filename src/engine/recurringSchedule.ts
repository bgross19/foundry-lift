import { SPLITS } from '../data/splits';
import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  ExercisePreference,
  MuscleGroup,
  StravaRunSummary,
  UserSettings,
  Workout,
} from '../types/workout';
import type { MuscleFreshness } from '../types/workout';
import { generateWorkout } from './generator';
import { toLocalDateString } from './hybridPlan';

export type RecurrencePattern = 'days_of_week' | 'every_other_day';
export type RecurrenceScope = 'single_workout' | 'split_cycle';

export interface RecurringDateSlot {
  dateYmd: string;
  weekIndex: number;
  occurrenceIndex: number;
}

export interface RecurringScheduleOptions {
  startDateYmd: string;
  weeksCount: number;
  pattern: RecurrencePattern;
  daysOfWeek: number[]; // 0 (Sun) .. 6 (Sat)
  scope: RecurrenceScope;
  autoDeloadEvery4Weeks: boolean;
  reminderEnabled: boolean;
  reminderTime: string | null;
  reminderTimezone: string | null;
  notes: string;
}

function addDaysLocal(baseYmd: string, offsetDays: number): Date {
  const d = new Date(`${baseYmd}T12:00:00`);
  d.setDate(d.getDate() + offsetDays);
  return d;
}

/**
 * Generates local-date occurrences across `weeksCount` weeks for either
 * selected days of the week or an alternating every-other-day cadence.
 */
export function generateRecurringDates(params: {
  startDateYmd: string;
  weeksCount: number;
  pattern: RecurrencePattern;
  daysOfWeek: number[];
}): RecurringDateSlot[] {
  const { startDateYmd, weeksCount, pattern, daysOfWeek } = params;
  const totalDays = Math.max(1, Math.round(weeksCount)) * 7;
  const slots: RecurringDateSlot[] = [];

  if (pattern === 'every_other_day') {
    let occurrenceIndex = 0;
    for (let offset = 0; offset < totalDays; offset += 2) {
      const d = addDaysLocal(startDateYmd, offset);
      slots.push({
        dateYmd: toLocalDateString(d),
        weekIndex: Math.floor(offset / 7) + 1,
        occurrenceIndex,
      });
      occurrenceIndex += 1;
    }
    return slots;
  }

  const daySet = new Set(daysOfWeek.filter((d) => d >= 0 && d <= 6));
  if (daySet.size === 0) return [];

  let occurrenceIndex = 0;
  for (let offset = 0; offset < totalDays; offset += 1) {
    const d = addDaysLocal(startDateYmd, offset);
    if (!daySet.has(d.getDay())) continue;
    slots.push({
      dateYmd: toLocalDateString(d),
      weekIndex: Math.floor(offset / 7) + 1,
      occurrenceIndex,
    });
    occurrenceIndex += 1;
  }
  return slots;
}

export function resolveRotatedSplitDayKeys(
  settings: UserSettings,
  startingDayKey: string,
  scope: RecurrenceScope,
  isMobilityDay: boolean,
  isPtDay: boolean = false
): string[] {
  if (isMobilityDay || isPtDay || scope !== 'split_cycle') {
    return [startingDayKey];
  }
  const split = SPLITS[settings.activeSplit];
  const rawKeys = split?.days?.map((d) => d.key) ?? [];
  if (rawKeys.length <= 1) {
    return [startingDayKey];
  }
  const startIdx = rawKeys.indexOf(startingDayKey);
  if (startIdx <= 0) return rawKeys;
  return [...rawKeys.slice(startIdx), ...rawKeys.slice(0, startIdx)];
}

export function buildRecurringPlannedWorkouts(params: {
  previewWorkout: Workout;
  isMobilityDay: boolean;
  isPtDay?: boolean;
  settings: UserSettings;
  completedWorkouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  customExercises?: ExerciseDef[];
  muscleFreshness?: Record<MuscleGroup, MuscleFreshness>;
  stravaRuns?: StravaRunSummary[];
  options: RecurringScheduleOptions;
}): PlannedWorkout[] {
  const {
    previewWorkout,
    isMobilityDay,
    isPtDay = false,
    settings,
    completedWorkouts,
    preferences,
    customExercises = [],
    muscleFreshness,
    stravaRuns = [],
    options,
  } = params;

  const slots = generateRecurringDates({
    startDateYmd: options.startDateYmd,
    weeksCount: options.weeksCount,
    pattern: options.pattern,
    daysOfWeek: options.daysOfWeek,
  });
  if (slots.length === 0) return [];

  const dayKeys = resolveRotatedSplitDayKeys(
    settings,
    previewWorkout.dayKey,
    options.scope,
    isMobilityDay,
    isPtDay
  );
  const nowIso = new Date().toISOString();
  const userNote = options.notes.trim();

  // Cache generated snapshots by `${dayKey}:${isDeloadWeek}` so repeated weeks don't re-run generator unnecessarily
  const templateCache = new Map<string, Workout>();
  const getTemplateFor = (dayKey: string, isDeloadWeek: boolean): Workout => {
    const cacheKey = `${dayKey}:${isDeloadWeek ? 'deload' : 'normal'}`;
    const existing = templateCache.get(cacheKey);
    if (existing) return existing;

    let built: Workout;
    if (!isDeloadWeek && dayKey === previewWorkout.dayKey) {
      built = previewWorkout;
    } else {
      built = generateWorkout({
        splitId: settings.activeSplit,
        dayKey,
        settings: isDeloadWeek
          ? { ...settings, trainingModifier: 'deload' }
          : { ...settings, trainingModifier: 'normal' },
        completedWorkouts,
        preferences,
        customExercises,
        muscleFreshness,
        stravaRuns,
      });
    }
    templateCache.set(cacheKey, built);
    return built;
  };

  return slots.map((slot) => {
    const isDeloadWeek =
      !isMobilityDay &&
      !isPtDay &&
      options.autoDeloadEvery4Weeks &&
      slot.weekIndex % 4 === 0;
    const dayKey = dayKeys[slot.occurrenceIndex % dayKeys.length];
    const template = getTemplateFor(dayKey, isDeloadWeek);
    const title = isDeloadWeek ? `${template.title} (Deload)` : template.title;
    const deloadNote = isDeloadWeek
      ? 'Auto-deload recovery week (-15% load, reduced sets)'
      : '';
    const combinedNote = [userNote, deloadNote].filter(Boolean).join(' · ');

    const clonedSnapshot: Workout = {
      ...template,
      id: crypto.randomUUID(),
      title,
      notes: combinedNote || template.notes,
      exercises: template.exercises.map((ex) => ({
        ...ex,
        sets: ex.sets.map((s) => ({ ...s })),
      })),
    };

    return {
      id: crypto.randomUUID(),
      scheduledDate: slot.dateYmd,
      sport: isPtDay
        ? 'physical_therapy'
        : isMobilityDay
        ? 'mobility'
        : 'strength',
      title,
      notes: combinedNote,
      status: 'planned',
      source: 'manual',
      strengthDayKey: dayKey,
      strengthSnapshot: clonedSnapshot,
      reminderEnabled: options.reminderEnabled,
      reminderTime: options.reminderEnabled ? options.reminderTime : null,
      reminderTimezone: options.reminderEnabled ? options.reminderTimezone : null,
      reminderSentAt: null,
      updatedAt: nowIso,
    };
  });
}
