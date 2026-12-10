import type { StravaRunSummary } from './workout';

export type RunDistanceUnit = 'mi' | 'km';
export type RunStepDistanceUnit = 'mi' | 'km' | 'm';
export type RunStepDurationType = 'distance' | 'time' | 'open';
export type RunStepIntensity = 'warmup' | 'active' | 'recovery' | 'rest' | 'cooldown';

export type PaceZoneId = 'easy' | 'marathon' | 'threshold' | 'interval' | 'repetition';
export type RunTargetType = 'open' | 'pace_zone' | 'pace_range' | 'hr_zone' | 'hr_range' | 'rpe';

export interface RunStepTarget {
  type: RunTargetType;
  paceZone?: PaceZoneId;
  fastSecPerKm?: number;
  slowSecPerKm?: number;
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
export type PlannedWorkoutSport = 'run' | 'strength' | 'mobility';
export type PlannedWorkoutStatus = 'planned' | 'completed' | 'skipped';

export interface PlannedWorkout {
  id: string;
  scheduledDate: string; // YYYY-MM-DD (local date)
  sport: PlannedWorkoutSport;
  title: string;
  notes: string;
  status: PlannedWorkoutStatus;
  runCategory?: RunCategory;
  priority?: RunPriority;
  estimatedDistanceMeters?: number | null;
  estimatedDurationSec?: number | null;
  steps?: RunWorkoutNode[];
  strengthDayKey?: string;
  completedWorkoutId?: string | null;
  completedStravaActivityId?: number | null;
  stravaActual?: StravaRunSummary | null;
  intervalsEventId?: number | null;
  garminWorkoutId?: string | null;
  garminScheduleId?: string | null;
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
