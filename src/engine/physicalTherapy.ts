import { PT_DAY_KEY } from '../data/splits';
import type {
  PhysicalTherapyConfig,
  PtBodyRegion,
  PtExercisePrescription,
  Workout,
} from '../types/workout';
import { toLocalDateString } from './hybridPlan';

export interface PtRegionPresetDef {
  id: PtBodyRegion;
  label: string;
  shortLabel: string;
  defaultProgramName: string;
  description: string;
  defaultExercises: PtExercisePrescription[];
}

export const PT_EXERCISE_REGIONS: Record<string, PtBodyRegion> = {
  pt_clamshell: 'hip_glute',
  pt_monster_walk: 'hip_glute',
  pt_straight_leg_raise: 'knee',
  pt_terminal_knee_extension: 'knee',
  pt_step_down: 'knee',
  pt_wall_sit_iso: 'knee',
  pt_eccentric_heel_drop: 'ankle_foot',
  pt_ankle_band_4way: 'ankle_foot',
  pt_shoulder_ext_rotation: 'shoulder',
  pt_scapular_wall_slide: 'shoulder',
  pt_prone_ytw: 'shoulder',
  pt_bird_dog: 'low_back_core',
  pt_glute_bridge_march: 'hip_glute',
  pt_chin_tuck: 'neck',
};

export const PT_REGION_PRESETS: Record<PtBodyRegion, PtRegionPresetDef> = {
  knee: {
    id: 'knee',
    label: 'Knee & Patellar Rehab',
    shortLabel: 'Knee',
    defaultProgramName: 'Knee Physical Therapy',
    description: 'Quad activation, VMO control, step-down alignment & isometric patellar loading',
    defaultExercises: [
      { exerciseId: 'pt_straight_leg_raise', sets: 3, reps: 12, restSec: 30 },
      { exerciseId: 'pt_terminal_knee_extension', sets: 3, reps: 15, restSec: 30 },
      { exerciseId: 'pt_step_down', sets: 3, reps: 10, restSec: 35 },
      { exerciseId: 'pt_wall_sit_iso', sets: 3, reps: 30, restSec: 40 },
      { exerciseId: 'pt_clamshell', sets: 3, reps: 15, restSec: 25 },
    ],
  },
  hip_glute: {
    id: 'hip_glute',
    label: 'Hip & Glute Med Rehab',
    shortLabel: 'Hip & Glute',
    defaultProgramName: 'Hip & Glute PT',
    description: 'Lateral hip stability, pelvis control & single-leg mechanics',
    defaultExercises: [
      { exerciseId: 'pt_clamshell', sets: 3, reps: 15, restSec: 25 },
      { exerciseId: 'pt_monster_walk', sets: 3, reps: 12, restSec: 30 },
      { exerciseId: 'pt_glute_bridge_march', sets: 3, reps: 12, restSec: 30 },
      { exerciseId: 'pt_step_down', sets: 3, reps: 10, restSec: 35 },
      { exerciseId: 'pt_bird_dog', sets: 3, reps: 10, restSec: 30 },
    ],
  },
  ankle_foot: {
    id: 'ankle_foot',
    label: 'Ankle, Calf & Achilles PT',
    shortLabel: 'Ankle & Foot',
    defaultProgramName: 'Ankle & Achilles PT',
    description: 'Eccentric Achilles loading, peroneal stability & single-leg balance',
    defaultExercises: [
      { exerciseId: 'pt_eccentric_heel_drop', sets: 3, reps: 15, restSec: 40 },
      { exerciseId: 'pt_ankle_band_4way', sets: 3, reps: 15, restSec: 25 },
      { exerciseId: 'pt_step_down', sets: 3, reps: 10, restSec: 30 },
      { exerciseId: 'pt_clamshell', sets: 2, reps: 15, restSec: 25 },
    ],
  },
  shoulder: {
    id: 'shoulder',
    label: 'Shoulder & Rotator Cuff PT',
    shortLabel: 'Shoulder',
    defaultProgramName: 'Shoulder Physical Therapy',
    description: 'External rotation strength, upward scapular glide & mid-back control',
    defaultExercises: [
      { exerciseId: 'pt_shoulder_ext_rotation', sets: 3, reps: 15, restSec: 30 },
      { exerciseId: 'pt_scapular_wall_slide', sets: 3, reps: 12, restSec: 30 },
      { exerciseId: 'pt_prone_ytw', sets: 3, reps: 10, restSec: 35 },
      { exerciseId: 'pt_chin_tuck', sets: 2, reps: 10, restSec: 20 },
    ],
  },
  low_back_core: {
    id: 'low_back_core',
    label: 'Low Back & Core Stability',
    shortLabel: 'Low Back & Core',
    defaultProgramName: 'Low Back & Core PT',
    description: 'Lumbar anti-rotation bracing, glute integration & neural-sparing activation',
    defaultExercises: [
      { exerciseId: 'pt_bird_dog', sets: 3, reps: 10, restSec: 30 },
      { exerciseId: 'pt_glute_bridge_march', sets: 3, reps: 12, restSec: 30 },
      { exerciseId: 'pt_clamshell', sets: 3, reps: 15, restSec: 25 },
      { exerciseId: 'pt_straight_leg_raise', sets: 2, reps: 10, restSec: 30 },
    ],
  },
  neck: {
    id: 'neck',
    label: 'Neck & Posture Rehab',
    shortLabel: 'Neck',
    defaultProgramName: 'Neck & Posture PT',
    description: 'Deep cervical flexor endurance & scapular posture alignment',
    defaultExercises: [
      { exerciseId: 'pt_chin_tuck', sets: 3, reps: 12, restSec: 25 },
      { exerciseId: 'pt_scapular_wall_slide', sets: 3, reps: 12, restSec: 30 },
      { exerciseId: 'pt_prone_ytw', sets: 3, reps: 10, restSec: 35 },
    ],
  },
  custom: {
    id: 'custom',
    label: 'Full Mix / Custom Plan',
    shortLabel: 'Custom Mix',
    defaultProgramName: 'Physical Therapy',
    description: 'Balanced rehab mix or fully custom clinician-prescribed drill list',
    defaultExercises: [
      { exerciseId: 'pt_clamshell', sets: 3, reps: 15, restSec: 25 },
      { exerciseId: 'pt_glute_bridge_march', sets: 3, reps: 12, restSec: 30 },
      { exerciseId: 'pt_bird_dog', sets: 3, reps: 10, restSec: 30 },
      { exerciseId: 'pt_shoulder_ext_rotation', sets: 3, reps: 12, restSec: 30 },
      { exerciseId: 'pt_eccentric_heel_drop', sets: 3, reps: 12, restSec: 35 },
    ],
  },
};

export const PT_REGION_ORDER: PtBodyRegion[] = [
  'knee',
  'hip_glute',
  'ankle_foot',
  'shoulder',
  'low_back_core',
  'neck',
  'custom',
];

export function suggestWeekdaysForFrequency(sessionsPerWeek: number): number[] {
  const n = Math.max(1, Math.min(7, Math.round(sessionsPerWeek)));
  switch (n) {
    case 1:
      return [1]; // Mon
    case 2:
      return [1, 4]; // Mon, Thu
    case 3:
      return [1, 3, 5]; // Mon, Wed, Fri
    case 4:
      return [1, 2, 4, 5]; // Mon, Tue, Thu, Fri
    case 5:
      return [1, 2, 3, 4, 5]; // Mon–Fri
    case 6:
      return [1, 2, 3, 4, 5, 6]; // Mon–Sat
    default:
      return [0, 1, 2, 3, 4, 5, 6]; // Daily
  }
}

export function clampPtFrequency(val: number): number {
  if (!Number.isFinite(val)) return 3;
  return Math.max(1, Math.min(7, Math.round(val)));
}

export function clampPtDurationWeeks(val: number): number {
  if (!Number.isFinite(val)) return 6;
  return Math.max(1, Math.min(24, Math.round(val)));
}

export function createDefaultPhysicalTherapyConfig(
  startDateYmd: string = toLocalDateString(new Date()),
  region: PtBodyRegion = 'knee'
): PhysicalTherapyConfig {
  const preset = PT_REGION_PRESETS[region] ?? PT_REGION_PRESETS.knee;
  const sessionsPerWeek = 3;
  return {
    enabled: true,
    programName: preset.defaultProgramName,
    focusRegion: region,
    sessionsPerWeek,
    durationWeeks: 6,
    startDate: startDateYmd,
    preferredDaysOfWeek: suggestWeekdaysForFrequency(sessionsPerWeek),
    exercises: preset.defaultExercises.map((e) => ({ ...e })),
    notes: '',
    updatedAt: new Date().toISOString(),
  };
}

export function normalizePhysicalTherapyConfig(
  raw: unknown
): PhysicalTherapyConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Partial<PhysicalTherapyConfig>;
  const focusRegion: PtBodyRegion =
    typeof src.focusRegion === 'string' && src.focusRegion in PT_REGION_PRESETS
      ? (src.focusRegion as PtBodyRegion)
      : 'knee';
  const sessionsPerWeek = clampPtFrequency(Number(src.sessionsPerWeek ?? 3));
  const durationWeeks = clampPtDurationWeeks(Number(src.durationWeeks ?? 6));
  const startDate =
    typeof src.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.startDate)
      ? src.startDate
      : toLocalDateString(new Date());

  const exercises: PtExercisePrescription[] = Array.isArray(src.exercises)
    ? src.exercises
        .filter(
          (item): item is PtExercisePrescription =>
            Boolean(item) && typeof item === 'object' && typeof item.exerciseId === 'string'
        )
        .map((item) => ({
          exerciseId: item.exerciseId,
          sets: Math.max(1, Math.min(6, Math.round(Number(item.sets) || 3))),
          reps: Math.max(1, Math.min(180, Math.round(Number(item.reps) || 12))),
          restSec:
            item.restSec != null && Number.isFinite(Number(item.restSec))
              ? Math.max(10, Math.min(180, Math.round(Number(item.restSec))))
              : 30,
          ...(typeof item.note === 'string' && item.note.trim()
            ? { note: item.note.trim() }
            : {}),
        }))
    : PT_REGION_PRESETS[focusRegion].defaultExercises.map((e) => ({ ...e }));

  const preferredDays = Array.isArray(src.preferredDaysOfWeek)
    ? Array.from(
        new Set(
          src.preferredDaysOfWeek
            .map(Number)
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      ).sort((a, b) => a - b)
    : suggestWeekdaysForFrequency(sessionsPerWeek);

  return {
    enabled: Boolean(src.enabled),
    programName:
      typeof src.programName === 'string' && src.programName.trim()
        ? src.programName
        : 'Physical Therapy',
    focusRegion,
    sessionsPerWeek,
    durationWeeks,
    startDate,
    preferredDaysOfWeek:
      preferredDays.length > 0
        ? preferredDays
        : suggestWeekdaysForFrequency(sessionsPerWeek),
    exercises,
    notes: typeof src.notes === 'string' ? src.notes : '',
    updatedAt:
      typeof src.updatedAt === 'string' ? src.updatedAt : new Date().toISOString(),
  };
}

export interface PtProgressSummary {
  currentWeek: number;
  totalWeeks: number;
  isCompleted: boolean;
  endDateYmd: string;
  completedThisWeek: number;
  sessionsPerWeek: number;
  totalCompleted: number;
  totalTarget: number;
  completionPct: number;
}

function getMondayOfDate(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
  const dow = copy.getDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  copy.setDate(copy.getDate() + offset);
  return copy;
}

export function computePtProgress(
  config: PhysicalTherapyConfig,
  completedWorkouts: Workout[],
  nowDate: Date = new Date()
): PtProgressSummary {
  const sessionsPerWeek = clampPtFrequency(config.sessionsPerWeek);
  const totalWeeks = clampPtDurationWeeks(config.durationWeeks);
  const totalTarget = sessionsPerWeek * totalWeeks;

  const startLocal = new Date(`${config.startDate}T12:00:00`);
  const endLocal = new Date(startLocal);
  endLocal.setDate(endLocal.getDate() + totalWeeks * 7 - 1);
  const endDateYmd = toLocalDateString(endLocal);

  const todayNoon = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
    12,
    0,
    0,
    0
  );
  const diffDays = Math.floor(
    (todayNoon.getTime() - startLocal.getTime()) / (1000 * 60 * 60 * 24)
  );
  const rawWeek = diffDays < 0 ? 1 : Math.floor(diffDays / 7) + 1;
  const currentWeek = Math.max(1, Math.min(totalWeeks, rawWeek));

  const currentWeekMondayYmd = toLocalDateString(getMondayOfDate(nowDate));
  const nextWeekMonday = getMondayOfDate(nowDate);
  nextWeekMonday.setDate(nextWeekMonday.getDate() + 7);
  const nextWeekMondayYmd = toLocalDateString(nextWeekMonday);

  let totalCompleted = 0;
  let completedThisWeek = 0;

  for (const w of completedWorkouts) {
    if (!w.completedAt || w.dayKey !== PT_DAY_KEY) continue;
    const completedYmd = toLocalDateString(new Date(w.completedAt));
    if (completedYmd < config.startDate) continue;
    totalCompleted += 1;
    if (completedYmd >= currentWeekMondayYmd && completedYmd < nextWeekMondayYmd) {
      completedThisWeek += 1;
    }
  }

  const todayYmd = toLocalDateString(nowDate);
  const isCompleted =
    (totalTarget > 0 && totalCompleted >= totalTarget) || todayYmd > endDateYmd;
  const completionPct =
    totalTarget > 0
      ? Math.min(100, Math.round((totalCompleted / totalTarget) * 100))
      : 0;

  return {
    currentWeek,
    totalWeeks,
    isCompleted,
    endDateYmd,
    completedThisWeek,
    sessionsPerWeek,
    totalCompleted,
    totalTarget,
    completionPct,
  };
}
