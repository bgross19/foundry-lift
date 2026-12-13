import { sanitizePainScore, sanitizeSessionRpe } from './effortRating';
import { getSupabaseClient } from './supabase';
import type { CompletedExerciseDetail, CompletedSetDetail } from '../types/coach';
import type {
  PtCompletedSessionSummary,
  PtPatientRosterSummary,
  PtPrescription,
  PtPrescriptionDraft,
  PtPrescriptionExercise,
  PtPrescriptionPreview,
  PtPrescriptionStatus,
} from '../types/ptWorkspace';
import type { PlannedWorkout, PlannedWorkoutSport, PlannedWorkoutStatus } from '../types/running';
import type { EffortRating, PtBodyRegion } from '../types/workout';

function requireClient() {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');
  return sb;
}

export function generatePtShareToken(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function mapPtPrescriptionRow(row: Record<string, unknown>): PtPrescription {
  return {
    id: String(row.id),
    clinicianId: String(row.clinician_id),
    patientUserId: (row.patient_user_id as string | null) ?? null,
    linkId: (row.link_id as string | null) ?? null,
    shareToken: String(row.share_token),
    patientName: String(row.patient_name ?? ''),
    patientEmail: String(row.patient_email ?? ''),
    programName: String(row.program_name ?? ''),
    focusRegion: (row.focus_region as PtBodyRegion) ?? 'custom',
    sessionsPerWeek: Number(row.sessions_per_week ?? 3),
    durationWeeks: Number(row.duration_weeks ?? 6),
    weekdays: Array.isArray(row.weekdays) ? row.weekdays.map(Number) : [1, 3, 5],
    startDate: String(row.start_date).slice(0, 10),
    clinicianNotes: String(row.clinician_notes ?? ''),
    precautions: String(row.precautions ?? ''),
    trackPainScore: row.track_pain_score !== false,
    exercises: Array.isArray(row.exercises) ? (row.exercises as PtPrescriptionExercise[]) : [],
    status: (row.status as PtPrescriptionStatus) ?? 'draft',
    emailedAt: (row.emailed_at as string | null) ?? null,
    emailSendCount: Number(row.email_send_count ?? 0),
    claimedAt: (row.claimed_at as string | null) ?? null,
    expiresAt: String(row.expires_at ?? new Date().toISOString()),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export async function fetchClinicianPrescriptions(
  clinicianId: string
): Promise<PtPrescription[]> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('pt_prescriptions')
    .select('*')
    .eq('clinician_id', clinicianId)
    .neq('status', 'revoked')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => mapPtPrescriptionRow(r as Record<string, unknown>));
}

export async function upsertPtPrescription(
  clinicianId: string,
  draft: PtPrescriptionDraft
): Promise<PtPrescription> {
  const sb = requireClient();
  const nowIso = new Date().toISOString();
  const shareToken = draft.shareToken || generatePtShareToken();

  const payload = {
    ...(draft.id ? { id: draft.id } : {}),
    clinician_id: clinicianId,
    share_token: shareToken,
    patient_name: draft.patientName.trim(),
    patient_email: draft.patientEmail.trim(),
    program_name: draft.programName.trim() || 'Physical Therapy Plan',
    focus_region: draft.focusRegion,
    sessions_per_week: Math.max(1, Math.min(7, Math.round(draft.sessionsPerWeek || 3))),
    duration_weeks: Math.max(1, Math.min(24, Math.round(draft.durationWeeks || 6))),
    weekdays: draft.weekdays.length > 0 ? draft.weekdays : [1, 3, 5],
    start_date: draft.startDate,
    clinician_notes: draft.clinicianNotes.trim(),
    precautions: draft.precautions.trim(),
    track_pain_score: Boolean(draft.trackPainScore),
    exercises: draft.exercises,
    updated_at: nowIso,
  };

  const { data, error } = await sb
    .from('pt_prescriptions')
    .upsert(payload)
    .select('*')
    .single();
  if (error) throw error;
  return mapPtPrescriptionRow(data as Record<string, unknown>);
}

export async function revokePtPrescription(prescriptionId: string): Promise<void> {
  const sb = requireClient();
  const { error } = await sb
    .from('pt_prescriptions')
    .update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('id', prescriptionId);
  if (error) throw error;
}

export async function deletePtPrescription(prescriptionId: string): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('pt_prescriptions').delete().eq('id', prescriptionId);
  if (error) throw error;
}

export async function sendPtPrescriptionEmail(prescriptionId: string): Promise<{
  ok: boolean;
  emailedAt: string;
  emailSendCount: number;
  status: PtPrescriptionStatus;
  shareUrl: string;
}> {
  const sb = requireClient();
  const { data, error } = await sb.functions.invoke('pt-plan-delivery', {
    body: { action: 'send_pt_plan', prescriptionId },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return data;
}

export async function fetchPublicPtPlanPreview(
  token: string
): Promise<PtPrescriptionPreview> {
  const sb = requireClient();
  const { data, error } = await sb.functions.invoke('pt-plan-delivery', {
    body: { action: 'preview_pt_plan', token },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return data.prescription as PtPrescriptionPreview;
}

export async function claimPtPlanByToken(
  token: string,
  patientName?: string
): Promise<{
  ok: boolean;
  linkId: string;
  prescription: {
    id: string;
    clinicianId: string;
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
  };
  clinician: {
    displayName: string;
    credentials: string;
    clinicName: string;
  };
}> {
  const sb = requireClient();
  const { data, error } = await sb.functions.invoke('pt-plan-delivery', {
    body: { action: 'claim_pt_plan', token, patientName: patientName ?? '' },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return data;
}

export async function sendCoachInviteEmail(
  linkId: string,
  athleteEmail: string,
  athleteName = ''
): Promise<{ ok: boolean; inviteUrl: string }> {
  const sb = requireClient();
  const { data, error } = await sb.functions.invoke('pt-plan-delivery', {
    body: { action: 'send_coach_invite', linkId, athleteEmail, athleteName },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return data;
}

export async function fetchPtPatientTrackingData(
  patientUserIds: string[],
  fromDate: string,
  toDate: string
): Promise<Record<string, PtPatientRosterSummary>> {
  const result: Record<string, PtPatientRosterSummary> = {};
  if (patientUserIds.length === 0) return result;

  for (const uid of patientUserIds) {
    result[uid] = {
      patientUserId: uid,
      plannedPtWorkouts: [],
      completedPtSessions: [],
    };
  }

  const sb = requireClient();
  const [plannedRes, workoutsRes] = await Promise.all([
    sb
      .from('planned_workouts')
      .select('*')
      .in('user_id', patientUserIds)
      .eq('sport', 'physical_therapy')
      .gte('scheduled_date', fromDate)
      .lte('scheduled_date', toDate)
      .order('scheduled_date', { ascending: true }),
    sb
      .from('workouts')
      .select('id, user_id, title, completed_at, duration_sec, notes, session_rpe, pain_score')
      .in('user_id', patientUserIds)
      .eq('day_key', 'physical_therapy')
      .not('completed_at', 'is', null)
      .gte('completed_at', `${fromDate}T00:00:00Z`)
      .order('completed_at', { ascending: false }),
  ]);

  if (plannedRes.error) throw plannedRes.error;
  if (workoutsRes.error) throw workoutsRes.error;

  const workoutIds = (workoutsRes.data ?? []).map((w) => w.id as string);
  const exercisesByWorkout = new Map<string, CompletedExerciseDetail[]>();

  if (workoutIds.length > 0) {
    const [exRes, setsRes] = await Promise.all([
      sb
        .from('workout_exercises')
        .select('id, workout_id, exercise_id, order_index, effort_rating')
        .in('workout_id', workoutIds)
        .order('order_index', { ascending: true }),
      sb
        .from('workout_sets')
        .select('workout_exercise_id, set_index, is_warmup, weight, reps, completed, is_pr')
        .in('workout_id', workoutIds)
        .order('set_index', { ascending: true }),
    ]);
    if (exRes.error) throw exRes.error;
    if (setsRes.error) throw setsRes.error;

    const setsByEx = new Map<string, CompletedSetDetail[]>();
    for (const s of setsRes.data ?? []) {
      const list = setsByEx.get(s.workout_exercise_id) ?? [];
      list.push({
        setIndex: Number(s.set_index),
        isWarmup: Boolean(s.is_warmup),
        weight: Number(s.weight ?? 0),
        reps: Number(s.reps ?? 0),
        completed: Boolean(s.completed),
        isPr: Boolean(s.is_pr),
      });
      setsByEx.set(s.workout_exercise_id, list);
    }

    for (const ex of exRes.data ?? []) {
      const list = exercisesByWorkout.get(ex.workout_id) ?? [];
      list.push({
        id: ex.id,
        exerciseId: ex.exercise_id,
        orderIndex: Number(ex.order_index),
        effortRating: (ex.effort_rating as EffortRating | null) ?? null,
        sets: setsByEx.get(ex.id) ?? [],
      });
      exercisesByWorkout.set(ex.workout_id, list);
    }
  }

  for (const row of plannedRes.data ?? []) {
    const uid = row.user_id as string;
    if (!result[uid]) continue;
    const pw: PlannedWorkout = {
      id: String(row.id),
      scheduledDate: String(row.scheduled_date).slice(0, 10),
      sport: row.sport as PlannedWorkoutSport,
      title: String(row.title ?? ''),
      notes: String(row.notes ?? ''),
      status: row.status as PlannedWorkoutStatus,
      coachId: (row.coach_id as string | null) ?? null,
      coachComment: String(row.coach_comment ?? ''),
      athleteComment: String(row.athlete_comment ?? ''),
      athleteRpe: row.athlete_rpe != null ? Number(row.athlete_rpe) : null,
      updatedAt: String(row.updated_at ?? new Date().toISOString()),
    };
    result[uid].plannedPtWorkouts.push(pw);
  }

  for (const w of workoutsRes.data ?? []) {
    const uid = w.user_id as string;
    if (!result[uid] || !w.completed_at) continue;
    const summary: PtCompletedSessionSummary = {
      id: w.id,
      title: w.title,
      completedAt: w.completed_at,
      durationSec: Number(w.duration_sec ?? 0),
      sessionRpe: sanitizeSessionRpe(w.session_rpe),
      painScore: sanitizePainScore(w.pain_score),
      notes: w.notes ?? '',
      exercises: exercisesByWorkout.get(w.id) ?? [],
    };
    result[uid].completedPtSessions.push(summary);
  }

  return result;
}
