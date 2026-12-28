import type {
  ActiveRunPlanState,
  RunDistanceUnit,
  RunningPaceProfile,
  SavedRunWeekRoutine,
} from './running';

export type EquipmentKey =
  | 'barbell'
  | 'rack'
  | 'dumbbell'
  | 'bench'
  | 'kettlebell'
  | 'bodyweight'
  | 'pullup_bar'
  | 'dip_bar'
  | 'landmine'
  | 'trap_bar'
  | 'band'
  | 'cable'
  | 'machine'
  | 'leg_press'
  | 'hack_squat'
  | 'leg_extension'
  | 'leg_curl'
  | 'calf_machine'
  | 'hip_abduction'
  | 'chest_press_machine'
  | 'pec_deck'
  | 'shoulder_press_machine'
  | 'lat_pulldown'
  | 'row_machine'
  | 'preacher_curl_machine';

export type TrainingModifier = 'normal' | 'pre_long_run' | 'deload';

export type MuscleGroup =
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'core'
  | 'neck';

export type SplitId =
  | 'ppl'
  | 'runner'
  | 'torso_limbs'
  | 'upper_lower'
  | 'full_body'
  | 'custom';

export type GymProfileId = 'school' | 'commercial' | 'home' | 'bodyweight' | 'custom';

export type SavedGymProfileId = Exclude<GymProfileId, 'custom'>;

export type MovementPattern =
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'calf'
  | 'horizontal_push'
  | 'vertical_push'
  | 'horizontal_pull'
  | 'vertical_pull'
  | 'fly_raise'
  | 'biceps'
  | 'triceps'
  | 'core'
  | 'neck'
  | 'mobility'
  | 'physical_therapy';

export type ExerciseCategory = 'compound' | 'isolation';

export type LoadType = 'barbell' | 'dumbbell' | 'bodyweight_plus' | 'machine' | 'band';

export type DumbbellMode = 'each' | 'single';

export type EffortRating = 'easy' | 'target' | 'hard';

export type Units = 'lbs' | 'kg';

export type ThemeMode = 'dark' | 'light';

export type LineupSwipeAction = 'swap' | 'remove' | 'pin' | 'none';

export type LineupDefaultMode = 'shuffle' | 'repeat';

export type ProgressStatId =
  | 'sessions_7d'
  | 'volume_7d'
  | 'effort_80_20'
  | 'weekly_streak'
  | 'working_sets_7d'
  | 'run_distance_7d'
  | 'prs_30d';

export interface ExerciseDef {
  id: string;
  name: string;
  category: ExerciseCategory;
  movementPattern: MovementPattern;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  requiredEquipment: EquipmentKey[];
  loadType: LoadType;
  dumbbellMode?: DumbbellMode;
  runnerFriendly: boolean;
  formCue: string;
  isCustom?: boolean;
  updatedAt?: string;
}

export type EquipmentMap = Record<EquipmentKey, boolean>;

export interface WeeklyDigestPreferences {
  enabled: boolean;
  dayOfWeek: number; // 0 (Sunday) .. 6 (Saturday)
  hour: number; // 0 .. 23 local hour
  timezone: string;
  includeLifts: boolean;
  includeRuns: boolean;
  includeUpcoming: boolean;
  monthlyWrappedEnabled?: boolean;
  annualWrappedEnabled?: boolean;
  weeklyRecapNotificationEnabled?: boolean;
  lastSentAt?: string | null;
  updatedAt: string;
}

/** Non-identifying weight baselines produced by the optional onboarding estimator. */
export interface StartingWeightBaselines {
  barbellLower: number;
  barbellUpperPush: number;
  barbellUpperPull: number;
  dumbbellCompound: number;
  dumbbellIsolation: number;
  machineBase: number;
  /** Optional per-exercise working weights from Advanced Mode (e.g. Big 3 + customized lifts). */
  exerciseOverrides?: Record<string, number>;
}

export type PtBodyRegion =
  | 'knee'
  | 'hip_glute'
  | 'ankle_foot'
  | 'shoulder'
  | 'low_back_core'
  | 'neck'
  | 'custom';

export interface PtExercisePrescription {
  exerciseId: string;
  sets: number;
  reps: number;
  restSec?: number;
  note?: string;
}

export interface PhysicalTherapyConfig {
  enabled: boolean;
  programName: string;
  focusRegion: PtBodyRegion;
  sessionsPerWeek: number;
  durationWeeks: number;
  startDate: string; // YYYY-MM-DD local date
  preferredDaysOfWeek?: number[];
  exercises: PtExercisePrescription[];
  notes?: string;
  updatedAt: string;
}

export interface UserSettings {
  activeSplit: SplitId;
  activeGymProfile: GymProfileId;
  equipment: EquipmentMap;
  gymProfileEquipment?: Partial<Record<SavedGymProfileId, EquipmentMap>>;
  liftsPerWorkout: number;
  setsPerLift: number;
  isolationSetsPerLift?: number;
  compoundRepMin: number;
  compoundRepMax: number;
  isolationRepMin: number;
  isolationRepMax: number;
  compoundRestSec: number;
  isolationRestSec: number;
  barbellWeight: number;
  maxDumbbellWeight: number;
  keepScreenAwake: boolean;
  trainingModifier: TrainingModifier;
  stravaAutoPost: boolean;
  garminAutoSync?: boolean;
  stravaRichSummary?: boolean;
  nativeHealthSyncEnabled?: boolean;
  units: Units;
  theme: ThemeMode;
  autoWarmups: boolean;
  autoSupersets: boolean;
  soundEnabled: boolean;
  lockScreenNotifications: boolean;
  runnerFeaturesEnabled: boolean;
  cyclingFeaturesEnabled?: boolean;
  cyclingFtpWatts?: number | null;
  coachModeEnabled?: boolean;
  ptModeEnabled?: boolean;
  runDistanceUnit?: RunDistanceUnit;
  runningPaceProfile?: RunningPaceProfile | null;
  activeRunPlan?: ActiveRunPlanState | null;
  savedRunWeekRoutines?: SavedRunWeekRoutine[];
  startingWeights?: StartingWeightBaselines | null;
  lineupSwipeLeftAction?: LineupSwipeAction;
  lineupSwipeRightAction?: LineupSwipeAction;
  autoMinimizeCompletedLifts?: boolean;
  autoStartRestTimer?: boolean;
  weeklySessionGoal?: number;
  progressStatCards?: ProgressStatId[];
  defaultConsistencyWeeks?: 8 | 16;
  defaultReadinessView?: 'bars' | 'map';
  defaultLineupMode?: LineupDefaultMode;
  showExerciseImages?: boolean;
  weeklyDigest?: WeeklyDigestPreferences;
  physicalTherapy?: PhysicalTherapyConfig | null;
  ptFullAppTrialStartedAt?: string | null;
  updatedAt: string;
}

export interface WorkoutSet {
  id: string;
  setIndex: number;
  isWarmup: boolean;
  weight: number;
  reps: number;
  completed: boolean;
  isPr: boolean;
  completedAt: string | null;
  updatedAt: string;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  orderIndex: number;
  supersetGroup: string | null;
  targetRepMin: number;
  targetRepMax: number;
  restSec: number;
  effortRating: EffortRating | null;
  sets: WorkoutSet[];
  updatedAt: string;
  // Transient UI/generator metadata (not required in DB)
  progressionNote?: string;
  progressionBadge?: 'up_weight' | 'up_reps' | 'hold' | 'new';
  targetRangeLabel?: string;
  suggestedWeightMax?: number;
  goalRepMin?: number;
  goalRepMax?: number;
}

export interface Workout {
  id: string;
  splitId: SplitId;
  dayKey: string;
  title: string;
  gymProfile: GymProfileId;
  startedAt: string;
  completedAt: string | null;
  durationSec: number;
  totalVolume: number;
  notes: string;
  cooldownCompleted: boolean;
  sessionRpe?: number | null;
  painScore?: number | null;
  stravaActivityId?: number | null;
  exercises: WorkoutExercise[];
  updatedAt: string;
}

export interface StravaStatus {
  configured: boolean;
  connected: boolean;
  athleteId: number | null;
  athleteName: string | null;
  scope: string | null;
  connectedAt: string | null;
}

export interface StravaRunSummary {
  id: number;
  name: string;
  sportType: string;
  startDate: string;
  distanceMeters: number;
  movingTimeSec: number;
  elapsedTimeSec: number;
  elevationGainMeters: number;
  sufferScore: number | null;
  averageHeartrate: number | null;
  averageWatts?: number | null;
  workoutType: number | null;
  source?: 'strava' | 'garmin';
  garminActivityId?: string;
}

export interface ExercisePreference {
  exerciseId: string;
  pinned: boolean;
  excluded: boolean;
  personalNote: string;
  updatedAt: string;
}

export interface MuscleFreshness {
  muscle: MuscleGroup;
  freshnessPct: number; // 0..100
  lastTrainedAt: string | null;
  weeklyWorkingSets: number;
}

export interface SplitSlot {
  muscles: MuscleGroup[];
  category: ExerciseCategory;
  preferredPatterns?: MovementPattern[];
}

export interface SplitDayDef {
  key: string;
  label: string;
  shortLabel: string;
  description: string;
  targetMuscles: MuscleGroup[];
  slots: SplitSlot[];
}

export interface SplitDef {
  id: SplitId;
  name: string;
  shortName: string;
  tagline: string;
  defaultLifts: number;
  days: SplitDayDef[];
}
