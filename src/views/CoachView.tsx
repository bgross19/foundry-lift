import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dumbbell,
  Footprints,
  Layers,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  computeAthleteCompliance,
  expandTemplateToPlannedWorkouts,
  STARTER_COACH_TEMPLATES,
} from '../engine/coachPlan';
import {
  addDaysToDateString,
  formatShortCalendarDate,
  getWeekStartDateString,
  parseLocalDateNoon,
  toLocalDateString,
} from '../engine/hybridPlan';
import {
  formatDistanceMeters,
  formatStepSummary,
  getEffectiveRunUnit,
} from '../engine/runningZones';
import {
  createAthleteInvite,
  createTrainingGroup,
  deletePendingInvite,
  deletePlanTemplate,
  deletePrescribedWorkout,
  deleteTrainingGroup,
  fetchCoachLinks,
  fetchCoachProfile,
  fetchPlanTemplates,
  fetchRosterAthleteData,
  fetchTrainingGroups,
  prescribeWorkoutsToAthletes,
  revokeCoachLink,
  setGroupMembership,
  upsertCoachProfile,
  upsertPlanTemplate,
} from '../lib/coachClient';
import { formatDuration } from '../lib/format';
import { sendCoachInviteEmail } from '../lib/ptWorkspaceClient';
import type { DemoCoachData } from '../lib/demoData';
import type {
  AthleteRosterSummary,
  CoachAthleteLink,
  CoachProfile,
  PlanTemplate,
  TrainingGroup,
} from '../types/coach';
import type { PlannedWorkout } from '../types/running';
import type { ExerciseDef, UserSettings } from '../types/workout';
import { CoachAthleteTrackerModal } from '../components/CoachAthleteTrackerModal';
import { PlanTemplateModal } from '../components/PlanTemplateModal';
import { PrescribeStrengthModal } from '../components/PrescribeStrengthModal';
import { RunWorkoutModal } from '../components/RunWorkoutModal';

interface Props {
  userId: string | null;
  userEmail: string | null;
  settings: UserSettings;
  customExercises?: ExerciseDef[];
  demoCoachData?: DemoCoachData | null;
  onGoToSettings: () => void;
  onLinksUpdated?: () => void;
}

type CoachSubTab = 'roster' | 'calendar' | 'templates' | 'compliance';
type AssignTarget = { kind: 'athlete'; id: string } | { kind: 'group'; id: string };

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const GROUP_COLORS = ['#EA580C', '#059669', '#2563EB', '#7C3AED', '#DB2777'];

function makeCoachWorkoutId(idx: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `coach-${crypto.randomUUID().slice(0, 8)}-${idx}`;
  }
  return `coach-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
}

export function CoachView({
  userId,
  userEmail,
  settings,
  customExercises = [],
  demoCoachData,
  onGoToSettings,
  onLinksUpdated,
}: Props) {
  const isDemo = Boolean(demoCoachData);
  const activeCoachUserId = userId ?? demoCoachData?.coachUserId ?? null;
  const unit = getEffectiveRunUnit(settings);
  const todayStr = toLocalDateString();

  const [subTab, setSubTab] = useState<CoachSubTab>('roster');
  const [loading, setLoading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [profile, setProfile] = useState<CoachProfile | null>(null);
  const [profileName, setProfileName] = useState('');
  const [profileOrg, setProfileOrg] = useState('');

  const [coachLinks, setCoachLinks] = useState<CoachAthleteLink[]>([]);
  const [groups, setGroups] = useState<TrainingGroup[]>([]);
  const [templates, setTemplates] = useState<PlanTemplate[]>([]);
  const [rosterData, setRosterData] = useState<Record<string, AthleteRosterSummary>>({});

  // Invite & group creation state
  const [inviteLabel, setInviteLabel] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const onLinksUpdatedRef = useRef(onLinksUpdated);
  onLinksUpdatedRef.current = onLinksUpdated;

  // Calendar & prescribing state
  const [target, setTarget] = useState<AssignTarget | null>(null);
  const [weekStart, setWeekStart] = useState<string>(() => getWeekStartDateString(todayStr));
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [showRunModal, setShowRunModal] = useState(false);
  const [editingCalendarRun, setEditingCalendarRun] = useState<{
    workout: PlannedWorkout;
    athleteId: string;
  } | null>(null);
  const [showStrengthModal, setShowStrengthModal] = useState(false);
  const [trackingAthleteId, setTrackingAthleteId] = useState<string | null>(null);
  const [inviteEmailDrafts, setInviteEmailDrafts] = useState<Record<string, string>>({});
  const [sendingInviteId, setSendingInviteId] = useState<string | null>(null);
  const [editingCommentKey, setEditingCommentKey] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  // Template modal & assignment state
  const [editingTemplate, setEditingTemplate] = useState<PlanTemplate | null | 'new'>(null);
  const [applyStartDate, setApplyStartDate] = useState<string>(() =>
    getWeekStartDateString(todayStr)
  );
  const [applyTarget, setApplyTarget] = useState<AssignTarget | null>(null);

  const activeAthletes = useMemo(
    () =>
      coachLinks.filter(
        (l) => l.status === 'active' && Boolean(l.athleteId) && l.linkType !== 'pt'
      ),
    [coachLinks]
  );
  const pendingInvites = useMemo(
    () => coachLinks.filter((l) => l.status === 'pending' && l.linkType !== 'pt'),
    [coachLinks]
  );

  const refreshCoachWorkspace = useCallback(async () => {
    if (!userId || demoCoachData) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [prof, linksRes, grpRes, tplRes] = await Promise.all([
        fetchCoachProfile(userId),
        fetchCoachLinks(userId, 'coach'),
        fetchTrainingGroups(userId),
        fetchPlanTemplates(userId),
      ]);

      setProfile(prof);
      setProfileName(prof?.displayName ?? userEmail?.split('@')[0] ?? 'Coach');
      setProfileOrg(prof?.organization ?? '');
      setCoachLinks(linksRes.asCoach);
      setGroups(grpRes);
      setTemplates(tplRes);

      const athleteIds = linksRes.asCoach
        .filter((l) => l.status === 'active' && l.athleteId)
        .map((l) => l.athleteId!);

      const fromDate = addDaysToDateString(weekStart, -21);
      const toDate = addDaysToDateString(weekStart, 56);
      const roster = await fetchRosterAthleteData(athleteIds, fromDate, toDate);
      setRosterData(roster);
      onLinksUpdatedRef.current?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed loading coach workspace');
    } finally {
      setLoading(false);
    }
  }, [userId, userEmail, weekStart]);

  useEffect(() => {
    if (demoCoachData) {
      setProfile(demoCoachData.profile);
      setProfileName(demoCoachData.profile.displayName);
      setProfileOrg(demoCoachData.profile.organization);
      setCoachLinks(demoCoachData.links);
      setGroups(demoCoachData.groups);
      setTemplates(demoCoachData.templates);
      setRosterData(demoCoachData.rosterData);
      setErrorMsg(null);
      setBannerMsg(null);
      return;
    }
    if (userId) {
      void refreshCoachWorkspace();
    }
  }, [userId, demoCoachData, refreshCoachWorkspace]);

  useEffect(() => {
    if (activeAthletes.length > 0 && !target) {
      const firstId = activeAthletes[0].athleteId!;
      setTarget({ kind: 'athlete', id: firstId });
      setApplyTarget((prev) => prev ?? { kind: 'athlete', id: firstId });
    }
  }, [activeAthletes, target]);

  const resolveTargetAthleteIds = useCallback(
    (t: AssignTarget | null): string[] => {
      if (!t) return [];
      if (t.kind === 'athlete') return [t.id];
      const grp = groups.find((g) => g.id === t.id);
      return grp?.memberAthleteIds ?? [];
    },
    [groups]
  );

  const getTargetLabel = (t: AssignTarget | null): string => {
    if (!t) return 'No target selected';
    if (t.kind === 'athlete') {
      const link = activeAthletes.find((a) => a.athleteId === t.id);
      return link?.athleteName || link?.athleteEmail || 'Athlete';
    }
    const grp = groups.find((g) => g.id === t.id);
    return grp ? `Group: ${grp.name} (${grp.memberAthleteIds.length})` : 'Group';
  };

  if (!activeCoachUserId) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center space-y-3">
        <Users className="h-8 w-8 text-[var(--accent)] mx-auto" />
        <h2 className="text-lg font-bold">Coach Workspace Requires Cloud Sync</h2>
        <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
          Sign in to your Foundry account in Settings so you can generate athlete invite codes,
          manage training groups, and prescribe hybrid workouts across your roster.
        </p>
        <button
          type="button"
          onClick={onGoToSettings}
          className="h-10 px-4 rounded-xl bg-[var(--accent)] text-white text-xs font-bold"
        >
          Go to Settings & Sign In
        </button>
      </div>
    );
  }

  const weekDates = WEEKDAY_LABELS.map((_, idx) => addDaysToDateString(weekStart, idx));
  const weekEnd = weekDates[6];
  const window14Start = addDaysToDateString(todayStr, -13);

  const targetAthleteIds = resolveTargetAthleteIds(target);
  const inspectedAthleteId = targetAthleteIds[0] ?? null;
  const inspectedSummary = inspectedAthleteId ? rosterData[inspectedAthleteId] ?? null : null;

  const calendarWorkouts = useMemo(() => {
    if (!inspectedSummary) return [];
    return inspectedSummary.plannedWorkouts
      .filter((pw) => pw.scheduledDate >= weekStart && pw.scheduledDate <= weekEnd)
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  }, [inspectedSummary, weekStart, weekEnd]);

  const calendarLifts = useMemo(() => {
    if (!inspectedSummary) return [];
    return inspectedSummary.completedLifts.filter((l) => {
      const parsed = new Date(l.completedAt);
      const d = Number.isNaN(parsed.getTime())
        ? l.completedAt.slice(0, 10)
        : toLocalDateString(parsed);
      return d >= weekStart && d <= weekEnd;
    });
  }, [inspectedSummary, weekStart, weekEnd]);

  const weekLabel = `${parseLocalDateNoon(weekStart).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })} – ${parseLocalDateNoon(weekEnd).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })}`;

  // Roster-wide compliance stats
  const complianceRows = activeAthletes
    .filter((a) => {
      if (!target) return true;
      if (target.kind === 'athlete') return a.athleteId === target.id;
      const grp = groups.find((g) => g.id === target.id);
      return grp ? grp.memberAthleteIds.includes(a.athleteId!) : true;
    })
    .map((a) => {
      const summary = rosterData[a.athleteId!];
      const stats = computeAthleteCompliance(
        summary?.plannedWorkouts ?? [],
        summary?.completedLifts ?? [],
        window14Start,
        todayStr
      );
      return { link: a, summary, stats };
    });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo || !userId) {
      setBannerMsg('Demo preview is read-only — sign in to save coach settings.');
      return;
    }
    setErrorMsg(null);
    try {
      const saved = await upsertCoachProfile({
        userId,
        displayName: profileName,
        organization: profileOrg,
        bio: profile?.bio ?? '',
      });
      setProfile(saved);
      setBannerMsg('Saved coach profile.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed saving coach profile');
    }
  };

  const handleGenerateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo || !userId) {
      setBannerMsg('Demo preview is read-only — sign in to generate real invite codes.');
      return;
    }
    setErrorMsg(null);
    try {
      const link = await createAthleteInvite(userId, inviteLabel);
      setCoachLinks([link, ...coachLinks]);
      setInviteLabel('');
      setBannerMsg(`Created invite code ${link.inviteCode}. Share it with your athlete.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create invite');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    if (isDemo || !userId) {
      setBannerMsg('Demo preview is read-only — sign in to create groups.');
      return;
    }
    setErrorMsg(null);
    try {
      const color = GROUP_COLORS[groups.length % GROUP_COLORS.length];
      const created = await createTrainingGroup(userId, newGroupName, '', color);
      setGroups([...groups, created]);
      setNewGroupName('');
      setBannerMsg(`Created training group "${created.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed creating group');
    }
  };

  const handleToggleGroupMember = async (
    group: TrainingGroup,
    athleteId: string
  ) => {
    if (isDemo || !userId) {
      setBannerMsg('Demo preview is read-only — sign in to edit squad membership.');
      return;
    }
    const isMember = group.memberAthleteIds.includes(athleteId);
    try {
      await setGroupMembership(group.id, athleteId, userId, !isMember);
      setGroups(
        groups.map((g) =>
          g.id === group.id
            ? {
                ...g,
                memberAthleteIds: !isMember
                  ? [...g.memberAthleteIds, athleteId]
                  : g.memberAthleteIds.filter((id) => id !== athleteId),
              }
            : g
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed updating group membership');
    }
  };

  const handleCloneStarterTemplate = async (starterIdx: number) => {
    const starter = STARTER_COACH_TEMPLATES[starterIdx];
    if (!starter) return;
    if (isDemo || !userId) {
      setBannerMsg('Demo preview is read-only — sign in to customize templates.');
      return;
    }
    try {
      const saved = await upsertPlanTemplate({
        coachId: userId,
        name: starter.name,
        description: starter.description,
        weeks: starter.weeks,
        items: starter.items,
      });
      setTemplates([saved, ...templates]);
      setBannerMsg(`Added "${saved.name}" to your templates.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed importing starter template');
    }
  };

  const handleApplyTemplate = async (tpl: PlanTemplate) => {
    if (isDemo || !userId) {
      setBannerMsg('Demo preview is read-only — sign in to prescribe templates.');
      return;
    }
    const athleteIds = resolveTargetAthleteIds(applyTarget);
    if (athleteIds.length === 0) {
      setErrorMsg('Select an athlete or non-empty training group first.');
      return;
    }
    try {
      const rows = expandTemplateToPlannedWorkouts({
        template: tpl,
        startMondayDate: applyStartDate,
        athleteIds,
        coachId: userId,
        groupId: applyTarget?.kind === 'group' ? applyTarget.id : null,
      });
      await prescribeWorkoutsToAthletes(rows);
      setBannerMsg(
        `Applied "${tpl.name}" (${rows.length} sessions) starting ${applyStartDate}.`
      );
      await refreshCoachWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed applying template');
    }
  };

  return (
    <div className="space-y-4 pb-28">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Users className="h-5 w-5 text-[var(--accent)]" />
            Coach Workspace
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {activeAthletes.length} active athlete{activeAthletes.length === 1 ? '' : 's'} ·{' '}
            {groups.length} group{groups.length === 1 ? '' : 's'} · Hybrid coaching portal
          </p>
          {isDemo && (
            <p className="text-[11px] font-medium text-[var(--accent)] mt-0.5">
              Interactive demo roster preview (read-only)
            </p>
          )}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void refreshCoachWorkspace()}
          className="h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Subtabs */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-1 text-xs font-semibold">
        {(
          [
            { id: 'roster', label: 'Roster', icon: Users },
            { id: 'calendar', label: 'Calendar', icon: Calendar },
            { id: 'templates', label: 'Templates', icon: Layers },
            { id: 'compliance', label: 'Compliance', icon: BarChart3 },
          ] as const
        ).map((tabItem) => {
          const Icon = tabItem.icon;
          const active = subTab === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setSubTab(tabItem.id)}
              className={`py-2 px-2 rounded-xl flex items-center justify-center gap-1.5 transition ${
                active
                  ? 'bg-[var(--accent)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tabItem.label}</span>
            </button>
          );
        })}
      </div>

      {bannerMsg && (
        <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/40 px-3 py-2 text-xs font-medium flex items-center justify-between gap-2">
          <span>{bannerMsg}</span>
          <button type="button" onClick={() => setBannerMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs font-medium text-red-400 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* ==================== ROSTER & GROUPS ==================== */}
      {subTab === 'roster' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-4">
            {/* Coach Profile */}
            <form
              onSubmit={handleSaveProfile}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2.5 text-xs"
            >
              <h3 className="text-sm font-bold">Coach Profile</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Your Name"
                  className="h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                />
                <input
                  type="text"
                  value={profileOrg}
                  onChange={(e) => setProfileOrg(e.target.value)}
                  placeholder="Club / School / Team"
                  className="h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-semibold"
              >
                Save Coach Profile
              </button>
            </form>

            {/* Invite Generator */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[var(--accent)]" />
                <h3 className="text-sm font-bold">Invite Athlete</h3>
              </div>
              <form onSubmit={handleGenerateInvite} className="flex gap-2">
                <input
                  type="text"
                  value={inviteLabel}
                  onChange={(e) => setInviteLabel(e.target.value)}
                  placeholder="Note / athlete name (optional)"
                  className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
                />
                <button
                  type="submit"
                  className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white font-bold shrink-0"
                >
                  Generate Code
                </button>
              </form>

              {pendingInvites.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Pending Invites
                  </div>
                  {pendingInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-xs tracking-wider">
                            {inv.inviteCode}
                          </div>
                          {inv.inviteLabel && (
                            <div className="text-[10px] text-[var(--text-muted)] truncate">
                              {inv.inviteLabel}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(inv.inviteCode);
                              setCopiedCode(inv.inviteCode);
                              setTimeout(() => setCopiedCode(null), 2000);
                            }}
                            className="h-7 px-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1"
                          >
                            {copiedCode === inv.inviteCode ? (
                              <Check className="h-3 w-3 text-[var(--emerald)]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedCode === inv.inviteCode ? 'Copied' : 'Copy'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (isDemo || !userId) {
                                setBannerMsg('Demo preview is read-only.');
                                return;
                              }
                              void deletePendingInvite(inv.id).then(() =>
                                setCoachLinks(coachLinks.filter((l) => l.id !== inv.id))
                              );
                            }}
                            className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                            aria-label="Delete invite"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="email"
                          value={inviteEmailDrafts[inv.id] ?? inv.athleteEmail ?? ''}
                          onChange={(e) =>
                            setInviteEmailDrafts((prev) => ({
                              ...prev,
                              [inv.id]: e.target.value,
                            }))
                          }
                          placeholder="Email athlete invite link..."
                          className="flex-1 h-7 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[11px]"
                        />
                        <button
                          type="button"
                          disabled={sendingInviteId === inv.id}
                          onClick={async () => {
                            if (isDemo || !userId) {
                              setBannerMsg('Demo preview is read-only — sign in to send email invites.');
                              return;
                            }
                            const emailVal = (
                              inviteEmailDrafts[inv.id] ?? inv.athleteEmail ?? ''
                            ).trim();
                            if (!emailVal || !emailVal.includes('@')) {
                              setErrorMsg('Enter a valid athlete email address.');
                              return;
                            }
                            setSendingInviteId(inv.id);
                            setErrorMsg(null);
                            try {
                              await sendCoachInviteEmail(inv.id, emailVal, inv.inviteLabel);
                              setBannerMsg(`Sent coach invite email to ${emailVal}.`);
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Failed sending invite email'
                              );
                            } finally {
                              setSendingInviteId(null);
                            }
                          }}
                          className="h-7 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50 shrink-0"
                        >
                          <Mail className="h-3 w-3" />
                          {sendingInviteId === inv.id ? 'Sending…' : 'Email'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="space-y-4">
            {/* Active Athletes */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2.5 text-xs">
              <h3 className="text-sm font-bold">Active Athletes ({activeAthletes.length})</h3>
              {activeAthletes.length === 0 ? (
                <div className="rounded-xl bg-[var(--bg-surface)] p-4 text-center text-[var(--text-secondary)]">
                  Generate an invite code and have your athlete enter it under Settings → Coaching &amp; Team.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeAthletes.map((a) => {
                    const summary = rosterData[a.athleteId!];
                    const comp = computeAthleteCompliance(
                      summary?.plannedWorkouts ?? [],
                      summary?.completedLifts ?? [],
                      window14Start,
                      todayStr
                    );
                    return (
                      <div
                        key={a.id}
                        className="rounded-xl bg-[var(--bg-surface)] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-sm truncate">
                            {a.athleteName || a.athleteEmail}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {summary
                              ? `${summary.activeGymProfile} gym · ${summary.activeSplit} split`
                              : a.athleteEmail}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                            {settings.runnerFeaturesEnabled
                              ? `14d: ${comp.completedLifts} lifts · ${comp.completedRuns}/${comp.plannedRuns} runs`
                              : `14d: ${comp.completedLifts} lifts logged`}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setTrackingAthleteId(a.athleteId!)}
                            className="h-8 px-2.5 rounded-lg bg-[var(--accent)] text-white font-semibold"
                          >
                            Track Lifts
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTarget({ kind: 'athlete', id: a.athleteId! });
                              setSubTab('calendar');
                            }}
                            className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] font-semibold"
                          >
                            Calendar
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (isDemo || !userId) {
                                setBannerMsg('Demo preview is read-only.');
                                return;
                              }
                              const label =
                                a.athleteName || a.athleteEmail || a.inviteLabel || 'this athlete';
                              if (!window.confirm(`Disconnect ${label} from your coaching roster?`)) {
                                return;
                              }
                              setErrorMsg(null);
                              try {
                                await revokeCoachLink(a.id);
                                await refreshCoachWorkspace();
                              } catch (err) {
                                setErrorMsg(
                                  err instanceof Error ? err.message : 'Could not disconnect athlete'
                                );
                              }
                            }}
                            className="h-8 w-8 rounded-lg bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                            title="Disconnect athlete"
                            aria-label="Disconnect athlete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Training Groups */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold">Training Groups / Squads</h3>
              <form onSubmit={handleCreateGroup} className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Group (e.g. Varsity XC)"
                  className="col-span-2 h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
                />
                <button
                  type="submit"
                  className="h-9 px-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-bold"
                >
                  + Group
                </button>
              </form>

              {groups.map((grp) => (
                <div
                  key={grp.id}
                  className="rounded-xl bg-[var(--bg-surface)] p-3 space-y-2 border border-[var(--border-subtle)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: grp.color }}
                      />
                      <span className="font-bold truncate">{grp.name}</span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        ({grp.memberAthleteIds.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (isDemo || !userId) {
                          setBannerMsg('Demo preview is read-only.');
                          return;
                        }
                        if (!window.confirm(`Delete training group "${grp.name}"?`)) return;
                        setErrorMsg(null);
                        try {
                          await deleteTrainingGroup(grp.id);
                          setGroups(groups.filter((g) => g.id !== grp.id));
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Could not delete group'
                          );
                        }
                      }}
                      className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                      aria-label="Delete group"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>

                  {activeAthletes.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {activeAthletes.map((a) => {
                        const member = grp.memberAthleteIds.includes(a.athleteId!);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => void handleToggleGroupMember(grp, a.athleteId!)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium transition ${
                              member
                                ? 'bg-[var(--accent)] text-white'
                                : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {a.athleteName || a.athleteEmail}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </section>
          </div>
        </div>
      )}

      {/* ==================== CALENDAR & PRESCRIBE ==================== */}
      {subTab === 'calendar' && (
        <div className="space-y-4">
          {activeAthletes.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center text-xs text-[var(--text-secondary)]">
              Connect at least one athlete in Roster first to schedule runs and strength sessions.
            </div>
          ) : (
            <>
              {/* Target + Prescribe Toolbar */}
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={target ? `${target.kind}:${target.id}` : ''}
                    onChange={(e) => {
                      const [kind, id] = e.target.value.split(':');
                      if (kind === 'athlete' || kind === 'group') {
                        setTarget({ kind, id });
                      }
                    }}
                    className="h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-bold"
                  >
                    <optgroup label="Individual Athletes">
                      {activeAthletes.map((a) => (
                        <option key={a.athleteId!} value={`athlete:${a.athleteId!}`}>
                          {a.athleteName || a.athleteEmail}
                        </option>
                      ))}
                    </optgroup>
                    {groups.length > 0 && (
                      <optgroup label="Training Groups (Bulk Assign)">
                        {groups.map((g) => (
                          <option key={g.id} value={`group:${g.id}`}>
                            Group: {g.name} ({g.memberAthleteIds.length})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={targetAthleteIds.length === 0}
                      onClick={() => setShowStrengthModal(true)}
                      className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1 disabled:opacity-45"
                    >
                      <Dumbbell className="h-3.5 w-3.5" />
                      + Prescribe Exercises
                    </button>
                    {settings.runnerFeaturesEnabled && (
                      <button
                        type="button"
                        disabled={targetAthleteIds.length === 0}
                        onClick={() => {
                          setEditingCalendarRun(null);
                          setShowRunModal(true);
                        }}
                        className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-bold flex items-center gap-1 disabled:opacity-45"
                      >
                        <Footprints className="h-3.5 w-3.5 text-[var(--accent)]" />
                        + Run
                      </button>
                    )}
                  </div>
                </div>

                {/* Week Strip */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setWeekStart(addDaysToDateString(weekStart, -7))}
                      className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center"
                      aria-label="Previous week"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(todayStr);
                        setWeekStart(getWeekStartDateString(todayStr));
                      }}
                      className="px-2.5 h-8 rounded-lg bg-[var(--bg-surface)] text-xs font-bold"
                    >
                      {weekLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWeekStart(addDaysToDateString(weekStart, 7))}
                      className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center"
                      aria-label="Next week"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                  {target?.kind === 'group' && inspectedAthleteId && (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Previewing first group member · writes apply to all {targetAthleteIds.length}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {weekDates.map((dStr, idx) => {
                    const selected = dStr === selectedDate;
                    const dayNum = parseLocalDateNoon(dStr).getDate();
                    const hasPlan = calendarWorkouts.some((w) => w.scheduledDate === dStr);
                    const hasLift = calendarLifts.some((l) => {
                      const parsed = new Date(l.completedAt);
                      const d = Number.isNaN(parsed.getTime())
                        ? l.completedAt.slice(0, 10)
                        : toLocalDateString(parsed);
                      return d === dStr;
                    });
                    return (
                      <button
                        key={dStr}
                        type="button"
                        onClick={() => setSelectedDate(dStr)}
                        className={`rounded-xl py-2 px-1 flex flex-col items-center gap-1 border transition ${
                          selected
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                            : 'bg-[var(--bg-surface)] border-transparent text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="text-[10px] font-semibold">{WEEKDAY_LABELS[idx]}</span>
                        <span className="text-xs font-bold tabular-nums">{dayNum}</span>
                        <div className="flex gap-0.5 h-2">
                          {hasPlan && (
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                selected ? 'bg-white' : 'bg-[var(--accent)]'
                              }`}
                            />
                          )}
                          {hasLift && (
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                selected ? 'bg-emerald-200' : 'bg-[var(--emerald)]'
                              }`}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scheduled Workouts List */}
              <div className="space-y-2.5">
                {calendarWorkouts.map((pw) => {
                  const cKey = `${inspectedAthleteId}:${pw.id}`;
                  const isEditingNote = editingCommentKey === cKey;
                  return (
                    <div
                      key={pw.id}
                      className={`rounded-2xl border bg-[var(--bg-card)] p-4 space-y-2 text-xs ${
                        pw.scheduledDate === selectedDate
                          ? 'border-[var(--accent)]'
                          : 'border-[var(--border-subtle)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="font-semibold text-[var(--text-secondary)]">
                              {formatShortCalendarDate(pw.scheduledDate)}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] font-semibold uppercase text-[10px]">
                              {pw.sport}
                            </span>
                            {pw.coachId === userId && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-bold text-[10px]">
                                Coach Prescribed
                              </span>
                            )}
                            {pw.status === 'completed' && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] font-bold text-[10px]">
                                Completed
                              </span>
                            )}
                            {pw.athleteRpe != null && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--amber-soft)] text-[var(--amber)] font-bold text-[10px]">
                                RPE {pw.athleteRpe}/10
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm font-bold mt-1">{pw.title}</h4>
                          {pw.strengthSnapshot?.exercises?.length ? (
                            <div className="text-[11px] text-[var(--text-secondary)]">
                              {pw.strengthSnapshot.exercises.length} prescribed{' '}
                              {pw.strengthSnapshot.exercises.length === 1 ? 'exercise' : 'exercises'}
                            </div>
                          ) : null}
                          {pw.estimatedDistanceMeters != null && pw.estimatedDurationSec != null && (
                            <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                              ~{formatDistanceMeters(pw.estimatedDistanceMeters, unit)} ·{' '}
                              {formatDuration(pw.estimatedDurationSec)}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingNote) {
                                setEditingCommentKey(null);
                              } else {
                                setEditingCommentKey(cKey);
                                setCommentDraft(pw.coachComment ?? '');
                              }
                            }}
                            className="h-8 px-2 rounded-lg bg-[var(--bg-surface)] text-[11px] font-semibold flex items-center gap-1"
                            title="Coach comment"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            Note
                          </button>
                          {pw.sport === 'run' && inspectedAthleteId && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCalendarRun({
                                  workout: pw,
                                  athleteId: inspectedAthleteId,
                                });
                                setShowRunModal(true);
                              }}
                              className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
                              aria-label="Edit workout"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {pw.coachId === activeCoachUserId && inspectedAthleteId && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isDemo || !userId) {
                                  setBannerMsg('Demo preview is read-only.');
                                  return;
                                }
                                void deletePrescribedWorkout(pw.id, inspectedAthleteId).then(() =>
                                  void refreshCoachWorkspace()
                                );
                              }}
                              className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                              aria-label="Delete prescribed workout"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {pw.steps && pw.steps.length > 0 && (
                        <div className="space-y-0.5 text-[11px] text-[var(--text-secondary)]">
                          {pw.steps.map((node) => (
                            <div key={node.id}>• {formatStepSummary(node, unit, null)}</div>
                          ))}
                        </div>
                      )}

                      {pw.coachComment && !isEditingNote && (
                        <div className="rounded-lg bg-[var(--accent-soft)]/50 px-2.5 py-1.5 text-[11px]">
                          <span className="font-semibold">Coach Note:</span> {pw.coachComment}
                        </div>
                      )}

                      {pw.athleteComment && (
                        <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px]">
                          <span className="font-semibold">Athlete Feedback:</span>{' '}
                          {pw.athleteComment}
                        </div>
                      )}

                      {isEditingNote && inspectedAthleteId && (
                        <div className="flex gap-1.5 pt-1">
                          <input
                            type="text"
                            value={commentDraft}
                            onChange={(e) => setCommentDraft(e.target.value)}
                            placeholder="Write coach feedback or cue..."
                            className="flex-1 h-9 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (isDemo || !userId) {
                                setBannerMsg('Demo preview is read-only.');
                                return;
                              }
                              void prescribeWorkoutsToAthletes([
                                {
                                  ...pw,
                                  userId: inspectedAthleteId,
                                  coachComment: commentDraft.trim(),
                                  updatedAt: new Date().toISOString(),
                                },
                              ]).then(() => {
                                setEditingCommentKey(null);
                                void refreshCoachWorkspace();
                              });
                            }}
                            className="h-9 px-3 rounded-lg bg-[var(--accent)] text-white font-bold"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {calendarLifts.length > 0 && (
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2 text-xs">
                    <div className="font-bold text-[var(--emerald)]">
                      Completed Strength &amp; Mobility This Week ({calendarLifts.length})
                    </div>
                    {calendarLifts.map((lift) => (
                      <div
                        key={lift.id}
                        className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold">{lift.title}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {formatShortCalendarDate(
                              Number.isNaN(new Date(lift.completedAt).getTime())
                                ? lift.completedAt.slice(0, 10)
                                : toLocalDateString(new Date(lift.completedAt))
                            )}
                          </div>
                        </div>
                        <div className="text-right text-[11px] tabular-nums text-[var(--text-secondary)]">
                          {Math.round(lift.durationSec / 60)} min ·{' '}
                          {Math.round(lift.totalVolume).toLocaleString()} {inspectedSummary?.units ?? 'lbs'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== TEMPLATES ==================== */}
      {subTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[var(--text-secondary)]">
              Build reusable weekly blocks and push them to athletes or squads in 1 click.
            </div>
            <button
              type="button"
              onClick={() => setEditingTemplate('new')}
              className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              New Template
            </button>
          </div>

          {/* Starter Templates */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2 text-xs">
            <div className="font-bold">Starter Hybrid Templates</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {STARTER_COACH_TEMPLATES.map((starter, idx) => (
                <div
                  key={starter.name}
                  className="rounded-xl bg-[var(--bg-surface)] p-3 flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="font-bold">{starter.name}</div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {starter.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCloneStarterTemplate(idx)}
                    className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] font-semibold shrink-0"
                  >
                    Import
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Saved Coach Templates */}
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold">{tpl.name}</h4>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {tpl.weeks} week{tpl.weeks === 1 ? '' : 's'} · {tpl.items.length} sessions
                    {tpl.description ? ` — ${tpl.description}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingTemplate(tpl)}
                    className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center"
                    aria-label="Edit template"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isDemo || !userId) {
                        setBannerMsg('Demo preview is read-only.');
                        return;
                      }
                      if (!window.confirm(`Delete template "${tpl.name}"?`)) return;
                      setErrorMsg(null);
                      try {
                        await deletePlanTemplate(tpl.id);
                        setTemplates(templates.filter((t) => t.id !== tpl.id));
                      } catch (err) {
                        setErrorMsg(
                          err instanceof Error ? err.message : 'Could not delete template'
                        );
                      }
                    }}
                    className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                    aria-label="Delete template"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {activeAthletes.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                  <select
                    value={applyTarget ? `${applyTarget.kind}:${applyTarget.id}` : ''}
                    onChange={(e) => {
                      const [kind, id] = e.target.value.split(':');
                      if (kind === 'athlete' || kind === 'group') {
                        setApplyTarget({ kind, id });
                      }
                    }}
                    className="h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                  >
                    {activeAthletes.map((a) => (
                      <option key={a.athleteId!} value={`athlete:${a.athleteId!}`}>
                        {a.athleteName || a.athleteEmail}
                      </option>
                    ))}
                    {groups.map((g) => (
                      <option key={g.id} value={`group:${g.id}`}>
                        Group: {g.name} ({g.memberAthleteIds.length})
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={applyStartDate}
                    onChange={(e) => setApplyStartDate(e.target.value)}
                    className="h-8 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                    title="Week 1 start date (Monday)"
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyTemplate(tpl)}
                    className="h-8 px-3 rounded-lg bg-[var(--accent)] text-white font-bold"
                  >
                    Apply to Schedule
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ==================== COMPLIANCE ==================== */}
      {subTab === 'compliance' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
              <div className="text-[11px] text-[var(--text-secondary)]">Active Athletes</div>
              <div className="text-xl font-bold tabular-nums mt-0.5">
                {complianceRows.length}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
              <div className="text-[11px] text-[var(--text-secondary)]">14d Completed Runs</div>
              <div className="text-xl font-bold tabular-nums mt-0.5">
                {complianceRows.reduce((s, r) => s + r.stats.completedRuns, 0)} /{' '}
                {complianceRows.reduce((s, r) => s + r.stats.plannedRuns, 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
              <div className="text-[11px] text-[var(--text-secondary)]">14d Strength Lifts</div>
              <div className="text-xl font-bold tabular-nums mt-0.5">
                {complianceRows.reduce((s, r) => s + r.stats.completedLifts, 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
              <div className="text-[11px] text-[var(--text-secondary)]">Athlete RPE/Notes</div>
              <div className="text-xl font-bold tabular-nums mt-0.5">
                {complianceRows.reduce((s, r) => s + r.stats.recentFeedbackCount, 0)}
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {complianceRows.map(({ link, summary, stats }) => {
              const feedbackItems = (summary?.plannedWorkouts ?? [])
                .filter(
                  (w) =>
                    w.athleteRpe != null ||
                    (w.athleteComment && w.athleteComment.trim().length > 0)
                )
                .slice(-3)
                .reverse();
              return (
                <div
                  key={link.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm">
                        {link.athleteName || link.athleteEmail}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {stats.completedRuns}/{stats.plannedRuns} planned runs (
                        {stats.adherencePct != null ? `${stats.adherencePct}%` : '—'}) ·{' '}
                        {stats.completedLifts} strength sessions in last 14d
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setTrackingAthleteId(link.athleteId!)}
                        className="h-8 px-2.5 rounded-lg bg-[var(--accent)] text-white font-semibold"
                      >
                        Track Lifts
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTarget({ kind: 'athlete', id: link.athleteId! });
                          setSubTab('calendar');
                        }}
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] font-semibold"
                      >
                        Open Calendar
                      </button>
                    </div>
                  </div>

                  {feedbackItems.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
                      {feedbackItems.map((fi) => (
                        <div
                          key={fi.id}
                          className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            <span className="font-semibold">
                              {formatShortCalendarDate(fi.scheduledDate)} · {fi.title}:
                            </span>{' '}
                            {fi.athleteComment || 'Logged RPE'}
                          </span>
                          {fi.athleteRpe != null && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber)] font-bold">
                              RPE {fi.athleteRpe}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== MODALS ==================== */}
      {showRunModal && (
        <RunWorkoutModal
          initialWorkout={editingCalendarRun?.workout ?? null}
          defaultDate={selectedDate}
          unit={unit}
          paceProfile={null}
          onSave={async (saved) => {
            if (isDemo || !userId) {
              setBannerMsg('Demo preview is read-only — sign in to prescribe runs.');
              setShowRunModal(false);
              setEditingCalendarRun(null);
              return;
            }
            try {
              if (editingCalendarRun) {
                await prescribeWorkoutsToAthletes([
                  {
                    ...saved,
                    userId: editingCalendarRun.athleteId,
                    coachId: userId,
                    coachComment: saved.notes,
                  },
                ]);
              } else {
                const rows = targetAthleteIds.map((aid, idx) => ({
                  ...saved,
                  id: makeCoachWorkoutId(idx),
                  userId: aid,
                  coachId: userId,
                  groupId: target?.kind === 'group' ? target.id : null,
                  coachComment: saved.notes,
                }));
                await prescribeWorkoutsToAthletes(rows);
              }
              setShowRunModal(false);
              setEditingCalendarRun(null);
              setBannerMsg(`Prescribed "${saved.title}" to ${getTargetLabel(target)}.`);
              await refreshCoachWorkspace();
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'Failed prescribing run');
            }
          }}
          onClose={() => {
            setShowRunModal(false);
            setEditingCalendarRun(null);
          }}
        />
      )}

      {showStrengthModal && (
        <PrescribeStrengthModal
          targetLabel={getTargetLabel(target)}
          defaultDate={selectedDate}
          units={inspectedSummary?.units ?? settings.units}
          customExercises={customExercises}
          onSave={async ({ sessions }) => {
            if (isDemo || !userId) {
              setBannerMsg('Demo preview is read-only — sign in to prescribe exercises.');
              setShowStrengthModal(false);
              return;
            }
            try {
              const now = new Date().toISOString();
              let seq = 0;
              const rows = targetAthleteIds.flatMap((aid) =>
                sessions.map((s) => ({
                  id: makeCoachWorkoutId(seq++),
                  userId: aid,
                  scheduledDate: s.scheduledDate,
                  sport: s.sport,
                  title: s.title,
                  notes: s.coachComment,
                  status: 'planned' as const,
                  source: 'coach' as const,
                  strengthDayKey: s.strengthDayKey,
                  strengthSnapshot: s.strengthSnapshot ?? null,
                  coachId: userId,
                  groupId: target?.kind === 'group' ? target.id : null,
                  coachComment: s.coachComment,
                  updatedAt: now,
                }))
              );
              await prescribeWorkoutsToAthletes(rows);
              setShowStrengthModal(false);
              setBannerMsg(
                `Prescribed ${sessions.length} session${sessions.length === 1 ? '' : 's'} to ${getTargetLabel(target)}.`
              );
              await refreshCoachWorkspace();
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'Failed prescribing session');
            }
          }}
          onClose={() => setShowStrengthModal(false)}
        />
      )}

      {trackingAthleteId && (() => {
        const athleteLink = activeAthletes.find((a) => a.athleteId === trackingAthleteId);
        return (
          <CoachAthleteTrackerModal
            athleteName={athleteLink?.athleteName ?? ''}
            athleteEmail={athleteLink?.athleteEmail ?? ''}
            summary={rosterData[trackingAthleteId]}
            customExercises={customExercises}
            onPrescribe={() => {
              setTarget({ kind: 'athlete', id: trackingAthleteId });
              setTrackingAthleteId(null);
              setShowStrengthModal(true);
            }}
            onClose={() => setTrackingAthleteId(null)}
          />
        );
      })()}

      {editingTemplate && activeCoachUserId && (
        <PlanTemplateModal
          initialTemplate={editingTemplate === 'new' ? null : editingTemplate}
          coachId={activeCoachUserId}
          unit={unit}
          onSave={async (tpl) => {
            if (isDemo || !userId) {
              setBannerMsg('Demo preview is read-only — sign in to save templates.');
              setEditingTemplate(null);
              return;
            }
            const saved = await upsertPlanTemplate(tpl);
            setTemplates((prev) => {
              const exists = prev.some((p) => p.id === saved.id);
              return exists
                ? prev.map((p) => (p.id === saved.id ? saved : p))
                : [saved, ...prev];
            });
            setEditingTemplate(null);
            setBannerMsg(`Saved template "${saved.name}".`);
          }}
          onClose={() => setEditingTemplate(null)}
        />
      )}
    </div>
  );
}
