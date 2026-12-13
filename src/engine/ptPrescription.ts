import { PT_DAY_KEY } from '../data/splits';
import { addDaysToDateString, toLocalDateString } from './hybridPlan';
import {
  clampPtDurationWeeks,
  clampPtFrequency,
  PT_REGION_PRESETS,
  suggestWeekdaysForFrequency,
} from './physicalTherapy';
import { buildWorkoutSnapshotFromPrescription } from './coachPrescription';
import type {
  PtClinicianPublicInfo,
  PtCompletedSessionSummary,
  PtPatientAdherenceStats,
  PtPrescription,
} from '../types/ptWorkspace';
import type { PlannedWorkout } from '../types/running';
import type {
  ExerciseDef,
  PhysicalTherapyConfig,
  PtBodyRegion,
  PtExercisePrescription,
} from '../types/workout';

function makeScheduleId(prefix: string, idx: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}-${idx}`;
  }
  return `${prefix}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Converts a PT prescription (from claim_pt_plan or preview) into Foundry's
 * active PhysicalTherapyConfig for the patient.
 */
export function prescriptionToPhysicalTherapyConfig(
  prescription: Pick<
    PtPrescription,
    | 'programName'
    | 'focusRegion'
    | 'sessionsPerWeek'
    | 'durationWeeks'
    | 'weekdays'
    | 'startDate'
    | 'clinicianNotes'
    | 'precautions'
    | 'exercises'
  >,
  clinician?: Partial<PtClinicianPublicInfo> | null
): PhysicalTherapyConfig {
  const sessionsPerWeek = clampPtFrequency(prescription.sessionsPerWeek);
  const durationWeeks = clampPtDurationWeeks(prescription.durationWeeks);
  const weekdays =
    prescription.weekdays.length > 0
      ? [...prescription.weekdays].sort((a, b) => a - b)
      : suggestWeekdaysForFrequency(sessionsPerWeek);

  const noteSections: string[] = [];
  if (clinician?.displayName?.trim()) {
    const creds = clinician.credentials?.trim() ? `, ${clinician.credentials.trim()}` : '';
    const clinic = clinician.clinicName?.trim() ? ` (${clinician.clinicName.trim()})` : '';
    noteSections.push(`Prescribed by ${clinician.displayName.trim()}${creds}${clinic}`);
  }
  if (prescription.clinicianNotes?.trim()) {
    noteSections.push(prescription.clinicianNotes.trim());
  }
  if (prescription.precautions?.trim()) {
    noteSections.push(`Precautions: ${prescription.precautions.trim()}`);
  }

  return {
    enabled: true,
    programName: prescription.programName.trim() || 'Physical Therapy',
    focusRegion: prescription.focusRegion,
    sessionsPerWeek,
    durationWeeks,
    startDate: prescription.startDate || toLocalDateString(new Date()),
    preferredDaysOfWeek: weekdays,
    exercises: prescription.exercises.map((ex) => ({
      exerciseId: ex.exerciseId,
      sets: Math.max(1, Math.min(6, Math.round(Number(ex.sets) || 3))),
      reps: Math.max(1, Math.min(180, Math.round(Number(ex.reps) || 12))),
      restSec: ex.restSec ?? 30,
      ...(ex.note?.trim() ? { note: ex.note.trim() } : {}),
    })),
    notes: noteSections.join('\n'),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Generates recurring PlannedWorkout entries across the PT prescription's duration & weekdays,
 * embedding the exact exercise snapshot so the patient launches their PT program in 1 tap.
 */
export function buildPtScheduleFromPrescription(params: {
  prescription: Pick<
    PtPrescription,
    | 'clinicianId'
    | 'programName'
    | 'sessionsPerWeek'
    | 'durationWeeks'
    | 'weekdays'
    | 'startDate'
    | 'clinicianNotes'
    | 'exercises'
  >;
  exerciseMap: Record<string, ExerciseDef>;
}): PlannedWorkout[] {
  const { prescription, exerciseMap } = params;
  const durationWeeks = clampPtDurationWeeks(prescription.durationWeeks);
  const startYmd = prescription.startDate || toLocalDateString(new Date());
  const weekdaysSet = new Set(
    prescription.weekdays.length > 0
      ? prescription.weekdays
      : suggestWeekdaysForFrequency(prescription.sessionsPerWeek)
  );
  const totalDays = durationWeeks * 7;
  const nowIso = new Date().toISOString();
  const out: PlannedWorkout[] = [];

  for (let offset = 0; offset < totalDays; offset++) {
    const dateStr = addDaysToDateString(startYmd, offset);
    const localNoon = new Date(`${dateStr}T12:00:00`);
    const dow = localNoon.getDay();
    if (!weekdaysSet.has(dow)) continue;

    const snapshot = buildWorkoutSnapshotFromPrescription({
      title: prescription.programName,
      dayKey: PT_DAY_KEY,
      splitId: 'custom',
      gymProfile: 'bodyweight',
      notes: prescription.clinicianNotes,
      nowIso,
      exerciseMap,
      exercises: prescription.exercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        sets: ex.sets,
        targetRepMin: ex.reps,
        targetRepMax: ex.reps,
        restSec: ex.restSec ?? 30,
        coachCue: ex.note,
      })),
    });

    out.push({
      id: makeScheduleId('pt-rx', out.length),
      scheduledDate: dateStr,
      sport: 'physical_therapy',
      title: prescription.programName,
      notes: prescription.clinicianNotes ?? '',
      status: 'planned',
      source: 'coach',
      coachId: prescription.clinicianId,
      coachComment: prescription.clinicianNotes ?? '',
      athleteComment: '',
      athleteRpe: null,
      strengthDayKey: PT_DAY_KEY,
      strengthSnapshot: snapshot,
      updatedAt: nowIso,
    });
  }

  return out;
}

function getMondayYmd(nowDate: Date): string {
  const copy = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 12, 0, 0, 0);
  const dow = copy.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  copy.setDate(copy.getDate() + diff);
  return toLocalDateString(copy);
}

/**
 * Computes weekly adherence, missed scheduled sessions, latest pain/RPE,
 * and whether a clinician check-in is flagged.
 */
export function computePtPatientAdherence(
  prescription: Pick<
    PtPrescription,
    'sessionsPerWeek' | 'durationWeeks' | 'startDate' | 'weekdays'
  >,
  completedSessions: PtCompletedSessionSummary[],
  plannedPtWorkouts: PlannedWorkout[],
  nowMs: number = Date.now()
): PtPatientAdherenceStats {
  const nowDate = new Date(nowMs);
  const todayYmd = toLocalDateString(nowDate);
  const mondayYmd = getMondayYmd(nowDate);
  const targetPerWeek = clampPtFrequency(prescription.sessionsPerWeek);

  const sortedCompleted = [...completedSessions].sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );

  let completedTotal = 0;
  let completedThisWeek = 0;
  for (const s of sortedCompleted) {
    const ymd = toLocalDateString(new Date(s.completedAt));
    if (ymd < prescription.startDate) continue;
    completedTotal++;
    if (ymd >= mondayYmd && ymd <= todayYmd) {
      completedThisWeek++;
    }
  }

  // Count scheduled PT sessions up through yesterday (or missed status in window)
  const pastPlanned = plannedPtWorkouts
    .filter(
      (pw) =>
        pw.sport === 'physical_therapy' &&
        pw.scheduledDate >= prescription.startDate &&
        pw.scheduledDate < todayYmd
    )
    .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));

  let expectedTotalToDate = pastPlanned.length;
  if (expectedTotalToDate === 0 && prescription.startDate <= todayYmd) {
    const startNoon = new Date(`${prescription.startDate}T12:00:00`).getTime();
    const daysElapsed = Math.max(1, Math.floor((nowMs - startNoon) / (1000 * 60 * 60 * 24)) + 1);
    const weeksElapsed = Math.min(
      clampPtDurationWeeks(prescription.durationWeeks),
      daysElapsed / 7
    );
    expectedTotalToDate = Math.max(0, Math.round(weeksElapsed * targetPerWeek));
  }

  let missedConsecutiveScheduled = 0;
  for (const pw of pastPlanned) {
    if (pw.status === 'completed') break;
    missedConsecutiveScheduled++;
  }

  const adherencePct =
    expectedTotalToDate > 0
      ? Math.min(100, Math.round((completedTotal / expectedTotalToDate) * 100))
      : completedTotal > 0
      ? 100
      : null;

  const latest = sortedCompleted[0] ?? null;
  const latestPainScore = latest?.painScore ?? null;
  const latestSessionRpe = latest?.sessionRpe ?? null;

  let needsCheckIn = false;
  let alertReason: string | null = null;
  if (latestPainScore != null && latestPainScore >= 6) {
    needsCheckIn = true;
    alertReason = `High pain reported (${latestPainScore}/10)`;
  } else if (missedConsecutiveScheduled >= 2) {
    needsCheckIn = true;
    alertReason = `${missedConsecutiveScheduled} missed sessions`;
  }

  return {
    completedThisWeek,
    targetPerWeek,
    completedTotal,
    expectedTotalToDate,
    adherencePct,
    latestSessionAt: latest?.completedAt ?? null,
    latestPainScore,
    latestSessionRpe,
    missedConsecutiveScheduled,
    needsCheckIn,
    alertReason,
  };
}

/**
 * Generates a zero-PHI printable Letter of Medical Necessity (LMN) template
 * leaving diagnosis/ICD-10 & signature fields blank for clinician completion
 * to assist patients with HSA/FSA reimbursement.
 */
export function buildPrintableLmnTemplateText(params: {
  clinicianName: string;
  credentials?: string;
  clinicName?: string;
  patientName: string;
  programName: string;
  focusRegion: PtBodyRegion;
  sessionsPerWeek: number;
  durationWeeks: number;
  exercises: PtExercisePrescription[];
  exerciseMap: Record<string, ExerciseDef>;
  dateIso?: string;
}): string {
  const dateLabel = (params.dateIso ?? new Date().toISOString()).slice(0, 10);
  const regionLabel =
    PT_REGION_PRESETS[params.focusRegion]?.label ?? params.focusRegion;
  const clinicianHeader = [
    params.clinicianName.trim() || 'Licensed Physical Therapist',
    params.credentials?.trim() || '',
  ]
    .filter(Boolean)
    .join(', ');

  const lines: string[] = [
    'LETTER OF MEDICAL NECESSITY (TEMPLATE FOR HSA / FSA REIMBURSEMENT)',
    `Date: ${dateLabel}`,
    `Provider: ${clinicianHeader}`,
    ...(params.clinicName?.trim() ? [`Clinic / Practice: ${params.clinicName.trim()}`] : []),
    `Patient Name: ${params.patientName.trim() || '____________________________'}`,
    'Diagnosis / ICD-10 Code (Clinician to Complete): ____________________________',
    '',
    'MEDICAL NECESSITY & PRESCRIBED DIGITAL REHABILITATION PROGRAM',
    `Program: ${params.programName} (${regionLabel})`,
    `Prescribed Frequency & Duration: ${params.sessionsPerWeek}x/week for ${params.durationWeeks} weeks`,
    '',
    'Recommended Application: Foundry Physical Therapy & Rehab Program Tracker',
    'Purpose: Structured delivery, visual exercise demonstration, isometric/eccentric timing,',
    'and session-by-session adherence & symptom tracking for the diagnosed condition above.',
    '',
    'Prescribed Exercises:',
    ...params.exercises.map((ex, i) => {
      const name = params.exerciseMap[ex.exerciseId]?.name ?? ex.exerciseId;
      return `  ${i + 1}. ${name} — ${ex.sets} sets x ${ex.reps}${
        ex.note?.trim() ? ` (${ex.note.trim()})` : ''
      }`;
    }),
    '',
    'Clinician Signature: ____________________________   License #: ______________',
    '',
    'Note: Retain this signed letter alongside your itemized payment receipt dated on or',
    'after the date above. Individual HSA/FSA plan administrators determine final eligibility.',
  ];

  return lines.join('\n');
}
