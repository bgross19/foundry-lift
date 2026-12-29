import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileText,
  HeartPulse,
  Layers,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { buildExerciseMap } from '../data/exercises';
import { addDaysToDateString } from '../engine/hybridPlan';
import { PT_REGION_ORDER, PT_REGION_PRESETS } from '../engine/physicalTherapy';
import {
  buildPrintableLmnTemplateText,
  computePtPatientAdherence,
} from '../engine/ptPrescription';
import { fetchCoachProfile, upsertCoachProfile } from '../lib/coachClient';
import {
  getEffortRatingMeta,
  getSessionRpeMeta,
} from '../lib/effortRating';
import {
  downloadFile,
  formatDateShort,
  formatDuration,
  toLocalDateString,
} from '../lib/format';
import {
  fetchClinicianPrescriptions,
  fetchPtPatientTrackingData,
  revokePtPrescription,
  sendPtPrescriptionEmail,
  upsertPtPrescription,
} from '../lib/ptWorkspaceClient';
import type { CoachProfile } from '../types/coach';
import type {
  PtPatientRosterSummary,
  PtPrescription,
  PtPrescriptionDraft,
} from '../types/ptWorkspace';
import type { ExerciseDef, PtBodyRegion } from '../types/workout';
import { PtPlanBuilderModal } from '../components/PtPlanBuilderModal';

interface Props {
  userId: string | null;
  userEmail: string | null;
  customExercises?: ExerciseDef[];
  onGoToSettings: () => void;
}

type PtSubTab = 'patients' | 'presets' | 'profile';

const STATUS_BADGE: Record<PtPrescription['status'], { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'bg-[var(--bg-surface)] text-[var(--text-secondary)]' },
  sent: { label: 'Emailed', cls: 'bg-[var(--blue-soft)] text-[var(--blue)]' },
  active: { label: 'Active', cls: 'bg-[var(--emerald-soft)] text-[var(--emerald)]' },
  completed: { label: 'Completed', cls: 'bg-[var(--emerald-soft)] text-[var(--emerald)]' },
  revoked: { label: 'Revoked', cls: 'bg-red-500/15 text-red-400' },
};

export function PtView({
  userId,
  userEmail,
  customExercises = [],
  onGoToSettings,
}: Props) {
  const [subTab, setSubTab] = useState<PtSubTab>('patients');
  const [loading, setLoading] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [profile, setProfile] = useState<CoachProfile | null>(null);
  const [profileName, setProfileName] = useState('');
  const [credentials, setCredentials] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  const [prescriptions, setPrescriptions] = useState<PtPrescription[]>([]);
  const [trackingMap, setTrackingMap] = useState<Record<string, PtPatientRosterSummary>>({});
  const [selectedRxId, setSelectedRxId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);

  const [builderState, setBuilderState] = useState<{
    open: boolean;
    editing: PtPrescription | null;
    region: PtBodyRegion;
  }>({ open: false, editing: null, region: 'knee' });

  const exerciseMap = useMemo(() => buildExerciseMap(customExercises), [customExercises]);

  const refreshPtWorkspace = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [prof, rxList] = await Promise.all([
        fetchCoachProfile(userId),
        fetchClinicianPrescriptions(userId),
      ]);
      setProfile(prof);
      setProfileName(prof?.displayName ?? userEmail?.split('@')[0] ?? 'Physical Therapist');
      setCredentials(prof?.credentials ?? '');
      setClinicName(prof?.clinicName ?? prof?.organization ?? '');
      setContactEmail(prof?.contactEmail ?? userEmail ?? '');
      setPrescriptions(rxList);
      setSelectedRxId((prev) =>
        prev && rxList.some((r) => r.id === prev) ? prev : rxList[0]?.id ?? null
      );

      const patientIds = Array.from(
        new Set(rxList.map((r) => r.patientUserId).filter((id): id is string => Boolean(id)))
      );
      if (patientIds.length > 0) {
        const todayStr = toLocalDateString();
        const fromDate = addDaysToDateString(todayStr, -90);
        const toDate = addDaysToDateString(todayStr, 90);
        const tracking = await fetchPtPatientTrackingData(patientIds, fromDate, toDate);
        setTrackingMap(tracking);
      } else {
        setTrackingMap({});
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed loading PT workspace');
    } finally {
      setLoading(false);
    }
  }, [userId, userEmail]);

  useEffect(() => {
    if (userId) void refreshPtWorkspace();
  }, [userId, refreshPtWorkspace]);

  const enrichedPrescriptions = useMemo(() => {
    return prescriptions.map((rx) => {
      const tracking = rx.patientUserId ? trackingMap[rx.patientUserId] : undefined;
      const adherence = computePtPatientAdherence(
        rx,
        tracking?.completedPtSessions ?? [],
        tracking?.plannedPtWorkouts ?? []
      );
      return { rx, tracking, adherence };
    });
  }, [prescriptions, trackingMap]);

  const kpis = useMemo(() => {
    const active = enrichedPrescriptions.filter((e) => Boolean(e.rx.patientUserId));
    const pending = enrichedPrescriptions.filter((e) => e.rx.status === 'sent');
    const alerts = active.filter((e) => e.adherence.needsCheckIn);
    const pcts = active
      .map((e) => e.adherence.adherencePct)
      .filter((v): v is number => v != null);
    const avgAdh =
      pcts.length > 0 ? Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length) : null;
    return {
      activeCount: active.length,
      pendingCount: pending.length,
      avgAdherence: avgAdh,
      alertCount: alerts.length,
    };
  }, [enrichedPrescriptions]);

  const selectedEntry =
    enrichedPrescriptions.find((e) => e.rx.id === selectedRxId) ??
    enrichedPrescriptions[0] ??
    null;

  const handleSaveDraft = async (draft: PtPrescriptionDraft) => {
    if (!userId) return;
    setSavingPlan(true);
    setErrorMsg(null);
    try {
      const saved = await upsertPtPrescription(userId, draft);
      setBuilderState({ open: false, editing: null, region: 'knee' });
      setSelectedRxId(saved.id);
      setBannerMsg(`Saved draft PT plan "${saved.programName}".`);
      await refreshPtWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save PT prescription');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSaveAndEmail = async (draft: PtPrescriptionDraft) => {
    if (!userId) return;
    setSavingPlan(true);
    setErrorMsg(null);
    try {
      const saved = await upsertPtPrescription(userId, draft);
      const emailRes = await sendPtPrescriptionEmail(saved.id);
      setBuilderState({ open: false, editing: null, region: 'knee' });
      setSelectedRxId(saved.id);
      setBannerMsg(
        `Emailed "${saved.programName}" to ${saved.patientEmail}! Patient preview link is ready.`
      );
      void emailRes;
      await refreshPtWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not email PT prescription');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSaveClinicianProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setErrorMsg(null);
    try {
      const saved = await upsertCoachProfile({
        userId,
        displayName: profileName,
        organization: clinicName,
        bio: profile?.bio ?? '',
        practitionerRole: profile?.practitionerRole === 'coach' ? 'both' : 'pt',
        credentials,
        clinicName,
        contactEmail,
      });
      setProfile(saved);
      setBannerMsg('Saved PT clinician profile.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed saving clinician profile');
    }
  };

  if (!userId) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center space-y-3">
        <HeartPulse className="h-8 w-8 text-[var(--emerald)] mx-auto" />
        <h2 className="text-lg font-bold">Sign In to Open PT Workspace</h2>
        <p className="text-xs text-[var(--text-secondary)]">
          Sign in to your Foundry account to prescribe physical therapy plans, email patients, and
          track rehab adherence.
        </p>
        <button
          type="button"
          onClick={onGoToSettings}
          className="h-10 px-4 rounded-xl bg-[var(--emerald)] text-white text-xs font-bold"
        >
          Go to Settings &amp; Account
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-28">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <HeartPulse className="h-5 w-5 text-[var(--emerald)]" />
            PT Workspace
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Prescribe home exercise programs, email patients, and monitor adherence &amp; pain
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void refreshPtWorkspace()}
            className="h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setBuilderState({ open: true, editing: null, region: 'knee' })}
            className="h-9 px-3.5 rounded-xl bg-[var(--emerald)] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            New PT Plan
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="text-[11px] text-[var(--text-secondary)]">Active Patients</div>
          <div className="text-xl font-bold tabular-nums mt-0.5">{kpis.activeCount}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="text-[11px] text-[var(--text-secondary)]">Pending Emailed</div>
          <div className="text-xl font-bold tabular-nums mt-0.5 text-[var(--blue)]">
            {kpis.pendingCount}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="text-[11px] text-[var(--text-secondary)]">Avg Adherence</div>
          <div className="text-xl font-bold tabular-nums mt-0.5 text-[var(--emerald)]">
            {kpis.avgAdherence != null ? `${kpis.avgAdherence}%` : '—'}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
          <div className="text-[11px] text-[var(--text-secondary)]">Check-In Alerts</div>
          <div
            className={`text-xl font-bold tabular-nums mt-0.5 ${
              kpis.alertCount > 0 ? 'text-[var(--amber)]' : ''
            }`}
          >
            {kpis.alertCount}
          </div>
        </div>
      </div>

      {/* Subtabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-subtle)] p-1 text-xs font-semibold">
        {(
          [
            { id: 'patients', label: 'Patients & Tracking', icon: Users },
            { id: 'presets', label: 'PT Presets', icon: Layers },
            { id: 'profile', label: 'Clinician Profile', icon: UserCheck },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`py-2 px-2 rounded-xl flex items-center justify-center gap-1.5 transition ${
                active ? 'bg-[var(--emerald)] text-white shadow-xs' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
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

      {/* ==================== PATIENTS & TRACKING ==================== */}
      {subTab === 'patients' && (
        <div className="grid lg:grid-cols-[1fr_1.35fr] gap-4 items-start">
          {/* Patient Plan List */}
          <div className="space-y-2.5 text-xs">
            {enrichedPrescriptions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center space-y-2">
                <p className="font-semibold text-[var(--text-primary)]">
                  No PT prescriptions created yet
                </p>
                <p className="text-[var(--text-muted)]">
                  Create a rehab plan from our 7 region presets or custom exercises and email it
                  straight to your patient.
                </p>
                <button
                  type="button"
                  onClick={() => setBuilderState({ open: true, editing: null, region: 'knee' })}
                  className="h-9 px-4 rounded-xl bg-[var(--emerald)] text-white font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create First PT Plan
                </button>
              </div>
            ) : (
              enrichedPrescriptions.map(({ rx, adherence }) => {
                const selected = selectedEntry?.rx.id === rx.id;
                const badge = STATUS_BADGE[rx.status];
                return (
                  <button
                    key={rx.id}
                    type="button"
                    onClick={() => setSelectedRxId(rx.id)}
                    className={`w-full text-left rounded-2xl border p-3.5 transition space-y-1.5 ${
                      selected
                        ? 'border-[var(--emerald)] bg-[var(--bg-card)] ring-1 ring-[var(--emerald)]/35'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--emerald)]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">
                          {rx.patientName || rx.patientEmail}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {rx.programName}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)] tabular-nums">
                      <span>
                        {rx.sessionsPerWeek}×/wk · {rx.durationWeeks}w
                      </span>
                      {rx.patientUserId && (
                        <span>
                          · This wk: <strong>{adherence.completedThisWeek}/{adherence.targetPerWeek}</strong>
                        </span>
                      )}
                      {adherence.latestPainScore != null && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] font-semibold">
                          Pain {adherence.latestPainScore}/10
                        </span>
                      )}
                      {adherence.needsCheckIn && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber)] font-bold text-[10px]">
                          <AlertTriangle className="h-3 w-3" />
                          {adherence.alertReason}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Patient Rehab Inspector */}
          {selectedEntry && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-4 text-xs">
              {(() => {
                const { rx, tracking, adherence } = selectedEntry;
                const shareUrl = `https://app.foundrylift.com/?pt_plan=${encodeURIComponent(rx.shareToken)}`;
                const sessions = tracking?.completedPtSessions ?? [];
                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {rx.patientEmail}
                          {rx.emailedAt ? ` · Emailed ${formatDateShort(rx.emailedAt)}` : ''}
                        </div>
                        <h3 className="text-base font-bold mt-0.5">
                          {rx.patientName || rx.patientEmail} — {rx.programName}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setBuilderState({
                              open: true,
                              editing: rx,
                              region: rx.focusRegion,
                            })
                          }
                          className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] font-semibold flex items-center gap-1"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit Plan
                        </button>
                        <button
                          type="button"
                          disabled={sendingEmailId === rx.id}
                          onClick={async () => {
                            setSendingEmailId(rx.id);
                            setErrorMsg(null);
                            try {
                              await sendPtPrescriptionEmail(rx.id);
                              setBannerMsg(`Sent PT plan email to ${rx.patientEmail}.`);
                              await refreshPtWorkspace();
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Email send failed'
                              );
                            } finally {
                              setSendingEmailId(null);
                            }
                          }}
                          className="h-8 px-2.5 rounded-lg bg-[var(--emerald)] text-white font-bold flex items-center gap-1 disabled:opacity-50"
                        >
                          <Mail className="h-3 w-3" />
                          {sendingEmailId === rx.id
                            ? 'Sending…'
                            : rx.emailSendCount > 0
                            ? 'Resend Email'
                            : 'Email Plan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(shareUrl);
                            setCopiedId(rx.id);
                            setTimeout(() => setCopiedId(null), 2000);
                          }}
                          className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] font-semibold flex items-center gap-1"
                        >
                          {copiedId === rx.id ? (
                            <Check className="h-3 w-3 text-[var(--emerald)]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedId === rx.id ? 'Copied' : 'Copy Link'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const text = buildPrintableLmnTemplateText({
                              clinicianName: profileName,
                              credentials,
                              clinicName,
                              patientName: rx.patientName,
                              programName: rx.programName,
                              focusRegion: rx.focusRegion,
                              sessionsPerWeek: rx.sessionsPerWeek,
                              durationWeeks: rx.durationWeeks,
                              exercises: rx.exercises,
                              exerciseMap,
                            });
                            downloadFile(
                              `LMN_${(rx.patientName || 'Patient').replace(/\s+/g, '_')}.txt`,
                              text,
                              'text/plain'
                            );
                          }}
                          className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] font-semibold flex items-center gap-1"
                          title="Download printable Letter of Medical Necessity template for HSA/FSA reimbursement"
                        >
                          <FileText className="h-3 w-3 text-[var(--blue)]" />
                          LMN
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`Revoke "${rx.programName}"?`)) return;
                            await revokePtPrescription(rx.id);
                            await refreshPtWorkspace();
                          }}
                          className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                          aria-label="Revoke prescription"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Patient Stats */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
                        <div className="text-[10px] text-[var(--text-muted)]">Adherence</div>
                        <div className="text-base font-bold tabular-nums">
                          {adherence.adherencePct != null ? `${adherence.adherencePct}%` : 'Pending'}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
                        <div className="text-[10px] text-[var(--text-muted)]">Latest Pain</div>
                        <div className="text-base font-bold tabular-nums">
                          {adherence.latestPainScore != null ? `${adherence.latestPainScore}/10` : '—'}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--bg-surface)] p-2.5">
                        <div className="text-[10px] text-[var(--text-muted)]">Total Logged</div>
                        <div className="text-base font-bold tabular-nums">
                          {adherence.completedTotal}
                        </div>
                      </div>
                    </div>

                    {/* Prescribed Drills */}
                    <div className="space-y-1.5">
                      <div className="font-bold text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                        Prescribed Exercises ({rx.exercises.length})
                      </div>
                      <div className="space-y-1">
                        {rx.exercises.map((ex, i) => {
                          const name =
                            ex.exerciseName ?? exerciseMap[ex.exerciseId]?.name ?? ex.exerciseId;
                          return (
                            <div
                              key={`${ex.exerciseId}-${i}`}
                              className="rounded-xl bg-[var(--bg-surface)]/55 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold truncate">
                                  {i + 1}. {name}
                                </div>
                                {ex.note && (
                                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                                    Cue: {ex.note}
                                  </div>
                                )}
                              </div>
                              <span className="font-bold tabular-nums text-[var(--emerald)] shrink-0">
                                {ex.sets} × {ex.reps}
                                {ex.isHold ? 's' : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Completed PT Sessions */}
                    <div className="space-y-2">
                      <div className="font-bold text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                        Completed PT Sessions ({sessions.length})
                      </div>
                      {!rx.patientUserId ? (
                        <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-center text-[var(--text-muted)]">
                          Waiting for patient to open their emailed link and tap &ldquo;Import &amp;
                          Track in Foundry&rdquo;.
                        </div>
                      ) : sessions.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-center text-[var(--text-muted)]">
                          Patient linked! No completed PT sessions logged yet.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                          {sessions.map((s) => {
                            const rpeMeta = getSessionRpeMeta(s.sessionRpe);
                            return (
                              <div
                                key={s.id}
                                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/45 p-3 space-y-1.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="font-bold">
                                    {formatDateShort(s.completedAt)} · {formatDuration(s.durationSec)}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {s.painScore != null && (
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                          s.painScore >= 6
                                            ? 'bg-red-500/20 text-red-400'
                                            : s.painScore >= 4
                                            ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                                            : 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                                        }`}
                                      >
                                        Pain {s.painScore}/10
                                      </span>
                                    )}
                                    {rpeMeta && (
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${rpeMeta.badgeClass}`}
                                      >
                                        RPE {rpeMeta.value}/10
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {s.notes && (
                                  <p className="text-[11px] text-[var(--text-secondary)]">
                                    {s.notes}
                                  </p>
                                )}
                                {s.exercises.length > 0 && (
                                  <div className="space-y-1 pt-1">
                                    {s.exercises.map((ex) => {
                                      const def = exerciseMap[ex.exerciseId];
                                      const rating = getEffortRatingMeta(ex.effortRating, false);
                                      const completedSets = ex.sets.filter(
                                        (st) => !st.isWarmup && st.completed
                                      );
                                      return (
                                        <div
                                          key={ex.id}
                                          className="flex items-center justify-between gap-2 text-[11px]"
                                        >
                                          <span className="truncate">
                                            {def?.name ?? ex.exerciseId} (
                                            {completedSets.map((st) => st.reps).join('/')} )
                                          </span>
                                          {rating && (
                                            <span
                                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${rating.badgeClass}`}
                                            >
                                              {rating.label}
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* ==================== PT PRESETS ==================== */}
      {subTab === 'presets' && (
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          {PT_REGION_ORDER.map((rKey) => {
            const preset = PT_REGION_PRESETS[rKey];
            return (
              <div
                key={rKey}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-1">
                  <h3 className="text-sm font-bold">{preset.label}</h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">{preset.description}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {preset.defaultExercises.map((ex, i) => (
                      <span
                        key={`${ex.exerciseId}-${i}`}
                        className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[10px]"
                      >
                        {exerciseMap[ex.exerciseId]?.name ?? ex.exerciseId}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setBuilderState({ open: true, editing: null, region: rKey })
                  }
                  className="h-9 px-3 rounded-xl bg-[var(--emerald)] text-white font-bold flex items-center justify-center gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Plan from Preset
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== CLINICIAN PROFILE ==================== */}
      {subTab === 'profile' && (
        <form
          onSubmit={handleSaveClinicianProfile}
          className="max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3 text-xs"
        >
          <h3 className="text-sm font-bold">Clinician Branding &amp; Reply-To Email</h3>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Appears on the emailed PT plan, the patient’s preview screen, and downloadable LMN
            templates.
          </p>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">Display Name</span>
            <input
              type="text"
              required
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              placeholder="e.g. Dr. Alex Rivera"
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
            />
          </label>
          <div className="grid sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">Credentials</span>
              <input
                type="text"
                value={credentials}
                onChange={(e) => setCredentials(e.target.value)}
                placeholder="PT, DPT, OCS"
                className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">
                Clinic / Practice
              </span>
              <input
                type="text"
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                placeholder="Midwest Sports Rehab"
                className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">
              Reply-To Contact Email
            </span>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="clinic@example.com"
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
            />
          </label>
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-[var(--emerald)] text-white font-bold"
          >
            Save Clinician Profile
          </button>
        </form>
      )}

      {builderState.open && (
        <PtPlanBuilderModal
          initialPrescription={builderState.editing}
          initialRegion={builderState.region}
          customExercises={customExercises}
          saving={savingPlan}
          onSaveDraft={handleSaveDraft}
          onSaveAndEmail={handleSaveAndEmail}
          onClose={() => setBuilderState({ open: false, editing: null, region: 'knee' })}
        />
      )}
    </div>
  );
}
