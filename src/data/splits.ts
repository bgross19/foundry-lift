import type {
  EquipmentKey,
  EquipmentMap,
  GymProfileId,
  MuscleGroup,
  SplitDayDef,
  SplitDef,
  SplitId,
  UserSettings,
} from '../types/workout';

export const EQUIPMENT_LABELS: Record<EquipmentKey, string> = {
  barbell: 'Barbells & Plates',
  rack: 'Squat Rack / Cage',
  dumbbell: 'Dumbbells',
  bench: 'Adjustable Bench',
  kettlebell: 'Kettlebells',
  bodyweight: 'Bodyweight / Floor',
  pullup_bar: 'Pull-Up Bar',
  dip_bar: 'Dip Station / Parallel Bars',
  landmine: 'Landmine Attachment',
  trap_bar: 'Trap Bar / Hex Bar',
  band: 'Resistance Bands',
  cable: 'Cable Machine',
  machine: 'Machines (Leg Press / Pulldown / Curl)',
};

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  glutes: 'Glutes',
  calves: 'Calves',
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  core: 'Core',
  neck: 'Neck',
};

export const SCHOOL_GYM_EQUIPMENT: EquipmentMap = {
  barbell: true,
  rack: true,
  dumbbell: true,
  bench: true,
  kettlebell: true,
  bodyweight: true,
  pullup_bar: true,
  dip_bar: true,
  landmine: true,
  trap_bar: true,
  band: true,
  cable: false,
  machine: false,
};

export const COMMERCIAL_GYM_EQUIPMENT: EquipmentMap = {
  barbell: true,
  rack: true,
  dumbbell: true,
  bench: true,
  kettlebell: true,
  bodyweight: true,
  pullup_bar: true,
  dip_bar: true,
  landmine: true,
  trap_bar: true,
  band: true,
  cable: true,
  machine: true,
};

export const HOME_GYM_EQUIPMENT: EquipmentMap = {
  barbell: false,
  rack: false,
  dumbbell: true,
  bench: true,
  kettlebell: true,
  bodyweight: true,
  pullup_bar: true,
  dip_bar: false,
  landmine: false,
  trap_bar: false,
  band: true,
  cable: false,
  machine: false,
};

export const BODYWEIGHT_GYM_EQUIPMENT: EquipmentMap = {
  barbell: false,
  rack: false,
  dumbbell: false,
  bench: false,
  kettlebell: false,
  bodyweight: true,
  pullup_bar: false,
  dip_bar: false,
  landmine: false,
  trap_bar: false,
  band: false,
  cable: false,
  machine: false,
};

export const GYM_PROFILE_PRESETS: Record<Exclude<GymProfileId, 'custom'>, { label: string; equipment: EquipmentMap }> = {
  school: {
    label: 'School Gym',
    equipment: SCHOOL_GYM_EQUIPMENT,
  },
  commercial: {
    label: 'Commercial Gym',
    equipment: COMMERCIAL_GYM_EQUIPMENT,
  },
  home: {
    label: 'Home Gym',
    equipment: HOME_GYM_EQUIPMENT,
  },
  bodyweight: {
    label: 'Body Weight Workout',
    equipment: BODYWEIGHT_GYM_EQUIPMENT,
  },
};

export function formatGymProfileLabel(profile: GymProfileId): string {
  if (profile === 'commercial') return 'Commercial Gym';
  if (profile === 'home') return 'Home Gym';
  if (profile === 'bodyweight') return 'Body Weight Workout';
  if (profile === 'custom') return 'Custom Gym';
  return 'School Gym';
}

export const DEFAULT_SETTINGS: UserSettings = {
  activeSplit: 'ppl',
  activeGymProfile: 'school',
  equipment: { ...SCHOOL_GYM_EQUIPMENT },
  liftsPerWorkout: 7,
  setsPerLift: 3,
  isolationSetsPerLift: 2,
  compoundRepMin: 5,
  compoundRepMax: 8,
  isolationRepMin: 8,
  isolationRepMax: 12,
  compoundRestSec: 150,
  isolationRestSec: 75,
  barbellWeight: 45,
  maxDumbbellWeight: 80,
  keepScreenAwake: true,
  trainingModifier: 'normal',
  stravaAutoPost: false,
  units: 'lbs',
  theme: 'light',
  autoWarmups: true,
  autoSupersets: true,
  soundEnabled: true,
  lockScreenNotifications: false,
  runnerFeaturesEnabled: false,
  coachModeEnabled: false,
  lineupSwipeLeftAction: 'swap',
  lineupSwipeRightAction: 'remove',
  autoMinimizeCompletedLifts: true,
  autoStartRestTimer: true,
  weeklySessionGoal: 3,
  progressStatCards: ['sessions_7d', 'volume_7d', 'effort_80_20'],
  defaultConsistencyWeeks: 8,
  defaultReadinessView: 'bars',
  defaultLineupMode: 'shuffle',
  showExerciseImages: true,
  updatedAt: new Date(0).toISOString(),
};

export const SPLITS: Record<SplitId, SplitDef> = {
  ppl: {
    id: 'ppl',
    name: 'Legs / Push / Pull',
    shortName: 'Legs / Push / Pull',
    tagline: '3-day rotating strength & hypertrophy split',
    defaultLifts: 7,
    days: [
      {
        key: 'legs',
        label: 'Legs',
        shortLabel: 'Legs',
        description: 'Quads, posterior chain, calves & trunk stability',
        targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'core'],
        slots: [
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['squat'] },
          { muscles: ['hamstrings', 'glutes'], category: 'compound', preferredPatterns: ['hinge'] },
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['lunge'] },
          { muscles: ['hamstrings', 'glutes'], category: 'isolation', preferredPatterns: ['hinge'] },
          { muscles: ['calves'], category: 'isolation', preferredPatterns: ['calf'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['quads', 'glutes'], category: 'isolation' },
          { muscles: ['calves', 'core'], category: 'isolation' },
        ],
      },
      {
        key: 'push',
        label: 'Push',
        shortLabel: 'Push',
        description: 'Chest, shoulders & triceps',
        targetMuscles: ['chest', 'shoulders', 'triceps'],
        slots: [
          { muscles: ['chest'], category: 'compound', preferredPatterns: ['horizontal_push'] },
          { muscles: ['shoulders'], category: 'compound', preferredPatterns: ['vertical_push'] },
          { muscles: ['chest'], category: 'compound', preferredPatterns: ['horizontal_push'] },
          { muscles: ['shoulders'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['chest'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['triceps'], category: 'isolation', preferredPatterns: ['triceps'] },
          { muscles: ['triceps'], category: 'isolation', preferredPatterns: ['triceps'] },
          { muscles: ['shoulders'], category: 'isolation', preferredPatterns: ['fly_raise'] },
        ],
      },
      {
        key: 'pull',
        label: 'Pull',
        shortLabel: 'Pull',
        description: 'Vertical & horizontal back, rear delts, biceps & core',
        targetMuscles: ['back', 'biceps', 'shoulders', 'core'],
        slots: [
          { muscles: ['back'], category: 'compound', preferredPatterns: ['vertical_pull'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['horizontal_pull'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['horizontal_pull', 'vertical_pull'] },
          { muscles: ['shoulders', 'back'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['biceps'], category: 'isolation', preferredPatterns: ['biceps'] },
          { muscles: ['biceps'], category: 'isolation', preferredPatterns: ['biceps'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['back'], category: 'isolation', preferredPatterns: ['horizontal_pull'] },
        ],
      },
    ],
  },

  runner: {
    id: 'runner',
    name: 'Runner / Marathon Strength',
    shortName: 'Marathon Runner',
    tagline: 'Low-DOMS single-leg stability, posterior chain, calves & posture',
    defaultLifts: 6,
    days: [
      {
        key: 'runner_lower',
        label: 'Lower Stability & Power',
        shortLabel: 'Lower',
        description: 'Single-leg strength, hamstring resilience, glutes & calf durability',
        targetMuscles: ['glutes', 'hamstrings', 'quads', 'calves', 'core'],
        slots: [
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['lunge', 'squat'] },
          { muscles: ['hamstrings', 'glutes'], category: 'compound', preferredPatterns: ['hinge'] },
          { muscles: ['glutes', 'quads'], category: 'compound', preferredPatterns: ['lunge'] },
          { muscles: ['calves'], category: 'isolation', preferredPatterns: ['calf'] },
          { muscles: ['hamstrings', 'glutes'], category: 'isolation' },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['calves'], category: 'isolation', preferredPatterns: ['calf'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
        ],
      },
      {
        key: 'runner_upper',
        label: 'Upper Posture & Trunk',
        shortLabel: 'Upper & Core',
        description: 'Upper-back posture, shoulder endurance & anti-rotation trunk stability',
        targetMuscles: ['back', 'chest', 'shoulders', 'core', 'biceps', 'triceps'],
        slots: [
          { muscles: ['back'], category: 'compound', preferredPatterns: ['horizontal_pull'] },
          { muscles: ['chest'], category: 'compound', preferredPatterns: ['horizontal_push'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['vertical_pull'] },
          { muscles: ['shoulders'], category: 'compound', preferredPatterns: ['vertical_push'] },
          { muscles: ['shoulders', 'back'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['triceps', 'biceps'], category: 'isolation' },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
        ],
      },
    ],
  },

  torso_limbs: {
    id: 'torso_limbs',
    name: 'Torso / Limbs Classic',
    shortName: 'Torso / Limbs',
    tagline: 'Day 1 Legs · Day 2 Torso (Chest/Back/Delts) · Day 3 Arms, Calves & Core/Neck',
    defaultLifts: 7,
    days: [
      {
        key: 'tl_legs',
        label: 'Legs',
        shortLabel: 'Legs',
        description: 'Quads, hamstrings & glutes',
        targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves'],
        slots: [
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['squat'] },
          { muscles: ['hamstrings', 'glutes'], category: 'compound', preferredPatterns: ['hinge'] },
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['lunge'] },
          { muscles: ['hamstrings', 'glutes'], category: 'isolation' },
          { muscles: ['quads'], category: 'isolation' },
          { muscles: ['calves'], category: 'isolation', preferredPatterns: ['calf'] },
          { muscles: ['glutes'], category: 'isolation' },
          { muscles: ['calves'], category: 'isolation' },
        ],
      },
      {
        key: 'tl_torso',
        label: 'Torso (Chest / Back / Shoulders)',
        shortLabel: 'Torso',
        description: 'Antagonist push/pull upper torso pairing',
        targetMuscles: ['chest', 'back', 'shoulders'],
        slots: [
          { muscles: ['chest'], category: 'compound', preferredPatterns: ['horizontal_push'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['vertical_pull'] },
          { muscles: ['shoulders'], category: 'compound', preferredPatterns: ['vertical_push'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['horizontal_pull'] },
          { muscles: ['chest'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['shoulders'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['back', 'shoulders'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['chest'], category: 'compound' },
        ],
      },
      {
        key: 'tl_arms_core',
        label: 'Arms, Calves & Core/Neck',
        shortLabel: 'Arms & Core',
        description: 'Direct biceps/triceps, calves, trunk stability & neck',
        targetMuscles: ['biceps', 'triceps', 'calves', 'core', 'neck'],
        slots: [
          { muscles: ['triceps'], category: 'compound', preferredPatterns: ['triceps', 'horizontal_push'] },
          { muscles: ['biceps'], category: 'isolation', preferredPatterns: ['biceps'] },
          { muscles: ['triceps'], category: 'isolation', preferredPatterns: ['triceps'] },
          { muscles: ['biceps'], category: 'isolation', preferredPatterns: ['biceps'] },
          { muscles: ['calves'], category: 'isolation', preferredPatterns: ['calf'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['neck', 'core'], category: 'isolation' },
          { muscles: ['triceps'], category: 'isolation', preferredPatterns: ['triceps'] },
        ],
      },
    ],
  },

  upper_lower: {
    id: 'upper_lower',
    name: 'Upper / Lower',
    shortName: 'Upper / Lower',
    tagline: '2-day alternating split (great for 2–4 lifting days/week)',
    defaultLifts: 7,
    days: [
      {
        key: 'upper',
        label: 'Upper Body',
        shortLabel: 'Upper',
        description: 'Horizontal & vertical push/pull + arms',
        targetMuscles: ['chest', 'back', 'shoulders', 'biceps', 'triceps'],
        slots: [
          { muscles: ['chest'], category: 'compound', preferredPatterns: ['horizontal_push'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['horizontal_pull'] },
          { muscles: ['shoulders'], category: 'compound', preferredPatterns: ['vertical_push'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['vertical_pull'] },
          { muscles: ['shoulders'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['biceps'], category: 'isolation', preferredPatterns: ['biceps'] },
          { muscles: ['triceps'], category: 'isolation', preferredPatterns: ['triceps'] },
          { muscles: ['chest', 'back'], category: 'isolation' },
        ],
      },
      {
        key: 'lower',
        label: 'Lower Body',
        shortLabel: 'Lower',
        description: 'Squat, hinge, single-leg, calves & core',
        targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'core'],
        slots: [
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['squat'] },
          { muscles: ['hamstrings', 'glutes'], category: 'compound', preferredPatterns: ['hinge'] },
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['lunge'] },
          { muscles: ['hamstrings', 'glutes'], category: 'isolation' },
          { muscles: ['calves'], category: 'isolation', preferredPatterns: ['calf'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['calves'], category: 'isolation' },
        ],
      },
    ],
  },

  full_body: {
    id: 'full_body',
    name: 'Full Body',
    shortName: 'Full Body',
    tagline: 'Balanced total-body sessions for busy or 2–3 day weeks',
    defaultLifts: 6,
    days: [
      {
        key: 'full_a',
        label: 'Full Body A (Squat & Push Focus)',
        shortLabel: 'Full A',
        description: 'Squat pattern, chest press, vertical pull, hinge accessory & core',
        targetMuscles: ['quads', 'chest', 'back', 'hamstrings', 'shoulders', 'core'],
        slots: [
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['squat'] },
          { muscles: ['chest'], category: 'compound', preferredPatterns: ['horizontal_push'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['vertical_pull'] },
          { muscles: ['hamstrings', 'glutes'], category: 'compound', preferredPatterns: ['hinge'] },
          { muscles: ['shoulders'], category: 'isolation', preferredPatterns: ['fly_raise'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['biceps', 'triceps'], category: 'isolation' },
          { muscles: ['calves'], category: 'isolation' },
        ],
      },
      {
        key: 'full_b',
        label: 'Full Body B (Hinge & Overhead Focus)',
        shortLabel: 'Full B',
        description: 'Hinge pattern, overhead press, horizontal row, single-leg & arms',
        targetMuscles: ['hamstrings', 'shoulders', 'back', 'quads', 'glutes', 'calves', 'core'],
        slots: [
          { muscles: ['hamstrings', 'glutes'], category: 'compound', preferredPatterns: ['hinge'] },
          { muscles: ['shoulders'], category: 'compound', preferredPatterns: ['vertical_push'] },
          { muscles: ['back'], category: 'compound', preferredPatterns: ['horizontal_pull'] },
          { muscles: ['quads', 'glutes'], category: 'compound', preferredPatterns: ['lunge'] },
          { muscles: ['calves'], category: 'isolation', preferredPatterns: ['calf'] },
          { muscles: ['core'], category: 'isolation', preferredPatterns: ['core'] },
          { muscles: ['triceps', 'biceps'], category: 'isolation' },
          { muscles: ['chest'], category: 'isolation' },
        ],
      },
    ],
  },

  custom: {
    id: 'custom',
    name: 'Custom Muscle Picker',
    shortName: 'Custom Picker',
    tagline: 'Pick exactly which muscle groups you want to hit today',
    defaultLifts: 6,
    days: [
      {
        key: 'custom',
        label: 'Custom Target',
        shortLabel: 'Custom',
        description: 'Tap any combination of muscles below to build today’s session',
        targetMuscles: ['chest', 'back', 'quads', 'core'],
        slots: [],
      },
    ],
  },
};

export const MOBILITY_DAY_KEY = 'mobility';

export function normalizeSplitId(raw: unknown): SplitId {
  if (typeof raw === 'string' && raw in SPLITS) {
    return raw as SplitId;
  }
  return 'ppl';
}

export const MOBILITY_DAY_DEF: SplitDayDef = {
  key: MOBILITY_DAY_KEY,
  label: 'Stretching & Mobility',
  shortLabel: 'Mobility',
  description: 'Full-body mobility, hip openers, thoracic spine & recovery holds',
  targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'back', 'shoulders'],
  slots: [],
};
