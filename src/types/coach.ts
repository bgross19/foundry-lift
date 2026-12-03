import type {
  PlannedWorkout,
  PlannedWorkoutSport,
  RunCategory,
  RunPriority,
  RunWorkoutNode,
} from './running';

export interface CoachProfile {
  userId: string;
  displayName: string;
  organization: string;
  bio: string;
  updatedAt: string;
}

export type CoachAthleteLinkStatus = 'pending' | 'active' | 'revoked';

export interface CoachAthleteLink {
  id: string;
  coachId: string;
  athleteId: string | null;
  inviteCode: string;
  inviteLabel: string;
  athleteName: string;
  athleteEmail: string;
  status: CoachAthleteLinkStatus;
  createdAt: string;
  acceptedAt: string | null;
  updatedAt: string;
  coachProfile?: Pick<CoachProfile, 'displayName' | 'organization'> | null;
}

export interface TrainingGroup {
  id: string;
  coachId: string;
  name: string;
  description: string;
  color: string;
  memberAthleteIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PlanTemplateItem {
  id: string;
  weekOffset: number; // 0 = week 1
  dayOfWeek: number; // 0 = Mon .. 6 = Sun
  sport: PlannedWorkoutSport;
  title: string;
  notes: string;
  runCategory?: RunCategory;
  priority?: RunPriority;
  steps?: RunWorkoutNode[];
  strengthDayKey?: string;
}

export interface PlanTemplate {
  id: string;
  coachId: string;
  name: string;
  description: string;
  weeks: number;
  items: PlanTemplateItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AthleteRosterSummary {
  athleteId: string;
  activeSplit: string;
  activeGymProfile: string;
  units: 'lbs' | 'kg';
  plannedWorkouts: PlannedWorkout[];
  completedLifts: Array<{
    id: string;
    title: string;
    dayKey: string;
    splitId: string;
    completedAt: string;
    durationSec: number;
    totalVolume: number;
  }>;
}

export interface AthleteComplianceStats {
  plannedRuns: number;
  completedRuns: number;
  skippedRuns: number;
  adherencePct: number | null;
  completedLifts: number;
  recentFeedbackCount: number;
}
