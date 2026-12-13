import { describe, expect, it } from 'vitest';
import { EXERCISE_MAP } from '../../data/exercises';
import { PT_DAY_KEY } from '../../data/splits';
import type { PtCompletedSessionSummary } from '../../types/ptWorkspace';
import type { PlannedWorkout } from '../../types/running';
import {
  buildPrintableLmnTemplateText,
  buildPtScheduleFromPrescription,
  computePtPatientAdherence,
  prescriptionToPhysicalTherapyConfig,
} from '../ptPrescription';

describe('ptPrescription engine', () => {
  const samplePrescription = {
    clinicianId: 'pt-doc-1',
    programName: 'Patellar Tendon Rehab',
    focusRegion: 'knee' as const,
    sessionsPerWeek: 3,
    durationWeeks: 2,
    weekdays: [1, 3, 5],
    startDate: '2026-12-07', // Monday
    clinicianNotes: 'Avoid knee valgus on step-downs.',
    precautions: 'Stop immediately if sharp anterior knee pain exceeds 4/10.',
    exercises: [
      { exerciseId: 'pt_terminal_knee_extension', sets: 3, reps: 15, restSec: 30 },
      { exerciseId: 'pt_wall_sit_iso', sets: 3, reps: 30, restSec: 40, note: '45° knee flexion' },
    ],
  };

  it('converts a claimed PT prescription into PhysicalTherapyConfig with clinician notes', () => {
    const cfg = prescriptionToPhysicalTherapyConfig(samplePrescription, {
      displayName: 'Alex Rivera',
      credentials: 'PT, DPT',
      clinicName: 'Midwest Rehab',
    });

    expect(cfg.enabled).toBe(true);
    expect(cfg.programName).toBe('Patellar Tendon Rehab');
    expect(cfg.focusRegion).toBe('knee');
    expect(cfg.sessionsPerWeek).toBe(3);
    expect(cfg.durationWeeks).toBe(2);
    expect(cfg.preferredDaysOfWeek).toEqual([1, 3, 5]);
    expect(cfg.exercises).toHaveLength(2);
    expect(cfg.notes).toContain('Alex Rivera, PT, DPT (Midwest Rehab)');
    expect(cfg.notes).toContain('Precautions: Stop immediately');
  });

  it('generates recurring PlannedWorkouts with embedded PT exercise snapshots across duration', () => {
    const schedule = buildPtScheduleFromPrescription({
      prescription: samplePrescription,
      exerciseMap: EXERCISE_MAP,
    });

    expect(schedule).toHaveLength(6); // 2 weeks * 3x/week
    expect(schedule[0].scheduledDate).toBe('2026-12-07');
    expect(schedule[1].scheduledDate).toBe('2026-12-09');
    expect(schedule[2].scheduledDate).toBe('2026-12-11');
    expect(schedule[0].sport).toBe('physical_therapy');
    expect(schedule[0].strengthDayKey).toBe(PT_DAY_KEY);
    expect(schedule[0].strengthSnapshot?.exercises).toHaveLength(2);
    expect(schedule[0].strengthSnapshot?.exercises[1].progressionNote).toContain('45° knee flexion');
  });

  it('computes adherence metrics and flags check-in when pain >= 6 or 2+ sessions missed', () => {
    const planned: PlannedWorkout[] = [
      {
        id: 'p1',
        scheduledDate: '2026-12-07',
        sport: 'physical_therapy',
        title: 'PT',
        notes: '',
        status: 'planned',
        updatedAt: '2026-12-07T08:00:00Z',
      },
      {
        id: 'p2',
        scheduledDate: '2026-12-09',
        sport: 'physical_therapy',
        title: 'PT',
        notes: '',
        status: 'planned',
        updatedAt: '2026-12-09T08:00:00Z',
      },
    ];
    const nowMs = new Date('2026-12-11T12:00:00').getTime();

    const missedStats = computePtPatientAdherence(samplePrescription, [], planned, nowMs);
    expect(missedStats.needsCheckIn).toBe(true);
    expect(missedStats.missedConsecutiveScheduled).toBe(2);
    expect(missedStats.alertReason).toContain('missed');

    const highPainSessions: PtCompletedSessionSummary[] = [
      {
        id: 's1',
        title: 'PT',
        completedAt: '2026-12-09T18:00:00Z',
        durationSec: 900,
        sessionRpe: 6,
        painScore: 7,
        notes: 'Patellar tendon flared up',
        exercises: [],
      },
    ];
    const painStats = computePtPatientAdherence(
      samplePrescription,
      highPainSessions,
      planned,
      nowMs
    );
    expect(painStats.needsCheckIn).toBe(true);
    expect(painStats.latestPainScore).toBe(7);
    expect(painStats.alertReason).toContain('High pain');
  });

  it('generates a printable HSA/FSA Letter of Medical Necessity template without sensitive PHI', () => {
    const text = buildPrintableLmnTemplateText({
      clinicianName: 'Alex Rivera',
      credentials: 'DPT',
      clinicName: 'Midwest Rehab',
      patientName: 'Jordan Smith',
      programName: 'Patellar Tendon Rehab',
      focusRegion: 'knee',
      sessionsPerWeek: 3,
      durationWeeks: 6,
      exercises: samplePrescription.exercises,
      exerciseMap: EXERCISE_MAP,
      dateIso: '2026-12-13T12:00:00Z',
    });

    expect(text).toContain('LETTER OF MEDICAL NECESSITY');
    expect(text).toContain('Alex Rivera, DPT');
    expect(text).toContain('Midwest Rehab');
    expect(text).toContain('Jordan Smith');
    expect(text).toContain('Diagnosis / ICD-10 Code');
    expect(text).toContain('Terminal Knee Extension (TKE)');
    expect(text).toContain('Isometric Wall Sit Hold');
  });
});
