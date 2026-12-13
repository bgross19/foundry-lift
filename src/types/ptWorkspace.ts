import type { PlannedWorkout } from './running';
import type { PtBodyRegion, PtExercisePrescription } from './workout';
import type { CompletedExerciseDetail } from './coach';

export type PtPrescriptionStatus = 'draft' | 'sent' | 'active' | 'completed' | 'revoked';

export interface PtClinicianPublicInfo {
  displayName: string;
  credentials: string;
  clinicName: string;
}

export interface PtPrescriptionExercise extends PtExercisePrescription {
  exerciseName?: string;
  isHold?: boolean;
}

export interface PtPrescription {
  id: string;
  clinicianId: string;
  patientUserId: string | null;
  linkId: string | null;
  shareToken: string;
  patientName: string;
  patientEmail: string;
  programName: string;
  focusRegion: PtBodyRegion;
  sessionsPerWeek: number;
  durationWeeks: number;
  weekdays: number[];
  startDate: string; // YYYY-MM-DD
  clinicianNotes: string;
  precautions: string;
  trackPainScore: boolean;
  exercises: PtPrescriptionExercise[];
  status: PtPrescriptionStatus;
  emailedAt: string | null;
  emailSendCount: number;
  claimedAt: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export type PtPrescriptionDraft = Omit<
  PtPrescription,
  | 'id'
  | 'clinicianId'
  | 'patientUserId'
  | 'linkId'
  | 'shareToken'
  | 'status'
  | 'emailedAt'
  | 'emailSendCount'
  | 'claimedAt'
  | 'expiresAt'
  | 'createdAt'
  | 'updatedAt'
> & {
  id?: string;
  shareToken?: string;
};

export interface PtPrescriptionPreview {
  id: string;
  programName: string;
  focusRegion: PtBodyRegion;
  sessionsPerWeek: number;
  durationWeeks: number;
  weekdays: number[];
  startDate: string;
  clinicianNotes: string;
  precautions: string;
  trackPainScore: boolean;
  exercises: PtPrescriptionExercise[];
  status: PtPrescriptionStatus;
  alreadyClaimed: boolean;
  expiresAt: string;
  clinician: PtClinicianPublicInfo;
}

export interface PtCompletedSessionSummary {
  id: string;
  title: string;
  completedAt: string;
  durationSec: number;
  sessionRpe: number | null;
  painScore: number | null;
  notes: string;
  exercises: CompletedExerciseDetail[];
}

export interface PtPatientRosterSummary {
  patientUserId: string;
  plannedPtWorkouts: PlannedWorkout[];
  completedPtSessions: PtCompletedSessionSummary[];
}

export interface PtPatientAdherenceStats {
  completedThisWeek: number;
  targetPerWeek: number;
  completedTotal: number;
  expectedTotalToDate: number;
  adherencePct: number | null;
  latestSessionAt: string | null;
  latestPainScore: number | null;
  latestSessionRpe: number | null;
  missedConsecutiveScheduled: number;
  needsCheckIn: boolean;
  alertReason: string | null;
}
