import { generateInviteCode } from '../engine/coachPlan';
import type {
  AthleteRosterSummary,
  CoachAthleteLink,
  CoachAthleteLinkStatus,
  CoachProfile,
  PlanTemplate,
  PlanTemplateItem,
  TrainingGroup,
} from '../types/coach';
import type {
  PlannedWorkout,
  PlannedWorkoutSport,
  PlannedWorkoutStatus,
  RunCategory,
  RunPriority,
  RunWorkoutNode,
} from '../types/running';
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
    runCategory: (row.run_category as RunCategory | null) ?? undefined,
    priority: (row.priority as RunPriority | null) ?? undefined,
    estimatedDistanceMeters:
      row.estimated_distance_meters != null ? Number(row.estimated_distance_meters) : null,
    estimatedDurationSec:
      row.estimated_duration_sec != null ? Number(row.estimated_duration_sec) : null,
    steps: Array.isArray(row.steps) ? (row.steps as RunWorkoutNode[]) : [],
    strengthDayKey: (row.strength_day_key as string | null) ?? undefined,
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
    updatedAt: data.updated_at,
  };
}

export async function upsertCoachProfile(
  profile: Omit<CoachProfile, 'updatedAt'>
): Promise<CoachProfile> {
  const sb = requireClient();
  const now = new Date().toISOString();
  const { data, error } = await sb
    .from('coach_profiles')
    .upsert({
      user_id: profile.userId,
      display_name: profile.displayName.trim() || 'Coach',
      organization: profile.organization.trim(),
      bio: profile.bio.trim(),
      updated_at: now,
    })
    .select()
    .single();
  if (error) throw error;
  return {
    userId: data.user_id,
    displayName: data.display_name,
    organization: data.organization ?? '',
    bio: data.bio ?? '',
    updatedAt: data.updated_at,
  };
}

export async function fetchCoachLinks(userId: string): Promise<{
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

  const rows = data ?? [];
  const athleteSideCoachIds = Array.from(
    new Set(rows.filter((r) => r.athlete_id === userId).map((r) => r.coach_id as string))
  );

  const coachProfileMap = new Map<
    string,
    Pick<CoachProfile, 'displayName' | 'organization'>
  >();
  if (athleteSideCoachIds.length > 0) {
    const { data: profiles } = await sb
      .from('coach_profiles')
      .select('user_id, display_name, organization')
      .in('user_id', athleteSideCoachIds);
    for (const p of profiles ?? []) {
      coachProfileMap.set(p.user_id, {
        displayName: p.display_name,
        organization: p.organization ?? '',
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
  const [plannedRes, workoutsRes, settingsRes] = await Promise.all([
    sb
      .from('planned_workouts')
      .select('*')
      .in('user_id', athleteIds)
      .gte('scheduled_date', fromDate)
      .lte('scheduled_date', toDate)
      .order('scheduled_date', { ascending: true }),
    sb
      .from('workouts')
      .select('id, user_id, title, day_key, split_id, completed_at, duration_sec, total_volume')
      .in('user_id', athleteIds)
      .not('completed_at', 'is', null)
      .gte('completed_at', `${fromDate}T00:00:00Z`)
      .order('completed_at', { ascending: false }),
    sb
      .from('user_settings')
      .select('user_id, active_split, active_gym_profile, units')
      .in('user_id', athleteIds),
  ]);

  if (plannedRes.error) throw plannedRes.error;
  if (workoutsRes.error) throw workoutsRes.error;
  if (settingsRes.error) throw settingsRes.error;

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

  for (const w of workoutsRes.data ?? []) {
    const uid = w.user_id as string;
    if (!result[uid] || !w.completed_at) continue;
    result[uid].completedLifts.push({
      id: w.id,
      title: w.title,
      dayKey: w.day_key,
      splitId: w.split_id,
      completedAt: w.completed_at,
      durationSec: Number(w.duration_sec ?? 0),
      totalVolume: Number(w.total_volume ?? 0),
    });
  }

  return result;
}

export async function prescribeWorkoutsToAthletes(
  rows: Array<PlannedWorkout & { userId: string }>
): Promise<void> {
  if (rows.length === 0) return;
  const sb = requireClient();
  const payload = rows.map((pw) => ({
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

  const { error } = await sb.from('planned_workouts').upsert(payload);
  if (error) throw error;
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
