import type { StravaRunSummary, Workout } from './workout';

export type RunDistanceUnit = 'mi' | 'km';
export type RunStepDistanceUnit = 'mi' | 'km' | 'm';
export type RunStepDurationType = 'distance' | 'time' | 'open';
export type RunStepIntensity = 'warmup' | 'active' | 'recovery' | 'rest' | 'cooldown';

export type PaceZoneId = 'easy' | 'marathon' | 'threshold' | 'interval' | 'repetition';
export type RunTargetType =
  | 'open'
  | 'pace_zone'
  | 'pace_range'
  | 'power_zone'
  | 'power_range'
  | 'hr_zone'
  | 'hr_range'
  | 'rpe';

export interface RunStepTarget {
  type: RunTargetType;
  paceZone?: PaceZoneId;
  fastSecPerKm?: number;
  slowSecPerKm?: number;
  powerZone?: number; // 1..7 cycling Coggan power zone
  powerLowWatts?: number;
  powerHighWatts?: number;
  hrZone?: number;
  hrLowBpm?: number;
  hrHighBpm?: number;
  rpeMin?: number;
  rpeMax?: number;
}

export interface RunLeafStep {
  kind: 'step';
  id: string;
  label?: string;
  intensity: RunStepIntensity;
  durationType: RunStepDurationType;
  durationValue?: number;
  durationUnit?: RunStepDistanceUnit;
  target: RunStepTarget;
  notes?: string;
}

export interface RunRepeatBlock {
  kind: 'repeat';
  id: string;
  repeatCount: number;
  steps: RunLeafStep[];
}

export type RunWorkoutNode = RunLeafStep | RunRepeatBlock;

export type RunCategory = 'easy' | 'workout' | 'tempo' | 'long_run' | 'race' | 'recovery';
export type RunPriority = 'easy' | 'key' | 'long_run' | 'race';
export type PlannedWorkoutSport =
  | 'run'
  | 'bike'
  | 'strength'
  | 'mobility'
  | 'physical_therapy';
export type PlannedWorkoutStatus = 'planned' | 'completed' | 'skipped';
export type PlannedWorkoutSource = 'manual' | 'plan' | 'coach' | 'tempohq';

export interface PlannedWorkout {
  id: string;
  scheduledDate: string; // YYYY-MM-DD (local date)
  sport: PlannedWorkoutSport;
  title: string;
  notes: string;
  status: PlannedWorkoutStatus;
  source?: PlannedWorkoutSource;
  externalSourceId?: string | null;
  runCategory?: RunCategory;
  priority?: RunPriority;
  estimatedDistanceMeters?: number | null;
  estimatedDurationSec?: number | null;
  steps?: RunWorkoutNode[];
  strengthDayKey?: string;
  strengthSnapshot?: Workout | null;
  reminderEnabled?: boolean;
  reminderTime?: string | null;
  reminderTimezone?: string | null;
  reminderSentAt?: string | null;
  completedWorkoutId?: string | null;
  completedStravaActivityId?: number | null;
  stravaActual?: StravaRunSummary | null;
  intervalsEventId?: number | null;
  garminWorkoutId?: string | null;
  garminScheduleId?: string | null;
  garminSyncedHash?: string | null;
  wahooPlanId?: string | null;
  wahooWorkoutId?: string | null;
  coachId?: string | null;
  groupId?: string | null;
  coachComment?: string;
  athleteComment?: string;
  athleteRpe?: number | null;
  updatedAt: string;
}

export type RaceDistanceKey = '5k' | '10k' | 'half' | 'marathon';

export interface PaceZoneBounds {
  fastSecPerKm: number;
  slowSecPerKm: number;
}

export interface RunningPaceProfile {
  source: 'race' | 'threshold' | 'manual';
  raceDistance?: RaceDistanceKey;
  raceTimeSec?: number;
  thresholdSecPerKm: number;
  zones: Record<PaceZoneId, PaceZoneBounds>;
  updatedAt: string;
}

export interface IntervalsStatus {
  connected: boolean;
  athleteId: string | null;
  athleteName: string | null;
  authMode: 'api_key' | 'oauth' | null;
  oauthConfigured: boolean;
  connectedAt: string | null;
}

export interface GarminStatus {
  configured: boolean;
  connected: boolean;
  garminUserId: string | null;
  permissions: string[];
  connectedAt: string | null;
}

export interface TempoHqLinkStatus {
  configured: boolean;
  connected: boolean;
  teamName: string | null;
  athleteName: string | null;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastSyncCount: number;
  discountEligible: boolean;
}

export type RunPlanLevel = 'base' | 'performance';
export type RunPlanPhase = 'Base' | 'Build' | 'Cutback' | 'Peak' | 'Taper' | 'Race Week';

export interface RunPlanProvider {
  id: string;
  name: string;
  tagline?: string;
  websiteUrl?: string;
  badgeLabel?: string;
  license?: string;
}

export interface RunPlanDaySpec {
  dayOfWeek: number; // 0 = Mon .. 6 = Sun
  title: string;
  runCategory: RunCategory;
  priority: RunPriority;
  notes?: string;
  steps: RunWorkoutNode[];
}

export interface RunPlanWeekSpec {
  weekNumber: number;
  phase: RunPlanPhase;
  focusNote?: string;
  days: RunPlanDaySpec[];
}

export interface FoundryRunPlanV1 {
  schemaVersion: 'foundry-plan/v1';
  id: string;
  name: string;
  distance: RaceDistanceKey;
  level: RunPlanLevel;
  weeksCount: number;
  daysPerWeek: number;
  peakWeeklyMiles: number;
  summary: string;
  tags?: string[];
  provider: RunPlanProvider;
  weeks: RunPlanWeekSpec[];
}

export interface ActiveRunPlanState {
  blockId: string;
  planId: string;
  planName: string;
  distance: RaceDistanceKey;
  level: RunPlanLevel;
  provider: RunPlanProvider;
  raceName: string;
  raceDate: string; // YYYY-MM-DD
  startMonday: string; // YYYY-MM-DD
  totalWeeks: number;
  trimmedWeeks: number;
  longRunDay: 5 | 6; // 5 = Sat, 6 = Sun
  weekPhases: Array<{
    weekNumber: number;
    phase: RunPlanPhase;
    mondayDate: string;
  }>;
  importedAt: string;
}

export interface SavedRunWeekRoutineItem {
  dayOfWeek: number; // 0 = Mon .. 6 = Sun
  sport?: 'run' | 'bike';
  title: string;
  notes: string;
  runCategory?: RunCategory;
  priority?: RunPriority;
  steps: RunWorkoutNode[];
}

export interface SavedRunWeekRoutine {
  id: string;
  name: string;
  items: SavedRunWeekRoutineItem[];
  updatedAt: string;
}
