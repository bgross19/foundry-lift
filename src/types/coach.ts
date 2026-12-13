import type {
  PlannedWorkout,
  PlannedWorkoutSport,
  RunCategory,
  RunPriority,
  RunWorkoutNode,
} from './running';
import type { EffortRating } from './workout';

export type PractitionerRole = 'coach' | 'pt' | 'both';
export type PractitionerLinkType = 'coach' | 'pt';
export type LinkAccessScope = 'standard' | 'pt_patient_free';

export interface CoachProfile {
  userId: string;
  displayName: string;
  organization: string;
  bio: string;
  practitionerRole?: PractitionerRole;
  credentials?: string;
  clinicName?: string;
  contactEmail?: string;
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
  linkType?: PractitionerLinkType;
  accessScope?: LinkAccessScope;
  createdAt: string;
  acceptedAt: string | null;
  updatedAt: string;
  coachProfile?: Pick<
    CoachProfile,
    'displayName' | 'organization' | 'credentials' | 'clinicName'
  > | null;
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

export interface PrescribedExerciseDraft {
  exerciseId: string;
  sets: number;
  targetRepMin: number;
  targetRepMax: number;
  targetWeight?: number | null;
  loadInstruction?: string;
  restSec: number;
  supersetGroup?: string | null;
  coachCue?: string;
}

export interface CompletedSetDetail {
  setIndex: number;
  isWarmup: boolean;
  weight: number;
  reps: number;
  completed: boolean;
  isPr: boolean;
}

export interface CompletedExerciseDetail {
  id: string;
  exerciseId: string;
  orderIndex: number;
  effortRating: EffortRating | null;
  sets: CompletedSetDetail[];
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
  prescribedExercises?: PrescribedExerciseDraft[];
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
    sessionRpe?: number | null;
    painScore?: number | null;
    notes?: string;
    exercises?: CompletedExerciseDetail[];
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
