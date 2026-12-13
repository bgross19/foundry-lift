import { generateInviteCode } from '../engine/coachPlan';
import type {
  AthleteRosterSummary,
  CoachAthleteLink,
  CoachAthleteLinkStatus,
  CoachProfile,
  CompletedExerciseDetail,
  CompletedSetDetail,
  LinkAccessScope,
  PlanTemplate,
  PlanTemplateItem,
  PractitionerLinkType,
  PractitionerRole,
  TrainingGroup,
} from '../types/coach';
import type {
  PlannedWorkout,
  PlannedWorkoutSource,
  PlannedWorkoutSport,
  PlannedWorkoutStatus,
  RunCategory,
  RunPriority,
  RunWorkoutNode,
} from '../types/running';
import type { EffortRating, Workout } from '../types/workout';
import { sanitizePainScore, sanitizeSessionRpe } from './effortRating';
import { getSupabaseClient } from './supabase';

function requireClient() {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');
  return sb;
}

function mapPlannedRow(row: Record<string, unknown>): PlannedWorkout {
  return {
    id: String(row.id),
    scheduledDate: String(row.scheduled_date).slice(0, 10),
    sport: row.sport as PlannedWorkoutSport,
    title: String(row.title ?? ''),
    notes: String(row.notes ?? ''),
    status: row.status as PlannedWorkoutStatus,
    source:
      row.source === 'tempohq' ||
      row.source === 'plan' ||
      row.source === 'coach' ||
      row.source === 'manual'
        ? (row.source as PlannedWorkoutSource)
        : undefined,
    runCategory: (row.run_category as RunCategory | null) ?? undefined,
    priority: (row.priority as RunPriority | null) ?? undefined,
    estimatedDistanceMeters:
      row.estimated_distance_meters != null ? Number(row.estimated_distance_meters) : null,
    estimatedDurationSec:
      row.estimated_duration_sec != null ? Number(row.estimated_duration_sec) : null,
    steps: Array.isArray(row.steps) ? (row.steps as RunWorkoutNode[]) : [],
    strengthDayKey: (row.strength_day_key as string | null) ?? undefined,
    strengthSnapshot:
      row.workout_snapshot && typeof row.workout_snapshot === 'object'
        ? (row.workout_snapshot as Workout)
        : null,
    completedWorkoutId: (row.completed_workout_id as string | null) ?? null,
    completedStravaActivityId:
      row.completed_strava_activity_id != null
        ? Number(row.completed_strava_activity_id)
        : null,
    coachId: (row.coach_id as string | null) ?? null,
    groupId: (row.group_id as string | null) ?? null,
    coachComment: String(row.coach_comment ?? ''),
    athleteComment: String(row.athlete_comment ?? ''),
    athleteRpe: row.athlete_rpe != null ? Number(row.athlete_rpe) : null,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export async function fetchCoachProfile(userId: string): Promise<CoachProfile | null> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('coach_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    userId: data.user_id,
    displayName: data.display_name,
    organization: data.organization ?? '',
    bio: data.bio ?? '',
    practitionerRole: (data.practitioner_role as PractitionerRole | undefined) ?? 'coach',
    credentials: data.credentials ?? '',
    clinicName: data.clinic_name ?? '',
    contactEmail: data.contact_email ?? '',
    updatedAt: data.updated_at,
  };
}

export async function upsertCoachProfile(
  profile: Omit<CoachProfile, 'updatedAt'>
): Promise<CoachProfile> {
  const sb = requireClient();
  const now = new Date().toISOString();
  const baseRow = {
    user_id: profile.userId,
    display_name: profile.displayName.trim() || 'Coach',
    organization: profile.organization.trim(),
    bio: profile.bio.trim(),
    updated_at: now,
  };
  const extendedRow = {
    ...baseRow,
    ...(profile.practitionerRole ? { practitioner_role: profile.practitionerRole } : {}),
    ...(profile.credentials !== undefined ? { credentials: profile.credentials.trim() } : {}),
    ...(profile.clinicName !== undefined ? { clinic_name: profile.clinicName.trim() } : {}),
    ...(profile.contactEmail !== undefined ? { contact_email: profile.contactEmail.trim() } : {}),
  };

  let res = await sb.from('coach_profiles').upsert(extendedRow).select().single();
  if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
    res = await sb.from('coach_profiles').upsert(baseRow).select().single();
  }
  if (res.error) throw res.error;
  const data = res.data;
  return {
    userId: data.user_id,
    displayName: data.display_name,
    organization: data.organization ?? '',
    bio: data.bio ?? '',
    practitionerRole: (data.practitioner_role as PractitionerRole | undefined) ?? 'coach',
    credentials: data.credentials ?? '',
    clinicName: data.clinic_name ?? '',
    contactEmail: data.contact_email ?? '',
    updatedAt: data.updated_at,
  };
}

export async function fetchCoachLinks(
  userId: string,
  linkTypeFilter?: PractitionerLinkType
): Promise<{
  asCoach: CoachAthleteLink[];
  asAthlete: CoachAthleteLink[];
}> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('coach_athlete_links')
    .select('*')
    .or(`coach_id.eq.${userId},athlete_id.eq.${userId}`)
    .neq('status', 'revoked')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const rows = (data ?? []).filter((r) => {
    if (!linkTypeFilter) return true;
    const rowType: PractitionerLinkType = r.link_type === 'pt' ? 'pt' : 'coach';
    return rowType === linkTypeFilter;
  });
  const athleteSideCoachIds = Array.from(
    new Set(rows.filter((r) => r.athlete_id === userId).map((r) => r.coach_id as string))
  );

  const coachProfileMap = new Map<
    string,
    Pick<CoachProfile, 'displayName' | 'organization' | 'credentials' | 'clinicName'>
  >();
  if (athleteSideCoachIds.length > 0) {
    let profilesRes = await sb
      .from('coach_profiles')
      .select('user_id, display_name, organization, credentials, clinic_name')
      .in('user_id', athleteSideCoachIds);
    if (profilesRes.error && (profilesRes.error.code === '42703' || profilesRes.error.code === 'PGRST204')) {
      profilesRes = (await sb
        .from('coach_profiles')
        .select('user_id, display_name, organization')
        .in('user_id', athleteSideCoachIds)) as typeof profilesRes;
    }
    for (const p of profilesRes.data ?? []) {
      coachProfileMap.set(p.user_id, {
        displayName: p.display_name,
        organization: p.organization ?? '',
        credentials: (p as { credentials?: string }).credentials ?? '',
        clinicName: (p as { clinic_name?: string }).clinic_name ?? '',
      });
    }
  }

  const mapped: CoachAthleteLink[] = rows.map((r) => ({
    id: r.id,
    coachId: r.coach_id,
    athleteId: r.athlete_id ?? null,
    inviteCode: r.invite_code,
    inviteLabel: r.invite_label ?? '',
    athleteName: r.athlete_name ?? '',
    athleteEmail: r.athlete_email ?? '',
    status: r.status as CoachAthleteLinkStatus,
    linkType: (r.link_type === 'pt' ? 'pt' : 'coach') as PractitionerLinkType,
    accessScope: (r.access_scope === 'pt_patient_free'
      ? 'pt_patient_free'
      : 'standard') as LinkAccessScope,
    createdAt: r.created_at,
    acceptedAt: r.accepted_at ?? null,
    updatedAt: r.updated_at,
    coachProfile: coachProfileMap.get(r.coach_id) ?? null,
  }));

  return {
    asCoach: mapped.filter((l) => l.coachId === userId),
    asAthlete: mapped.filter((l) => l.athleteId === userId && l.status === 'active'),
  };
}

export async function createAthleteInvite(
  coachId: string,
  inviteLabel: string
): Promise<CoachAthleteLink> {
  const sb = requireClient();
  for (let attempt = 0; attempt < 2; attempt++) {
    const code = generateInviteCode();
    const { data, error } = await sb
      .from('coach_athlete_links')
      .insert({
        coach_id: coachId,
        invite_code: code,
        invite_label: inviteLabel.trim(),
        status: 'pending',
        link_type: 'coach',
        access_scope: 'standard',
      })
      .select()
      .single();

    if (!error && data) {
      return {
        id: data.id,
        coachId: data.coach_id,
        athleteId: null,
        inviteCode: data.invite_code,
        inviteLabel: data.invite_label ?? '',
        athleteName: '',
        athleteEmail: '',
        status: data.status as CoachAthleteLinkStatus,
        linkType: (data.link_type === 'pt' ? 'pt' : 'coach') as PractitionerLinkType,
        accessScope: 'standard',
        createdAt: data.created_at,
        acceptedAt: null,
        updatedAt: data.updated_at,
      };
    }
    if (error && !error.message.toLowerCase().includes('unique')) {
      throw error;
    }
  }
  throw new Error('Could not generate unique invite code — try again.');
}

export async function acceptCoachInvite(
  inviteCode: string,
  athleteName: string
): Promise<{ id: string; coach_id: string; status: string }> {
  const sb = requireClient();
  const { data, error } = await sb.rpc('accept_coach_invite', {
    p_invite_code: inviteCode.trim(),
    p_athlete_name: athleteName.trim(),
  });
  if (error) throw error;
  return data as { id: string; coach_id: string; status: string };
}

export async function revokeCoachLink(linkId: string): Promise<void> {
  const sb = requireClient();
  const { error } = await sb
    .from('coach_athlete_links')
    .update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('id', linkId);
  if (error) throw error;
}

export async function deletePendingInvite(linkId: string): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('coach_athlete_links').delete().eq('id', linkId);
  if (error) throw error;
}

export async function fetchTrainingGroups(coachId: string): Promise<TrainingGroup[]> {
  const sb = requireClient();
  const [groupsRes, membersRes] = await Promise.all([
    sb
      .from('training_groups')
      .select('*')
      .eq('coach_id', coachId)
      .order('created_at', { ascending: true }),
    sb.from('training_group_members').select('*').eq('coach_id', coachId),
  ]);
  if (groupsRes.error) throw groupsRes.error;
  if (membersRes.error) throw membersRes.error;

  const membersByGroup = new Map<string, string[]>();
  for (const m of membersRes.data ?? []) {
    const list = membersByGroup.get(m.group_id) ?? [];
    list.push(m.athlete_id);
    membersByGroup.set(m.group_id, list);
  }

  return (groupsRes.data ?? []).map((g) => ({
    id: g.id,
    coachId: g.coach_id,
    name: g.name,
    description: g.description ?? '',
    color: g.color ?? '#EA580C',
    memberAthleteIds: membersByGroup.get(g.id) ?? [],
    createdAt: g.created_at,
    updatedAt: g.updated_at,
  }));
}

export async function createTrainingGroup(
  coachId: string,
  name: string,
  description = '',
  color = '#EA580C'
): Promise<TrainingGroup> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('training_groups')
    .insert({
      coach_id: coachId,
      name: name.trim(),
      description: description.trim(),
      color,
    })
    .select()
    .single();
  if (error) throw error;
  return {
    id: data.id,
    coachId: data.coach_id,
    name: data.name,
    description: data.description ?? '',
    color: data.color ?? '#EA580C',
    memberAthleteIds: [],
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function deleteTrainingGroup(groupId: string): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('training_groups').delete().eq('id', groupId);
  if (error) throw error;
}

export async function setGroupMembership(
  groupId: string,
  athleteId: string,
  coachId: string,
  isMember: boolean
): Promise<void> {
  const sb = requireClient();
  if (isMember) {
    const { error } = await sb.from('training_group_members').upsert({
      group_id: groupId,
      athlete_id: athleteId,
      coach_id: coachId,
    });
    if (error) throw error;
  } else {
    const { error } = await sb
      .from('training_group_members')
      .delete()
      .eq('group_id', groupId)
      .eq('athlete_id', athleteId);
    if (error) throw error;
  }
}

export async function fetchPlanTemplates(coachId: string): Promise<PlanTemplate[]> {
  const sb = requireClient();
  const { data, error } = await sb
    .from('plan_templates')
    .select('*')
    .eq('coach_id', coachId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    coachId: row.coach_id,
    name: row.name,
    description: row.description ?? '',
    weeks: Number(row.weeks ?? 1),
    items: Array.isArray(row.items) ? (row.items as PlanTemplateItem[]) : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function upsertPlanTemplate(
  template: Omit<PlanTemplate, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<PlanTemplate> {
  const sb = requireClient();
  const now = new Date().toISOString();
  const payload = {
    ...(template.id ? { id: template.id } : {}),
    coach_id: template.coachId,
    name: template.name.trim(),
    description: template.description.trim(),
    weeks: Math.max(1, Math.min(24, Math.round(template.weeks || 1))),
    items: template.items,
    updated_at: now,
  };
  const { data, error } = await sb
    .from('plan_templates')
    .upsert(payload)
    .select()
    .single();
  if (error) throw error;
  return {
    id: data.id,
    coachId: data.coach_id,
    name: data.name,
    description: data.description ?? '',
    weeks: Number(data.weeks ?? 1),
    items: Array.isArray(data.items) ? (data.items as PlanTemplateItem[]) : [],
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function deletePlanTemplate(templateId: string): Promise<void> {
  const sb = requireClient();
  const { error } = await sb.from('plan_templates').delete().eq('id', templateId);
  if (error) throw error;
}

export async function fetchRosterAthleteData(
  athleteIds: string[],
  fromDate: string,
  toDate: string
): Promise<Record<string, AthleteRosterSummary>> {
  const result: Record<string, AthleteRosterSummary> = {};
  if (athleteIds.length === 0) return result;

  for (const id of athleteIds) {
    result[id] = {
      athleteId: id,
      activeSplit: 'ppl',
      activeGymProfile: 'school',
      units: 'lbs',
      plannedWorkouts: [],
      completedLifts: [],
    };
  }

  const sb = requireClient();
  const [plannedRes, workoutsPrimaryRes, settingsRes] = await Promise.all([
    sb
      .from('planned_workouts')
      .select('*')
      .in('user_id', athleteIds)
      .gte('scheduled_date', fromDate)
      .lte('scheduled_date', toDate)
      .order('scheduled_date', { ascending: true }),
    sb
      .from('workouts')
      .select(
        'id, user_id, title, day_key, split_id, completed_at, duration_sec, total_volume, notes, session_rpe, pain_score'
      )
      .in('user_id', athleteIds)
      .not('completed_at', 'is', null)
      .gte('completed_at', `${fromDate}T00:00:00Z`)
      .order('completed_at', { ascending: false }),
    sb
      .from('user_settings')
      .select('user_id, active_split, active_gym_profile, units')
      .in('user_id', athleteIds),
  ]);

  let workoutsData = workoutsPrimaryRes.data as Array<Record<string, unknown>> | null;
  let workoutsError = workoutsPrimaryRes.error;
  if (workoutsError && (workoutsError.code === '42703' || workoutsError.code === 'PGRST204')) {
    const fallbackRes = await sb
      .from('workouts')
      .select('id, user_id, title, day_key, split_id, completed_at, duration_sec, total_volume, notes')
      .in('user_id', athleteIds)
      .not('completed_at', 'is', null)
      .gte('completed_at', `${fromDate}T00:00:00Z`)
      .order('completed_at', { ascending: false });
    workoutsData = fallbackRes.data as Array<Record<string, unknown>> | null;
    workoutsError = fallbackRes.error;
  }

  if (plannedRes.error) throw plannedRes.error;
  if (workoutsError) throw workoutsError;
  if (settingsRes.error) throw settingsRes.error;

  const workoutIds = (workoutsData ?? []).map((w) => String(w.id));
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

    if (!exRes.error && !setsRes.error) {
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
  }

  for (const s of settingsRes.data ?? []) {
    const entry = result[s.user_id];
    if (!entry) continue;
    entry.activeSplit = s.active_split ?? 'ppl';
    entry.activeGymProfile = s.active_gym_profile ?? 'school';
    entry.units = (s.units === 'kg' ? 'kg' : 'lbs');
  }

  for (const pw of plannedRes.data ?? []) {
    const uid = pw.user_id as string;
    if (!result[uid]) continue;
    result[uid].plannedWorkouts.push(mapPlannedRow(pw as Record<string, unknown>));
  }

  for (const w of workoutsData ?? []) {
    const uid = String(w.user_id);
    const completedAt = w.completed_at ? String(w.completed_at) : null;
    if (!result[uid] || !completedAt) continue;
    const wId = String(w.id);
    result[uid].completedLifts.push({
      id: wId,
      title: String(w.title ?? ''),
      dayKey: String(w.day_key ?? ''),
      splitId: String(w.split_id ?? ''),
      completedAt,
      durationSec: Number(w.duration_sec ?? 0),
      totalVolume: Number(w.total_volume ?? 0),
      sessionRpe: sanitizeSessionRpe(w.session_rpe),
      painScore: sanitizePainScore(w.pain_score),
      notes: String(w.notes ?? ''),
      exercises: exercisesByWorkout.get(wId) ?? [],
    });
  }

  return result;
}

export async function prescribeWorkoutsToAthletes(
  rows: Array<PlannedWorkout & { userId: string }>
): Promise<void> {
  if (rows.length === 0) return;
  const sb = requireClient();
  const basePayload = rows.map((pw) => ({
    id: pw.id,
    user_id: pw.userId,
    scheduled_date: pw.scheduledDate,
    sport: pw.sport,
    title: pw.title,
    notes: pw.notes ?? '',
    status: pw.status,
    run_category: pw.runCategory ?? null,
    priority: pw.priority ?? null,
    estimated_distance_meters: pw.estimatedDistanceMeters ?? null,
    estimated_duration_sec: pw.estimatedDurationSec ?? null,
    steps: pw.steps ?? [],
    strength_day_key: pw.strengthDayKey ?? null,
    completed_workout_id: pw.completedWorkoutId ?? null,
    completed_strava_activity_id: pw.completedStravaActivityId ?? null,
    coach_id: pw.coachId ?? null,
    group_id: pw.groupId ?? null,
    coach_comment: pw.coachComment ?? '',
    athlete_comment: pw.athleteComment ?? '',
    athlete_rpe: pw.athleteRpe ?? null,
    updated_at: pw.updatedAt,
  }));

  const fullPayload = rows.map((pw, idx) => ({
    ...basePayload[idx],
    source: pw.source ?? 'coach',
    workout_snapshot: pw.strengthSnapshot ?? null,
  }));

  const { error } = await sb.from('planned_workouts').upsert(fullPayload);
  if (error) {
    if (error.code === '42703' || error.code === 'PGRST204') {
      const { error: fallbackErr } = await sb.from('planned_workouts').upsert(basePayload);
      if (fallbackErr) throw fallbackErr;
      return;
    }
    throw error;
  }
}

export async function deletePrescribedWorkout(
  plannedId: string,
  athleteId: string
): Promise<void> {
  const sb = requireClient();
  const { error } = await sb
    .from('planned_workouts')
    .delete()
    .eq('id', plannedId)
    .eq('user_id', athleteId);
  if (error) throw error;
}
