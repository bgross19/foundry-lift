import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity,
  Bell,
  Bike,
  Calculator,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Dumbbell,
  ExternalLink,
  Eye,
  Footprints,
  HeartPulse,
  KeyRound,
  LayoutGrid,
  LogOut,
  Mail,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  Users,
  Watch,
  Wrench,
} from 'lucide-react';
import { LATEST_RELEASE } from '../data/releases';
import { COPYRIGHT_NOTICE } from '../data/legal';
import { getActiveAppUnlockOffer, MODEL_2_PRICING } from '../data/pricing';
import {
  getCanonicalAppOrigin,
  isExternalWebBillingAllowed,
  isNativePlatform,
} from '../lib/nativePlatform';
import { LegalDocModal, type LegalDocKind } from '../components/LegalDocModal';
import { ReferralCard } from '../components/ReferralCard';
import { buildExerciseMap, EXERCISES } from '../data/exercises';
import {
  clampPtDurationWeeks,
  clampPtFrequency,
  computePtProgress,
  createDefaultPhysicalTherapyConfig,
  PT_EXERCISE_REGIONS,
  PT_REGION_ORDER,
  PT_REGION_PRESETS,
  suggestWeekdaysForFrequency,
} from '../engine/physicalTherapy';
import { getEffectiveRunUnit } from '../engine/runningZones';
import {
  COMMON_TIMEZONES,
  DAY_OF_WEEK_LABELS,
  DEFAULT_WEEKLY_DIGEST_PREFS,
  DIGEST_HOUR_OPTIONS,
  formatDigestScheduleLabel,
} from '../engine/weeklyDigest';
import { hasEnduranceFeatures } from '../lib/enduranceSports';
import {
  countEnabledEquipment,
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_LABELS,
  GYM_PROFILE_PRESETS,
  isGymProfileCustomized,
  MUSCLE_LABELS,
  SPLITS,
} from '../data/splits';
import { acceptCoachInvite, revokeCoachLink } from '../lib/coachClient';
import { useBackHandler } from '../lib/useBackHandler';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { clearCachedExerciseImages, getExercisePoseMedia } from '../lib/exerciseMedia';
import {
  fetchEmailDigestStatus,
  saveEmailDigestPreferences,
  sendTestWeeklyDigestEmail,
  sendTestWrappedEmail,
} from '../lib/digestClient';
import type { EntitlementAccess } from '../lib/entitlements';
import {
  fetchCalendarFeedInfo,
  rotateCalendarFeedToken,
  type CalendarFeedInfo,
} from '../lib/calendarFeed';
import {
  createCloudSnapshot,
  deleteCloudSnapshot,
  fetchCloudSnapshotById,
  listCloudSnapshots,
  type CloudSnapshotPayload,
  type CloudSnapshotSummary,
} from '../lib/cloudSnapshots';
import {
  buildMcpConfigSnippet,
  createApiKey,
  FOUNDRY_API_BASE_URL,
  FOUNDRY_MCP_URL,
  listApiKeys,
  revokeApiKey,
  type ApiKeyScope,
  type FoundryApiKeyRecord,
} from '../lib/apiKeysClient';
import { isCoachingFeaturesAvailable, isPtWorkspaceAvailable } from '../lib/featureFlags';
import { getNativeHealthPlatformInfo } from '../lib/nativeHealthBridge';
import {
  formatRecoverySummaryBadge,
  WEARABLE_PROVIDER_META,
} from '../lib/wearablesClient';
import {
  CLOUD_WEARABLE_PROVIDERS,
  DEFAULT_ALL_WEARABLE_STATUSES,
  type AllWearableStatuses,
  type CloudWearableProvider,
} from '../types/wearables';
import { downloadFile, toLocalDateString, workoutsToCsv } from '../lib/format';
import { signInWithGoogle } from '../lib/googleAuth';
import {
  DESKTOP_LINEUP_MEDIA_QUERY,
  LINEUP_SWIPE_OPTIONS,
  resolveLineupSwipeConfig,
  shouldUseDesktopLineupButtons,
} from '../lib/lineupSwipe';
import {
  requestExactAlarmPermission,
  requestNotificationPermission,
  sendTestLockScreenNotification,
  syncNativeNotificationPermission,
  useNotificationStatus,
} from '../lib/notifications';
import {
  PROGRESS_STAT_META,
  PROGRESS_STAT_ORDER,
  resolveProgressStatCards,
} from '../lib/progressStats';
import { getSupabaseClient } from '../lib/supabase';
import { isSupabaseConfigured } from '../lib/supabaseConfig';
import type { SyncStatus } from '../lib/sync';
import type { CoachAthleteLink } from '../types/coach';
import type {
  GarminStatus,
  IntervalsStatus,
  PlannedWorkout,
  TempoHqLinkStatus,
} from '../types/running';
import type {
  EquipmentKey,
  ExerciseDef,
  ExercisePreference,
  LineupSwipeAction,
  PhysicalTherapyConfig,
  ProgressStatId,
  PtBodyRegion,
  PtExercisePrescription,
  SavedGymProfileId,
  SplitId,
  StartingWeightBaselines,
  StravaRunSummary,
  StravaStatus,
  Units,
  UserSettings,
  WeeklyDigestPreferences,
  Workout,
} from '../types/workout';
import { CustomExerciseModal } from '../components/CustomExerciseModal';
import { GymProfileIcon } from '../components/GymProfileIcon';
import { StartingWeightEstimatorForm } from '../components/StartingWeightEstimatorForm';
import { WeeklyDigestPreviewModal } from '../components/WeeklyDigestPreviewModal';

interface Props {
  settings: UserSettings;
  workouts: Workout[];
  plannedWorkouts?: PlannedWorkout[];
  preferences?: Record<string, ExercisePreference>;
  customExercises: ExerciseDef[];
  userEmail: string | null;
  syncStatus: SyncStatus;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  entitlementAccess?: EntitlementAccess;
  onRestoreCloudSnapshot?: (snapshot: CloudSnapshotPayload) => void;
  stravaStatus: StravaStatus;
  stravaRunsCount: number;
  stravaRuns?: StravaRunSummary[];
  intervalsStatus: IntervalsStatus;
  garminStatus: GarminStatus;
  wearableStatuses?: AllWearableStatuses;
  tempoHqStatus?: TempoHqLinkStatus;
  athleteCoachLinks: CoachAthleteLink[];
  passwordRecoveryMode: boolean;
  onDismissPasswordRecovery: () => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSelectGymPreset: (preset: SavedGymProfileId) => void;
  onToggleEquipment: (key: EquipmentKey) => void;
  onToggleEquipmentCategory: (keys: EquipmentKey[], enable: boolean) => void;
  onResetGymProfile: (profile: SavedGymProfileId) => void;
  onSaveCustomExercise: (exercise: ExerciseDef) => void;
  onDeleteCustomExercise: (exerciseId: string) => void;
  onTriggerSync: () => void;
  onRefreshCoachLinks: () => Promise<void>;
  coachingFeatureAvailable?: boolean;
  ptFeatureAvailable?: boolean;
  onOpenCoachWorkspace: () => void;
  onOpenPtWorkspace?: () => void;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  onConnectStrava: () => Promise<void>;
  onDisconnectStrava: () => Promise<void>;
  onRefreshStravaRuns: () => Promise<void>;
  onConnectIntervals: (apiKey: string, athleteId?: string) => Promise<void>;
  onDisconnectIntervals: () => Promise<void>;
  onConnectGarmin: () => Promise<void>;
  onDisconnectGarmin: () => Promise<void>;
  onSyncGarminWindow?: () => Promise<void>;
  onConnectWearable?: (provider: CloudWearableProvider) => Promise<void>;
  onSyncWearable?: (provider: CloudWearableProvider) => Promise<void>;
  onDisconnectWearable?: (provider: CloudWearableProvider) => Promise<void>;
  onToggleNativeHealthSync?: (enable: boolean) => Promise<void>;
  onSyncNativeRecovery?: () => Promise<void>;
  onSyncTempoHq?: () => Promise<void>;
  onDisconnectTempoHq?: (removeFuturePlanned: boolean) => Promise<void>;
  onToggleLockScreenNotifications: () => Promise<void>;
  onRequestPhoneNotifications?: () => Promise<void>;
  upcomingReminderCount?: number;
  onOpenWhatsNew: () => void;
  onOpenInstallPhone?: () => void;
  onOpenBilling?: () => void;
  onApplyStartingWeights: (baselines: StartingWeightBaselines | null, units?: Units) => void;
  onOpenPtInTrain?: (openSchedule?: boolean) => void;
  requestedSection?: DesktopSettingsSectionId | null;
  onConsumeRequestedSection?: () => void;
  demoMode?: boolean;
  onEnterDemoMode?: () => void;
  onExitDemoMode?: () => void;
}

type SettingsCategory = 'all' | 'preferences' | 'training' | 'integrations';

export type DesktopSettingsSectionId =
  | 'display_dashboard'
  | 'workout_experience'
  | 'training_split'
  | 'physical_therapy'
  | 'equipment'
  | 'protocol'
  | 'custom_exercises'
  | 'runner'
  | 'wearables'
  | 'strava'
  | 'developer_api'
  | 'coach'
  | 'cloud'
  | 'all';

const CATEGORY_TABS: Array<{ id: SettingsCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'preferences', label: 'Preferences' },
  { id: 'training', label: 'Training' },
  { id: 'integrations', label: 'Integrations' },
];

const SPLIT_ORDER: SplitId[] = [
  'ppl',
  'runner',
  'torso_limbs',
  'upper_lower',
  'full_body',
  'custom',
];

function SettingsCard({
  title,
  subtitle,
  icon,
  badge,
  rightAction,
  wrapperClassName,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  rightAction?: ReactNode;
  wrapperClassName?: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 lg:p-6 space-y-3 lg:space-y-5 ${
        wrapperClassName ?? ''
      }`}
    >
      <div className="flex items-center justify-between gap-3 lg:pb-4 lg:border-b lg:border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left lg:cursor-default"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {icon}
              <h3 className="text-sm lg:text-lg font-bold truncate">{title}</h3>
              {badge}
            </div>
            {subtitle && (
              <p
                className={`text-[11px] lg:text-xs text-[var(--text-muted)] truncate mt-0.5 ${
                  isOpen ? 'hidden lg:block' : 'block'
                }`}
              >
                {subtitle}
              </p>
            )}
          </div>
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-[var(--text-muted)] shrink-0 lg:hidden" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--text-muted)] shrink-0 lg:hidden" />
          )}
        </button>
        {rightAction && <div className="shrink-0">{rightAction}</div>}
      </div>
      <div className={isOpen ? 'space-y-3 lg:space-y-4' : 'hidden lg:block lg:space-y-4'}>
        {children}
      </div>
    </section>
  );
}

export function SettingsView({
  settings,
  workouts,
  plannedWorkouts = [],
  preferences = {},
  customExercises,
  userEmail,
  syncStatus,
  pendingSyncCount,
  lastSyncedAt,
  entitlementAccess,
  onRestoreCloudSnapshot,
  stravaStatus,
  stravaRunsCount,
  stravaRuns = [],
  intervalsStatus,
  garminStatus,
  wearableStatuses = DEFAULT_ALL_WEARABLE_STATUSES,
  tempoHqStatus,
  athleteCoachLinks,
  passwordRecoveryMode,
  onDismissPasswordRecovery,
  onUpdateSettings,
  onSelectGymPreset,
  onToggleEquipment,
  onToggleEquipmentCategory,
  onResetGymProfile,
  onSaveCustomExercise,
  onDeleteCustomExercise,
  onTriggerSync,
  onRefreshCoachLinks,
  coachingFeatureAvailable = isCoachingFeaturesAvailable(),
  ptFeatureAvailable = isPtWorkspaceAvailable(),
  onOpenCoachWorkspace,
  onOpenPtWorkspace,
  onSignOut,
  onDeleteAccount,
  onConnectStrava,
  onDisconnectStrava,
  onRefreshStravaRuns,
  onConnectIntervals,
  onDisconnectIntervals,
  onConnectGarmin,
  onDisconnectGarmin,
  onSyncGarminWindow,
  onConnectWearable,
  onSyncWearable,
  onDisconnectWearable,
  onToggleNativeHealthSync,
  onSyncNativeRecovery,
  onSyncTempoHq,
  onDisconnectTempoHq,
  onToggleLockScreenNotifications,
  onRequestPhoneNotifications,
  upcomingReminderCount = 0,
  onOpenWhatsNew,
  onOpenInstallPhone,
  onOpenBilling,
  onApplyStartingWeights,
  onOpenPtInTrain,
  requestedSection,
  onConsumeRequestedSection,
  demoMode = false,
  onEnterDemoMode,
  onExitDemoMode,
}: Props) {
  const {
    supported: notifSupported,
    permission: notifPermission,
    exactAlarm: exactAlarmPermission,
    platform: notifPlatform,
  } = useNotificationStatus();
  const [testNotifStatus, setTestNotifStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);

  useEffect(() => {
    if (notifPlatform !== 'web') {
      void syncNativeNotificationPermission();
    }
  }, [notifPlatform]);
  const swipeConfig = resolveLineupSwipeConfig(settings);
  const selectedStatIds = resolveProgressStatCards(settings.progressStatCards);

  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('all');
  const [desktopSection, setDesktopSection] = useState<DesktopSettingsSectionId>(
    passwordRecoveryMode ? 'cloud' : 'display_dashboard'
  );
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    physical_therapy: true,
    equipment: true,
    protocol: true,
    custom_exercises: true,
    runner: true,
    wearables: true,
    strava: true,
    developer_api: true,
    coach: true,
    cloud: true,
  });
  const [showPtExerciseLibrary, setShowPtExerciseLibrary] = useState(false);
  const [ptLibraryRegionFilter, setPtLibraryRegionFilter] = useState<PtBodyRegion | 'all'>('all');
  const [openEquipCategories, setOpenEquipCategories] = useState<Record<string, boolean>>({});

  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [stravaBusy, setStravaBusy] = useState(false);
  const [stravaErr, setStravaErr] = useState<string | null>(null);
  const [editingCustomEx, setEditingCustomEx] = useState<ExerciseDef | null | 'new'>(null);
  const [showEstimator, setShowEstimator] = useState(false);
  useBackHandler(() => setShowEstimator(false), showEstimator);
  const [confirmDeleteAcct, setConfirmDeleteAcct] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [athleteDisplayName, setAthleteDisplayName] = useState('');
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachFeedback, setCoachFeedback] = useState<string | null>(null);
  const [imageCacheNotice, setImageCacheNotice] = useState<string | null>(null);
  const [intervalsApiKeyInput, setIntervalsApiKeyInput] = useState('');
  const [intervalsAthleteIdInput, setIntervalsAthleteIdInput] = useState('');
  const [intervalsBusy, setIntervalsBusy] = useState(false);
  const [intervalsFeedback, setIntervalsFeedback] = useState<string | null>(null);
  const [garminBusy, setGarminBusy] = useState(false);
  const [garminFeedback, setGarminFeedback] = useState<string | null>(null);
  const [wearableBusyId, setWearableBusyId] = useState<string | null>(null);
  const [wearableFeedback, setWearableFeedback] = useState<{
    provider: string;
    text: string;
  } | null>(null);
  const nativeHealthInfo = getNativeHealthPlatformInfo();
  const [tempoHqBusy, setTempoHqBusy] = useState(false);
  const [tempoHqFeedback, setTempoHqFeedback] = useState<string | null>(null);
  const [showDigestPreview, setShowDigestPreview] = useState(false);
  const [digestSending, setDigestSending] = useState(false);
  const [wrappedSending, setWrappedSending] = useState(false);
  const [digestFeedback, setDigestFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [emailServiceConfigured, setEmailServiceConfigured] = useState<boolean | null>(null);
  const [snapshots, setSnapshots] = useState<CloudSnapshotSummary[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [snapshotFeedback, setSnapshotFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmRestoreSnapshotId, setConfirmRestoreSnapshotId] = useState<string | null>(null);
  const [calendarFeed, setCalendarFeed] = useState<CalendarFeedInfo | null>(null);
  const [calendarFeedLoading, setCalendarFeedLoading] = useState(false);
  const [calendarFeedCopied, setCalendarFeedCopied] = useState(false);
  const [calendarFeedError, setCalendarFeedError] = useState<string | null>(null);
  const [apiKeys, setApiKeys] = useState<FoundryApiKeyRecord[]>([]);
  const [apiKeysLoading, setApiKeysLoading] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScope, setNewKeyScope] = useState<ApiKeyScope>('read');
  const [newKeyPlaintext, setNewKeyPlaintext] = useState<string | null>(null);
  const [apiKeyBusy, setApiKeyBusy] = useState(false);
  const [apiKeyFeedback, setApiKeyFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);
  const [useDesktopActions, setUseDesktopActions] = useState<boolean>(() =>
    shouldUseDesktopLineupButtons()
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(DESKTOP_LINEUP_MEDIA_QUERY);
    const update = () => setUseDesktopActions(shouldUseDesktopLineupButtons());
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  const weeklyDigestPrefs: WeeklyDigestPreferences =
    settings.weeklyDigest ?? DEFAULT_WEEKLY_DIGEST_PREFS();

  const timezoneOptions = COMMON_TIMEZONES.includes(weeklyDigestPrefs.timezone)
    ? COMMON_TIMEZONES
    : [weeklyDigestPrefs.timezone, ...COMMON_TIMEZONES];

  useEffect(() => {
    if (!userEmail) {
      setEmailServiceConfigured(null);
      setSnapshots([]);
      setCalendarFeed(null);
      setApiKeys([]);
      return;
    }
    fetchEmailDigestStatus().then((res) => {
      setEmailServiceConfigured(res.configured);
      if (res.preferences && !settings.weeklyDigest) {
        onUpdateSettings({ weeklyDigest: res.preferences });
      }
    });

    let cancelled = false;
    const sb = getSupabaseClient();
    if (sb) {
      void sb.auth.getUser().then(({ data }) => {
        const uid = data.user?.id;
        if (!uid || cancelled) return;
        void listCloudSnapshots(uid)
          .then((list) => {
            if (!cancelled) setSnapshots(list);
          })
          .catch(() => {});
      });
    }

    setCalendarFeedLoading(true);
    void fetchCalendarFeedInfo().then((res) => {
      if (cancelled) return;
      if (res.data) {
        setCalendarFeed(res.data);
        setCalendarFeedError(null);
      } else if (res.error) {
        setCalendarFeedError(res.error);
      }
      setCalendarFeedLoading(false);
    });

    setApiKeysLoading(true);
    void listApiKeys().then((res) => {
      if (cancelled) return;
      setApiKeys(res.keys);
      setApiKeysLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [userEmail]);

  const updateWeeklyDigest = (patch: Partial<WeeklyDigestPreferences>) => {
    const next: WeeklyDigestPreferences = {
      ...weeklyDigestPrefs,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    onUpdateSettings({ weeklyDigest: next });
    if (userEmail && !demoMode) {
      saveEmailDigestPreferences(next).then((res) => {
        if (!res.ok && res.error) {
          setDigestFeedback({ ok: false, text: res.error });
        } else if (patch.enabled !== undefined) {
          setDigestFeedback({
            ok: true,
            text: next.enabled
              ? `Weekly progress email scheduled for ${formatDigestScheduleLabel(next)}.`
              : 'Weekly progress email turned off.',
          });
        }
      });
    }
  };

  const isSectionOpen = (id: string, forceOpen = false): boolean => {
    if (forceOpen) return true;
    return !collapsedSections[id];
  };

  useEffect(() => {
    if (!stravaBusy) return;
    const onFocus = () => {
      if (!stravaStatus.connected) {
        setStravaBusy(false);
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [stravaBusy, stravaStatus.connected]);

  const toggleSection = (id: string) => {
    setCollapsedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const selectCategory = (cat: SettingsCategory) => {
    setActiveCategory(cat);
    if (cat === 'training') {
      setCollapsedSections((prev) => ({
        ...prev,
        split: false,
        equipment: false,
        protocol: false,
        custom_exercises: false,
      }));
    } else if (cat === 'integrations') {
      setCollapsedSections((prev) => ({
        ...prev,
        runner: false,
        strava: false,
        coach: false,
        cloud: false,
      }));
    } else if (cat === 'preferences') {
      setCollapsedSections((prev) => ({
        ...prev,
        display_dashboard: false,
        workout_experience: false,
      }));
    }
  };

  const handleToggleStatCard = (statId: ProgressStatId) => {
    if (selectedStatIds.includes(statId)) {
      if (selectedStatIds.length <= 1) return;
      const replacement = PROGRESS_STAT_ORDER.find((id) => !selectedStatIds.includes(id));
      if (!replacement) return;
      onUpdateSettings({
        progressStatCards: selectedStatIds.map((id) => (id === statId ? replacement : id)),
      });
      return;
    }
    onUpdateSettings({ progressStatCards: [...selectedStatIds.slice(1), statId] });
  };

  const enduranceEnabled = hasEnduranceFeatures(settings);
  const enduranceModeLabel =
    settings.runnerFeaturesEnabled && settings.cyclingFeaturesEnabled
      ? 'Running & Cycling'
      : settings.runnerFeaturesEnabled
      ? 'Running'
      : settings.cyclingFeaturesEnabled
      ? 'Cycling'
      : 'Off';

  const handleToggleRunnerFeatures = (enabled: boolean) => {
    if (enabled) {
      onUpdateSettings({ runnerFeaturesEnabled: true });
      if (stravaStatus.connected) {
        void onRefreshStravaRuns().catch(() => {});
      }
      return;
    }

    const patch: Partial<UserSettings> = { runnerFeaturesEnabled: false };
    if (settings.trainingModifier === 'pre_long_run' && !settings.cyclingFeaturesEnabled) {
      patch.trainingModifier = 'normal';
    }
    if (settings.activeSplit === 'runner') {
      patch.activeSplit = 'ppl';
      patch.liftsPerWorkout = SPLITS.ppl.defaultLifts;
    }
    onUpdateSettings(patch);
  };

  const handleToggleCyclingFeatures = (enabled: boolean) => {
    if (enabled) {
      onUpdateSettings({ cyclingFeaturesEnabled: true });
      if (stravaStatus.connected) {
        void onRefreshStravaRuns().catch(() => {});
      }
      return;
    }

    const patch: Partial<UserSettings> = { cyclingFeaturesEnabled: false };
    if (settings.trainingModifier === 'pre_long_run' && !settings.runnerFeaturesEnabled) {
      patch.trainingModifier = 'normal';
    }
    onUpdateSettings(patch);
  };

  const visibleSplits = settings.runnerFeaturesEnabled
    ? SPLIT_ORDER
    : SPLIT_ORDER.filter((id) => id !== 'runner');

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabaseClient();
    if (!sb) {
      setAuthMessage('Supabase environment keys are not configured.');
      return;
    }
    setAuthBusy(true);
    setAuthMessage(null);

    try {
      if (authMode === 'reset') {
        const redirectTo = `${getCanonicalAppOrigin()}/`;
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
        if (error) throw error;
        setAuthMessage(
          'Password reset email sent! Open the link on this device to set a new password.'
        );
      } else if (authMode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password });
        if (error) throw error;
        if (data.session) {
          setAuthMessage('Account created and signed in!');
        } else {
          setAuthMessage('Check your email to confirm your account, then sign in.');
        }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        setPassword('');
        setAuthMessage('Signed in and syncing...');
      }
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    setAuthMessage(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Google sign-in failed');
      setGoogleBusy(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabaseClient();
    if (!sb) return;
    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setAuthMessage('Password updated!');
      onDismissPasswordRecovery();
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setAuthBusy(false);
    }
  };

  const showPrefs = activeCategory === 'all' || activeCategory === 'preferences';
  const showTraining = activeCategory === 'all' || activeCategory === 'training';
  const showIntegrations = activeCategory === 'all' || activeCategory === 'integrations';

  useEffect(() => {
    if (passwordRecoveryMode) {
      setDesktopSection('cloud');
    }
  }, [passwordRecoveryMode]);

  useEffect(() => {
    if (!requestedSection) return;
    setDesktopSection(requestedSection);
    if (requestedSection === 'physical_therapy') {
      setActiveCategory('training');
      setCollapsedSections((prev) => ({ ...prev, physical_therapy: false }));
    }
    onConsumeRequestedSection?.();
  }, [requestedSection, onConsumeRequestedSection]);

  const ptExercises = EXERCISES.filter((ex) => ex.movementPattern === 'physical_therapy');
  const allExerciseMap = buildExerciseMap(customExercises);
  const ptConfig: PhysicalTherapyConfig | null = settings.physicalTherapy ?? null;
  const ptEnabled = Boolean(ptConfig?.enabled);
  const ptProgress = ptEnabled && ptConfig ? computePtProgress(ptConfig, workouts) : null;

  const updatePtConfig = (patch: Partial<PhysicalTherapyConfig>) => {
    const base =
      settings.physicalTherapy ??
      createDefaultPhysicalTherapyConfig(toLocalDateString(new Date()));
    const nextFreq =
      patch.sessionsPerWeek !== undefined
        ? clampPtFrequency(patch.sessionsPerWeek)
        : base.sessionsPerWeek;
    const nextDur =
      patch.durationWeeks !== undefined
        ? clampPtDurationWeeks(patch.durationWeeks)
        : base.durationWeeks;
    onUpdateSettings({
      physicalTherapy: {
        ...base,
        ...patch,
        sessionsPerWeek: nextFreq,
        durationWeeks: nextDur,
        updatedAt: new Date().toISOString(),
      },
    });
  };

  const handleTogglePtEnabled = (enabled: boolean) => {
    if (!enabled) {
      if (settings.physicalTherapy) {
        onUpdateSettings({
          physicalTherapy: {
            ...settings.physicalTherapy,
            enabled: false,
            updatedAt: new Date().toISOString(),
          },
        });
      }
      return;
    }
    if (settings.physicalTherapy) {
      onUpdateSettings({
        physicalTherapy: {
          ...settings.physicalTherapy,
          enabled: true,
          updatedAt: new Date().toISOString(),
        },
      });
    } else {
      onUpdateSettings({
        physicalTherapy: createDefaultPhysicalTherapyConfig(
          toLocalDateString(new Date()),
          'knee'
        ),
      });
    }
  };

  const handleApplyPtRegionPreset = (region: PtBodyRegion) => {
    const preset = PT_REGION_PRESETS[region];
    if (!preset) return;
    updatePtConfig({
      enabled: true,
      focusRegion: region,
      programName: preset.defaultProgramName,
      exercises: preset.defaultExercises.map((e) => ({ ...e })),
    });
  };

  const handleUpdatePtPrescription = (
    exerciseId: string,
    patch: Partial<PtExercisePrescription>
  ) => {
    if (!ptConfig) return;
    onUpdateSettings({
      physicalTherapy: {
        ...ptConfig,
        exercises: ptConfig.exercises.map((item) =>
          item.exerciseId === exerciseId ? { ...item, ...patch } : item
        ),
        updatedAt: new Date().toISOString(),
      },
    });
  };

  const handleTogglePtExerciseInPlan = (ex: ExerciseDef) => {
    const base =
      settings.physicalTherapy ??
      createDefaultPhysicalTherapyConfig(toLocalDateString(new Date()));
    const exists = base.exercises.some((e) => e.exerciseId === ex.id);
    const nextExercises = exists
      ? base.exercises.filter((e) => e.exerciseId !== ex.id)
      : [
          ...base.exercises,
          {
            exerciseId: ex.id,
            sets: 3,
            reps: ex.id === 'pt_wall_sit_iso' ? 30 : 12,
            restSec: 30,
          },
        ];
    updatePtConfig({ enabled: true, exercises: nextExercises });
  };

  const getCardWrapperClass = (
    mobileVisible: boolean,
    id: Exclude<DesktopSettingsSectionId, 'all'>
  ): string => {
    const mobileClass = mobileVisible ? 'block' : 'hidden';
    const desktopClass =
      desktopSection === 'all' || desktopSection === id ? 'lg:block' : 'lg:hidden';
    return `${mobileClass} ${desktopClass}`;
  };

  const desktopNavGroups: Array<{
    group: string;
    items: Array<{ id: Exclude<DesktopSettingsSectionId, 'all'>; label: string; icon: ReactNode }>;
  }> = [
    {
      group: 'General',
      items: [
        {
          id: 'display_dashboard',
          label: 'Display & Dashboard',
          icon: <SlidersHorizontal className="h-4 w-4 shrink-0" />,
        },
        {
          id: 'workout_experience',
          label: 'Workout & Emails',
          icon: <Mail className="h-4 w-4 shrink-0" />,
        },
      ],
    },
    {
      group: 'Training',
      items: [
        {
          id: 'training_split',
          label: 'Training Split',
          icon: <Dumbbell className="h-4 w-4 shrink-0" />,
        },
        {
          id: 'physical_therapy',
          label: 'Physical Therapy',
          icon: <HeartPulse className="h-4 w-4 shrink-0" />,
        },
        {
          id: 'equipment',
          label: 'Gym Equipment',
          icon: <Wrench className="h-4 w-4 shrink-0" />,
        },
        {
          id: 'protocol',
          label: 'Protocol Targets',
          icon: <Calculator className="h-4 w-4 shrink-0" />,
        },
        {
          id: 'custom_exercises',
          label: 'Custom Exercises',
          icon: <Plus className="h-4 w-4 shrink-0" />,
        },
      ],
    },
    {
      group: 'Integrations',
      items: [
        {
          id: 'runner',
          label: 'Runner & Watch Sync',
          icon: <Watch className="h-4 w-4 shrink-0" />,
        },
        {
          id: 'wearables',
          label: 'Watches & Wearables',
          icon: <HeartPulse className="h-4 w-4 shrink-0" />,
        },
        {
          id: 'strava',
          label: 'Strava',
          icon: <Activity className="h-4 w-4 shrink-0" />,
        },
        ...(coachingFeatureAvailable || ptFeatureAvailable || athleteCoachLinks.length > 0
          ? [
              {
                id: 'coach' as const,
                label: 'Practitioners & Teams',
                icon: <Users className="h-4 w-4 shrink-0" />,
              },
            ]
          : []),
        {
          id: 'developer_api',
          label: 'Developer API & MCP',
          icon: <Terminal className="h-4 w-4 shrink-0" />,
        },
      ],
    },
    {
      group: 'Account',
      items: [
        {
          id: 'cloud',
          label: 'Cloud Sync & Billing',
          icon: <Cloud className="h-4 w-4 shrink-0" />,
        },
      ],
    },
  ];

  return (
    <div className="space-y-5 pb-28">
      <div className="lg:border-b lg:border-[var(--border-subtle)] lg:pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-xl lg:text-2xl font-extrabold tracking-tight">
            Settings &amp; Account
          </h2>
          <p className="text-xs lg:text-sm text-[var(--text-secondary)]">
            Manage display, workouts, weekly email recaps, gear profiles, watch sync, and billing.
          </p>
        </div>
        {desktopSection !== 'all' && (
          <button
            type="button"
            onClick={() => setDesktopSection('all')}
            className="hidden lg:inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Show All Sections
          </button>
        )}
      </div>

      {/* Mobile-Only Category Filter Pills */}
      <div className="flex lg:hidden gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {CATEGORY_TABS.map((tab) => {
          const active = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectCategory(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 border transition ${
                active
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                  : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 lg:items-start">
        {/* Desktop Website Sidebar Navigation */}
        <aside
          aria-label="Settings sections"
          className="hidden lg:block lg:sticky lg:top-6 space-y-5"
        >
          {desktopNavGroups.map((grp) => (
            <div key={grp.group} className="space-y-1">
              <div className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                {grp.group}
              </div>
              {grp.items.map((item) => {
                const isActive = desktopSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDesktopSection(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs transition ${
                      isActive
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] font-semibold'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}

          <div className="pt-3 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setDesktopSection('all')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs transition ${
                desktopSection === 'all'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] font-semibold'
              }`}
            >
              <LayoutGrid className="h-4 w-4 shrink-0" />
              <span>All Settings</span>
            </button>
          </div>
        </aside>

        <div className="space-y-4 min-w-0">
      {/* ================= PREFERENCES & QOL (TOP) ================= */}
      <div
        className={`${showPrefs ? 'space-y-3' : 'hidden'} ${
          desktopSection === 'all' ||
          desktopSection === 'display_dashboard' ||
          desktopSection === 'workout_experience'
            ? 'lg:block lg:space-y-4'
            : 'lg:hidden'
        }`}
      >
        {activeCategory === 'all' && (
          <div className="lg:hidden text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-1">
            Preferences &amp; Quality of Life
          </div>
        )}

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showPrefs, 'display_dashboard')}
            title="Display & Dashboard"
            subtitle={`${settings.theme === 'dark' ? 'Dark' : 'Light'} · ${settings.units.toUpperCase()} · Goal ${
              settings.weeklySessionGoal ?? 3
            }/wk`}
            icon={<SlidersHorizontal className="h-4 w-4 text-[var(--accent)]" />}
            isOpen={isSectionOpen('display_dashboard')}
            onToggle={() => toggleSection('display_dashboard')}
          >
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
                }
                className="h-11 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold flex items-center justify-center gap-2"
              >
                {settings.theme === 'dark' ? (
                  <>
                    <Moon className="h-4 w-4 text-[var(--accent)]" />
                    Dark Gym Mode
                  </>
                ) : (
                  <>
                    <Sun className="h-4 w-4 text-[var(--amber)]" />
                    Light Mode
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    units: settings.units === 'lbs' ? 'kg' : 'lbs',
                    barbellWeight: settings.units === 'lbs' ? 20 : 45,
                    maxDumbbellWeight: settings.units === 'lbs' ? 36 : 80,
                  })
                }
                className="h-11 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold tabular-nums"
              >
                Units: {settings.units.toUpperCase()} ({settings.units === 'lbs' ? '45lb' : '20kg'}{' '}
                bar)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)] block">
                  Weekly Goal (sessions)
                </span>
                <select
                  value={settings.weeklySessionGoal ?? 3}
                  onChange={(e) =>
                    onUpdateSettings({ weeklySessionGoal: Number(e.target.value) || 3 })
                  }
                  className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                >
                  {[2, 3, 4, 5, 6, 7].map((goal) => (
                    <option key={goal} value={goal}>
                      {goal} / week
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)] block">
                  Train Readiness Default
                </span>
                <select
                  value={settings.defaultReadinessView ?? 'bars'}
                  onChange={(e) =>
                    onUpdateSettings({
                      defaultReadinessView: e.target.value as 'bars' | 'map',
                    })
                  }
                  className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                >
                  <option value="bars">Muscle Bars</option>
                  <option value="map">Muscle Map</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)] block">
                  Consistency Grid
                </span>
                <select
                  value={settings.defaultConsistencyWeeks ?? 8}
                  onChange={(e) =>
                    onUpdateSettings({
                      defaultConsistencyWeeks: Number(e.target.value) === 16 ? 16 : 8,
                    })
                  }
                  className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                >
                  <option value={8}>Recent 8 Weeks</option>
                  <option value={16}>All 16 Weeks</option>
                </select>
              </label>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)] text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Progress Dashboard Cards (pick 3)</span>
                <span className="text-[11px] text-[var(--text-muted)]">3 active</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PROGRESS_STAT_ORDER.map((id) => {
                  const active = selectedStatIds.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleToggleStatCard(id)}
                      className={`px-2.5 py-1 rounded-lg font-semibold border transition ${
                        active
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {PROGRESS_STAT_META[id].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    `foundry-backup-${toLocalDateString()}.json`,
                    JSON.stringify(
                      { settings, workouts, plannedWorkouts, preferences, customExercises },
                      null,
                      2
                    ),
                    'application/json'
                  )
                }
                className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    `foundry-workouts-${toLocalDateString()}.csv`,
                    workoutsToCsv(workouts, customExercises),
                    'text/csv'
                  )
                }
                className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenWhatsNew}
              className="w-full h-9 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold flex items-center justify-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              What&apos;s New (v{LATEST_RELEASE.version})
            </button>

            {(demoMode ? onExitDemoMode : onEnterDemoMode) && (
              <button
                type="button"
                onClick={demoMode ? onExitDemoMode : onEnterDemoMode}
                className={`w-full h-9 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                  demoMode
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {demoMode ? 'Exit Interactive Demo' : 'Launch Interactive Demo'}
              </button>
            )}

            <div className="grid grid-cols-3 gap-2">
              {isNativePlatform() ? (
                <>
                  <button
                    type="button"
                    onClick={() => setLegalDoc('privacy')}
                    className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0" />
                    <span>Privacy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalDoc('terms')}
                    className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
                    <span>Terms</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalDoc('support')}
                    className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    <span>Support</span>
                  </button>
                </>
              ) : (
                <>
                  <a
                    href="./privacy.html"
                    target="_blank"
                    rel="noreferrer"
                    className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0" />
                    <span>Privacy</span>
                  </a>
                  <a
                    href="./terms.html"
                    target="_blank"
                    rel="noreferrer"
                    className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
                    <span>Terms</span>
                  </a>
                  <a
                    href="./support.html"
                    target="_blank"
                    rel="noreferrer"
                    className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    <span>Support</span>
                  </a>
                </>
              )}
            </div>
            <p className="text-[11px] text-center text-[var(--text-muted)] pt-1">
              {COPYRIGHT_NOTICE}
            </p>
          </SettingsCard>

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showPrefs, 'workout_experience')}
            title="Workout Experience & Swipes"
            subtitle="Auto-minimize lifts, rest timer, awake screen & swipe controls"
            isOpen={isSectionOpen('workout_experience')}
            onToggle={() => toggleSection('workout_experience')}
          >
            <div className="space-y-2.5 text-xs">
              <div className="pb-2.5 border-b border-[var(--border-subtle)] space-y-1.5">
                <div>
                  <div className="font-medium">Default workout lineup</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Repeat last week&apos;s lifts with updated targets, or shuffle fresh variations
                  </div>
                </div>
                <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-surface)] p-1 font-semibold">
                  {(
                    [
                      { id: 'shuffle', label: 'Shuffle New' },
                      { id: 'repeat', label: 'Repeat Last' },
                    ] as const
                  ).map((opt) => {
                    const active = (settings.defaultLineupMode ?? 'shuffle') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ defaultLineupMode: opt.id })}
                        className={`h-8 rounded-lg text-xs font-semibold transition ${
                          active
                            ? 'bg-[var(--accent)] text-white'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-medium">Auto-minimize completed lifts</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Collapse finished exercises and focus the next lift during workouts
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoMinimizeCompletedLifts ?? true}
                  onChange={(e) =>
                    onUpdateSettings({ autoMinimizeCompletedLifts: e.target.checked })
                  }
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
              </label>

              <div className="space-y-1.5">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-medium">Exercise form illustrations</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Show minimalist pose diagrams in lineup, active workouts, swap picker, and lift details. Turning off hides all diagrams and removes cached images from this device.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showExerciseImages ?? true}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onUpdateSettings({ showExerciseImages: checked });
                      if (!checked) {
                        void clearCachedExerciseImages().then((removed) =>
                          setImageCacheNotice(
                            removed > 0
                              ? `Illustrations turned off and ${removed} cached image${
                                  removed === 1 ? '' : 's'
                                } removed from this device.`
                              : 'Illustrations turned off and local image cache cleared.'
                          )
                        );
                      } else {
                        setImageCacheNotice(null);
                      }
                    }}
                    className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                  />
                </label>
                {(settings.showExerciseImages ?? true) ? (
                  <button
                    type="button"
                    onClick={() => {
                      void clearCachedExerciseImages().then((removed) =>
                        setImageCacheNotice(
                          removed > 0
                            ? `Removed ${removed} cached illustration${
                                removed === 1 ? '' : 's'
                              } from this device.`
                            : 'No cached illustrations on this device.'
                        )
                      );
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Remove cached images
                  </button>
                ) : (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {imageCacheNotice ??
                      'Exercise illustrations are hidden and removed from local cache.'}
                  </div>
                )}
                {(settings.showExerciseImages ?? true) && imageCacheNotice && (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {imageCacheNotice}
                  </div>
                )}
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-medium">Auto-start rest timer on set check</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Automatically start countdown when completing working sets
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoStartRestTimer ?? true}
                  onChange={(e) =>
                    onUpdateSettings({ autoStartRestTimer: e.target.checked })
                  }
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span>Keep screen awake during active workouts</span>
                <input
                  type="checkbox"
                  checked={settings.keepScreenAwake}
                  onChange={(e) => onUpdateSettings({ keepScreenAwake: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>

              <div className="space-y-2.5 pt-1">
                {notifPlatform !== 'web' && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                        <Bell className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>Phone Notifications &amp; Alerts</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          notifPermission === 'granted'
                            ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                            : notifPermission === 'denied'
                            ? 'bg-red-500/15 text-red-400'
                            : 'bg-[var(--amber-soft)] text-[var(--amber)]'
                        }`}
                      >
                        {notifPermission === 'granted'
                          ? 'Allowed'
                          : notifPermission === 'denied'
                          ? 'Blocked'
                          : 'Not Enabled'}
                      </span>
                    </div>

                    <div className="text-[11px] text-[var(--text-muted)] leading-snug">
                      {notifPermission === 'granted'
                        ? upcomingReminderCount > 0
                          ? `${upcomingReminderCount} upcoming workout ${
                              upcomingReminderCount === 1 ? 'reminder' : 'reminders'
                            } armed on this phone.`
                          : 'Ready for workout reminders and rest timers. Enable Reminder when scheduling a workout.'
                        : notifPermission === 'denied'
                        ? notifPlatform === 'ios'
                          ? 'Enable notifications in iOS Settings → Foundry → Notifications to receive rest alerts and workout reminders.'
                          : 'Enable notifications in Android Settings → Apps → Foundry → Notifications to receive rest alerts and workout reminders.'
                        : 'Allow Foundry to send rest-timer alerts and scheduled workout reminders to your phone.'}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {notifPermission === 'default' && (
                        <button
                          type="button"
                          disabled={notifBusy}
                          onClick={async () => {
                            setNotifBusy(true);
                            try {
                              if (onRequestPhoneNotifications) {
                                await onRequestPhoneNotifications();
                              } else {
                                await onToggleLockScreenNotifications();
                              }
                            } finally {
                              setNotifBusy(false);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold disabled:opacity-50"
                        >
                          Allow Notifications
                        </button>
                      )}
                      {notifPermission === 'denied' && (
                        <button
                          type="button"
                          disabled={notifBusy}
                          onClick={async () => {
                            setNotifBusy(true);
                            try {
                              await syncNativeNotificationPermission();
                            } finally {
                              setNotifBusy(false);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)] disabled:opacity-50"
                        >
                          Recheck Permission
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <label className="flex items-center justify-between cursor-pointer gap-3">
                  <div>
                    <div>Show timer &amp; workout on lock screen</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {!notifSupported
                        ? 'Not supported on this browser'
                        : notifPermission === 'denied'
                        ? notifPlatform === 'ios'
                          ? 'Blocked in iOS Settings → Foundry → Notifications'
                          : notifPlatform === 'android'
                          ? 'Blocked in Android Settings → Apps → Foundry → Notifications'
                          : 'Blocked in browser site settings — allow Notifications to enable'
                        : notifPlatform === 'ios'
                        ? 'Background rest-complete alert with sound & Apple Watch mirror when locked'
                        : notifPlatform === 'android'
                        ? 'Persistent lock-screen rest countdown (+30s / Skip) & rest-done alert'
                        : 'Persistent rest countdown (+30s / Skip) & rest-done alert'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!notifSupported}
                    checked={settings.lockScreenNotifications && notifPermission === 'granted'}
                    onChange={() => onToggleLockScreenNotifications()}
                    className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                  />
                </label>

                {notifPlatform === 'android' && notifPermission === 'granted' && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        Exact Timer Timing (Android)
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] leading-snug">
                        {exactAlarmPermission === 'granted'
                          ? 'Exact-second delivery enabled for rest & workout alerts.'
                          : 'Approximate timing active — grant Alarms & reminders for exact-second alerts.'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={notifBusy || exactAlarmPermission === 'granted'}
                      onClick={async () => {
                        setNotifBusy(true);
                        try {
                          await requestExactAlarmPermission();
                        } finally {
                          setNotifBusy(false);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 ${
                        exactAlarmPermission === 'granted'
                          ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                          : 'bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--accent)]'
                      }`}
                    >
                      {exactAlarmPermission === 'granted' ? 'Exact Enabled' : 'Enable Exact'}
                    </button>
                  </div>
                )}

                {notifPermission === 'granted' &&
                  (notifPlatform !== 'web' || settings.lockScreenNotifications) && (
                    <div className="space-y-1">
                      <button
                        type="button"
                        disabled={notifBusy}
                        onClick={async () => {
                          setNotifBusy(true);
                          setTestNotifStatus(null);
                          try {
                            const res = await sendTestLockScreenNotification();
                            if (res.ok) {
                              setTestNotifStatus({
                                ok: true,
                                text: 'Test notification sent — check your phone notification tray or lock screen.',
                              });
                            } else if (res.reason === 'denied') {
                              setTestNotifStatus({
                                ok: false,
                                text: 'Notifications are blocked in device/browser settings.',
                              });
                            } else {
                              setTestNotifStatus({
                                ok: false,
                                text: 'Could not send test notification on this device.',
                              });
                            }
                          } finally {
                            setNotifBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--accent)] disabled:opacity-50"
                      >
                        {notifBusy ? 'Sending…' : 'Send Test Notification'}
                      </button>
                      {testNotifStatus && (
                        <div
                          className={`text-[11px] font-medium ${
                            testNotifStatus.ok ? 'text-[var(--emerald)]' : 'text-red-400'
                          }`}
                        >
                          {testNotifStatus.text}
                        </div>
                      )}
                    </div>
                  )}
              </div>

              <label className="flex items-center justify-between cursor-pointer">
                <span>Rest timer audio chime</span>
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
            </div>

            <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)] text-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <Mail className="h-4 w-4 mt-0.5 text-[var(--accent)] shrink-0" />
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold">Weekly Progress Email &amp; Foundry Wrapped</span>
                      {isExternalWebBillingAllowed() && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[var(--blue-soft)] text-[var(--blue)] text-[10px] font-bold">
                          Sync Pass
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isExternalWebBillingAllowed()
                        ? 'Opt-in weekly recaps plus monthly & annual Foundry Wrapped summaries (included with Cloud & Watch Sync Pass).'
                        : 'Opt-in weekly recaps plus monthly & annual Foundry Wrapped summaries when signed in.'}
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={weeklyDigestPrefs.enabled}
                  disabled={Boolean(entitlementAccess?.billingEnforced && !entitlementAccess?.canUseCloudSync)}
                  onChange={(e) => updateWeeklyDigest({ enabled: e.target.checked })}
                  className="h-4 w-4 mt-0.5 accent-[var(--accent)] shrink-0 disabled:opacity-45"
                />
              </div>

              {isExternalWebBillingAllowed() &&
                entitlementAccess?.billingEnforced &&
                !entitlementAccess?.canUseCloudSync &&
                onOpenBilling && (
                <div className="rounded-xl border border-[var(--blue)]/35 bg-[var(--blue-soft)]/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-[var(--text-secondary)]">
                    Cloud email progress digests, Foundry Wrapped &amp; workout email reminders require Cloud &amp; Watch Sync Pass.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenBilling}
                    className="px-2.5 py-1 rounded-lg bg-[var(--blue)] text-white font-bold text-[10px] shrink-0"
                  >
                    Upgrade to Sync Pass
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">Day</span>
                  <select
                    value={weeklyDigestPrefs.dayOfWeek}
                    onChange={(e) => updateWeeklyDigest({ dayOfWeek: Number(e.target.value) })}
                    className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                  >
                    {DAY_OF_WEEK_LABELS.map((day, idx) => (
                      <option key={day} value={idx}>
                        {day}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">Time</span>
                  <select
                    value={weeklyDigestPrefs.hour}
                    onChange={(e) => updateWeeklyDigest({ hour: Number(e.target.value) })}
                    className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                  >
                    {DIGEST_HOUR_OPTIONS.map((opt) => (
                      <option key={opt.hour} value={opt.hour}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">Timezone</span>
                  <select
                    value={weeklyDigestPrefs.timezone}
                    onChange={(e) => updateWeeklyDigest({ timezone: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                  >
                    {timezoneOptions.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-start justify-between gap-3 rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] px-3 py-2.5">
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">
                    Weekly Strength Recap Phone Notification
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Sends a local alert on your chosen day &amp; time with your estimated 1RM % strength gain.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(weeklyDigestPrefs.weeklyRecapNotificationEnabled)}
                  onChange={async (e) => {
                    const nextEnabled = e.target.checked;
                    updateWeeklyDigest({ weeklyRecapNotificationEnabled: nextEnabled });
                    if (nextEnabled) {
                      await requestNotificationPermission();
                    }
                  }}
                  className="h-4 w-4 mt-0.5 accent-[var(--accent)] shrink-0"
                />
              </div>

              <div className="flex flex-wrap gap-3 text-[11px]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={weeklyDigestPrefs.includeLifts}
                    onChange={(e) => updateWeeklyDigest({ includeLifts: e.target.checked })}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>Previous Lifts &amp; PRs</span>
                </label>
                {settings.runnerFeaturesEnabled && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={weeklyDigestPrefs.includeRuns}
                      onChange={(e) => updateWeeklyDigest({ includeRuns: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[var(--accent)]"
                    />
                    <span>Running Summary</span>
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={weeklyDigestPrefs.includeUpcoming}
                    onChange={(e) => updateWeeklyDigest({ includeUpcoming: e.target.checked })}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>Upcoming Scheduled</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(weeklyDigestPrefs.monthlyWrappedEnabled)}
                    disabled={Boolean(entitlementAccess?.billingEnforced && !entitlementAccess?.canUseCloudSync)}
                    onChange={(e) => updateWeeklyDigest({ monthlyWrappedEnabled: e.target.checked })}
                    className="h-3.5 w-3.5 accent-[var(--blue)]"
                  />
                  <span>Monthly Wrapped Email</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(weeklyDigestPrefs.annualWrappedEnabled)}
                    disabled={Boolean(entitlementAccess?.billingEnforced && !entitlementAccess?.canUseCloudSync)}
                    onChange={(e) => updateWeeklyDigest({ annualWrappedEnabled: e.target.checked })}
                    className="h-3.5 w-3.5 accent-[var(--blue)]"
                  />
                  <span>Annual Wrapped Email</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDigestPreview(true)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5"
                >
                  <Eye className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Preview Email
                </button>
                <button
                  type="button"
                  disabled={!userEmail || digestSending || wrappedSending}
                  onClick={async () => {
                    setDigestSending(true);
                    setDigestFeedback(null);
                    const res = await sendTestWeeklyDigestEmail(weeklyDigestPrefs);
                    setDigestFeedback({ ok: res.ok, text: res.message });
                    setDigestSending(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[11px] font-semibold text-[var(--accent)] flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {digestSending ? 'Sending...' : 'Send Test Email'}
                </button>
                <button
                  type="button"
                  disabled={!userEmail || digestSending || wrappedSending}
                  onClick={async () => {
                    setWrappedSending(true);
                    setDigestFeedback(null);
                    const res = await sendTestWrappedEmail('monthly');
                    setDigestFeedback({ ok: res.ok, text: res.message });
                    setWrappedSending(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--blue-soft)] text-[11px] font-semibold text-[var(--blue)] flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {wrappedSending ? 'Sending...' : 'Send Test Monthly Wrapped'}
                </button>
                {!userEmail && (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Sign in below to enable cloud delivery.
                  </span>
                )}
                {userEmail && emailServiceConfigured === false && (
                  <span className="text-[11px] text-[var(--amber)]">
                    Resend email key pending setup (Preview works now).
                  </span>
                )}
              </div>

              {digestFeedback && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] font-medium border ${
                    digestFeedback.ok
                      ? 'bg-[var(--emerald-soft)] border-[var(--emerald)]/40 text-[var(--emerald)]'
                      : 'bg-[var(--amber-soft)] border-[var(--amber)]/40 text-[var(--amber)]'
                  }`}
                >
                  {digestFeedback.text}
                </div>
              )}
            </div>

            {!useDesktopActions && (
              <div className="space-y-2 pt-3 border-t border-[var(--border-subtle)] text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">Today’s Lineup Swipe Actions</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Customize left &amp; right swipes on workout cards in Train
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        lineupSwipeLeftAction: swipeConfig.right,
                        lineupSwipeRightAction: swipeConfig.left,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--accent)] shrink-0"
                  >
                    Flip Directions
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[var(--text-secondary)]">Swipe Left</span>
                    <select
                      value={swipeConfig.left}
                      onChange={(e) =>
                        onUpdateSettings({
                          lineupSwipeLeftAction: e.target.value as LineupSwipeAction,
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                    >
                      {LINEUP_SWIPE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[var(--text-secondary)]">Swipe Right</span>
                    <select
                      value={swipeConfig.right}
                      onChange={(e) =>
                        onUpdateSettings({
                          lineupSwipeRightAction: e.target.value as LineupSwipeAction,
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
                    >
                      {LINEUP_SWIPE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}
          </SettingsCard>
        </div>

      {/* ================= TRAINING PROTOCOL & GEAR ================= */}
      <div
        className={`${showTraining ? 'space-y-3' : 'hidden'} ${
          desktopSection === 'all' ||
          desktopSection === 'training_split' ||
          desktopSection === 'physical_therapy' ||
          desktopSection === 'equipment' ||
          desktopSection === 'protocol' ||
          desktopSection === 'custom_exercises'
            ? 'lg:block lg:space-y-4'
            : 'lg:hidden'
        }`}
      >
        {activeCategory === 'all' && (
          <div className="lg:hidden text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-1 pt-1">
            Training Split, Equipment &amp; Protocol
          </div>
        )}

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showTraining, 'training_split')}
            title="Training Split"
            subtitle={SPLITS[settings.activeSplit].name}
            isOpen={isSectionOpen('split')}
            onToggle={() => toggleSection('split')}
          >
            <div className="space-y-2">
              {visibleSplits.map((id) => {
                const sp = SPLITS[id];
                const active = settings.activeSplit === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        activeSplit: id,
                        liftsPerWorkout: sp.defaultLifts,
                      })
                    }
                    className={`w-full text-left rounded-xl p-3 border transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{sp.name}</span>
                      {active && (
                        <span className="text-[10px] font-bold uppercase text-[var(--accent)]">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">{sp.tagline}</p>
                  </button>
                );
              })}
            </div>
          </SettingsCard>

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showTraining, 'physical_therapy')}
            title="Programmed Physical Therapy (PT)"
            subtitle={
              ptEnabled && ptConfig
                ? `${ptConfig.programName} · ${ptConfig.sessionsPerWeek}×/wk for ${ptConfig.durationWeeks} wks · ${ptConfig.exercises.length} drills`
                : 'Off · Toggle on to track prescribed PT drills next to Mobility'
            }
            icon={<HeartPulse className="h-4 w-4 text-[var(--blue)]" />}
            badge={
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  ptEnabled
                    ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {ptEnabled && ptConfig
                  ? `${ptConfig.sessionsPerWeek}×/wk · ${ptConfig.durationWeeks}w`
                  : 'Off'}
              </span>
            }
            isOpen={isSectionOpen('physical_therapy')}
            onToggle={() => toggleSection('physical_therapy')}
          >
            <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-semibold">Enable Programmed Physical Therapy (PT)</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Adds a dedicated PT workout tab next to Mobility and lets you schedule your
                  prescribed rehab plan.
                </div>
              </div>
              <input
                type="checkbox"
                checked={ptEnabled}
                onChange={(e) => handleTogglePtEnabled(e.target.checked)}
                aria-label="Enable Programmed Physical Therapy"
                className="h-4 w-4 shrink-0 accent-[var(--blue)]"
              />
            </label>

            {ptEnabled && ptConfig && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-4 text-xs">
                {ptProgress && (
                  <div className="rounded-xl bg-[var(--blue-soft)]/50 border border-[var(--blue)]/30 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[var(--blue)]">
                        Week {ptProgress.currentWeek} of {ptProgress.totalWeeks}
                        {ptProgress.isCompleted ? ' · Block Complete' : ''}
                      </span>
                      <span className="font-semibold text-[var(--text-secondary)] tabular-nums">
                        {ptProgress.completedThisWeek}/{ptProgress.sessionsPerWeek} this wk ·{' '}
                        {ptProgress.totalCompleted}/{ptProgress.totalTarget} total (
                        {ptProgress.completionPct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-card)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--blue)] transition-all"
                        style={{ width: `${ptProgress.completionPct}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                      Program Name
                    </label>
                    <input
                      type="text"
                      value={ptConfig.programName}
                      onChange={(e) => updatePtConfig({ programName: e.target.value })}
                      placeholder="e.g. Right Knee Rehab"
                      className="w-full h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={ptConfig.startDate}
                      onChange={(e) => {
                        if (e.target.value) updatePtConfig({ startDate: e.target.value });
                      }}
                      className="w-full h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium tabular-nums"
                    />
                  </div>
                </div>

                {/* Frequency & Duration */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                      Prescribed Frequency ({ptConfig.sessionsPerWeek}× / week)
                    </span>
                    <div className="grid grid-cols-7 gap-1">
                      {[1, 2, 3, 4, 5, 6, 7].map((freq) => (
                        <button
                          key={freq}
                          type="button"
                          onClick={() =>
                            updatePtConfig({
                              sessionsPerWeek: freq,
                              preferredDaysOfWeek: suggestWeekdaysForFrequency(freq),
                            })
                          }
                          className={`h-8 rounded-lg border text-[11px] font-bold transition ${
                            ptConfig.sessionsPerWeek === freq
                              ? 'border-[var(--blue)] bg-[var(--blue)] text-white'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {freq === 7 ? 'Daily' : `${freq}×`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                      Program Length ({ptConfig.durationWeeks} weeks)
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[2, 4, 6, 8, 12].map((wk) => (
                        <button
                          key={wk}
                          type="button"
                          onClick={() => updatePtConfig({ durationWeeks: wk })}
                          className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold transition ${
                            ptConfig.durationWeeks === wk
                              ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {wk}w
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={ptConfig.durationWeeks}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v >= 1) {
                            updatePtConfig({ durationWeeks: v });
                          }
                        }}
                        aria-label="PT duration in weeks"
                        className="w-14 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-center text-[11px] font-bold tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {/* Focus Region Presets */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                    Quick Focus Preset (Replaces Drill List)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {PT_REGION_ORDER.map((region) => {
                      const preset = PT_REGION_PRESETS[region];
                      const active = ptConfig.focusRegion === region;
                      return (
                        <button
                          key={region}
                          type="button"
                          onClick={() => handleApplyPtRegionPreset(region)}
                          className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition ${
                            active
                              ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {preset.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Prescribed Drills */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Prescribed PT Drills ({ptConfig.exercises.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPtExerciseLibrary((prev) => !prev)}
                      className="h-7 px-2.5 rounded-lg bg-[var(--blue-soft)] text-[var(--blue)] text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="h-3 w-3" />
                      {showPtExerciseLibrary ? 'Hide PT Library' : 'Browse PT Exercises'}
                    </button>
                  </div>

                  {ptConfig.exercises.length === 0 ? (
                    <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-center text-[11px] text-[var(--text-muted)]">
                      No PT drills selected yet. Tap &ldquo;Browse PT Exercises&rdquo; or pick a
                      focus preset above.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {ptConfig.exercises.map((item) => {
                        const def = allExerciseMap[item.exerciseId];
                        const pose = getExercisePoseMedia(
                          item.exerciseId,
                          settings.showExerciseImages ?? true
                        );
                        const isHold = item.exerciseId === 'pt_wall_sit_iso';
                        return (
                          <div
                            key={item.exerciseId}
                            className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {pose && (
                                <img
                                  src={pose.src}
                                  alt={pose.alt}
                                  loading="lazy"
                                  className="h-10 w-14 rounded-lg object-cover border border-[var(--border-subtle)] bg-[#F4F6FA] shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold truncate">
                                  {def?.name ?? item.exerciseId}
                                </div>
                                <div className="text-[10px] text-[var(--text-muted)] truncate">
                                  {def?.formCue ?? ''}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <label className="flex items-center gap-1 text-[10px] text-[var(--text-secondary)]">
                                <span>Sets</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={6}
                                  value={item.sets}
                                  onChange={(e) => {
                                    const v = Math.max(1, Math.min(6, Number(e.target.value) || 1));
                                    handleUpdatePtPrescription(item.exerciseId, { sets: v });
                                  }}
                                  aria-label={`Sets for ${def?.name ?? item.exerciseId}`}
                                  className="w-11 h-7 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-center text-[11px] font-bold tabular-nums"
                                />
                              </label>
                              <label className="flex items-center gap-1 text-[10px] text-[var(--text-secondary)]">
                                <span>{isHold ? 'Sec' : 'Reps'}</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={180}
                                  value={item.reps}
                                  onChange={(e) => {
                                    const v = Math.max(
                                      1,
                                      Math.min(180, Number(e.target.value) || 1)
                                    );
                                    handleUpdatePtPrescription(item.exerciseId, { reps: v });
                                  }}
                                  aria-label={`${isHold ? 'Seconds' : 'Reps'} for ${
                                    def?.name ?? item.exerciseId
                                  }`}
                                  className="w-12 h-7 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-center text-[11px] font-bold tabular-nums"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  updatePtConfig({
                                    exercises: ptConfig.exercises.filter(
                                      (e) => e.exerciseId !== item.exerciseId
                                    ),
                                  })
                                }
                                className="h-7 w-7 rounded-lg bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-red-400 flex items-center justify-center"
                                aria-label={`Remove ${def?.name ?? item.exerciseId}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {showPtExerciseLibrary && (
                    <div className="rounded-xl border border-[var(--blue)]/30 bg-[var(--bg-surface)]/80 p-3 space-y-2.5">
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => setPtLibraryRegionFilter('all')}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                            ptLibraryRegionFilter === 'all'
                              ? 'bg-[var(--blue)] border-[var(--blue)] text-white'
                              : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          All ({ptExercises.length})
                        </button>
                        {PT_REGION_ORDER.filter((r) => r !== 'custom').map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setPtLibraryRegionFilter(r)}
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                              ptLibraryRegionFilter === r
                                ? 'bg-[var(--blue)] border-[var(--blue)] text-white'
                                : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {PT_REGION_PRESETS[r].shortLabel}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-72 overflow-y-auto pr-0.5">
                        {ptExercises
                          .filter(
                            (ex) =>
                              ptLibraryRegionFilter === 'all' ||
                              PT_EXERCISE_REGIONS[ex.id] === ptLibraryRegionFilter
                          )
                          .map((ex) => {
                            const added = ptConfig.exercises.some((e) => e.exerciseId === ex.id);
                            const pose = getExercisePoseMedia(
                              ex.id,
                              settings.showExerciseImages ?? true
                            );
                            return (
                              <button
                                key={ex.id}
                                type="button"
                                onClick={() => handleTogglePtExerciseInPlan(ex)}
                                className={`text-left rounded-xl border p-2 flex items-center justify-between gap-2 transition ${
                                  added
                                    ? 'border-[var(--blue)] bg-[var(--blue-soft)]/60'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--blue)]/50'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {pose && (
                                    <img
                                      src={pose.src}
                                      alt={pose.alt}
                                      loading="lazy"
                                      className="h-9 w-12 rounded-md object-cover border border-[var(--border-subtle)] bg-[#F4F6FA] shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold truncate">
                                      {ex.name}
                                    </div>
                                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                                      {PT_REGION_PRESETS[PT_EXERCISE_REGIONS[ex.id] ?? 'custom']
                                        ?.shortLabel ?? 'PT'}
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 inline-flex items-center gap-0.5 ${
                                    added
                                      ? 'bg-[var(--blue)] text-white'
                                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                                  }`}
                                >
                                  {added ? (
                                    <>
                                      <Check className="h-3 w-3" /> Added
                                    </>
                                  ) : (
                                    <>
                                      <Plus className="h-3 w-3" /> Add
                                    </>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Clinician Notes */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                    Clinician Instructions / Precautions (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={ptConfig.notes ?? ''}
                    onChange={(e) => updatePtConfig({ notes: e.target.value })}
                    placeholder="e.g. Keep pain below 2/10, slow 3-second lowering, ice 10 min after."
                    className="w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-xs resize-none"
                  />
                </div>

                {onOpenPtInTrain && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenPtInTrain(false)}
                      className="h-9 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                    >
                      <HeartPulse className="h-3.5 w-3.5 text-[var(--blue)]" />
                      Open PT Workout
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPtInTrain(true)}
                      className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Schedule PT Plan
                    </button>
                  </div>
                )}
              </div>
            )}
          </SettingsCard>

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showTraining, 'equipment')}
            title="Gym Equipment"
            subtitle={`${
              settings.activeGymProfile === 'custom'
                ? 'Custom'
                : GYM_PROFILE_PRESETS[settings.activeGymProfile].label
            } · ${countEnabledEquipment(settings.equipment)} items`}
            isOpen={isSectionOpen('equipment')}
            onToggle={() => toggleSection('equipment')}
          >
            <div className="flex flex-wrap gap-1.5">
              {(['school', 'commercial', 'home', 'bodyweight'] as const).map((preset) => {
                const customized = isGymProfileCustomized(settings, preset);
                const active = settings.activeGymProfile === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onSelectGymPreset(preset)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <GymProfileIcon profile={preset} className="h-3.5 w-3.5 shrink-0" />
                    <span>{GYM_PROFILE_PRESETS[preset].label}</span>
                    {customized && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[var(--emerald)] shrink-0"
                        title="Saved with custom equipment"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] px-3 py-2 text-[11px]">
              {settings.activeGymProfile !== 'custom' ? (
                <>
                  <span className="text-[var(--text-secondary)]">
                    <span className="font-bold text-[var(--text-primary)]">
                      {GYM_PROFILE_PRESETS[settings.activeGymProfile].label}:
                    </span>{' '}
                    {isGymProfileCustomized(settings, settings.activeGymProfile)
                      ? 'Customized · Auto-saved'
                      : 'Default preset · Changes save automatically'}
                  </span>
                  {isGymProfileCustomized(settings, settings.activeGymProfile) && (
                    <button
                      type="button"
                      onClick={() =>
                        onResetGymProfile(settings.activeGymProfile as SavedGymProfileId)
                      }
                      className="text-[11px] font-bold text-[var(--accent)] shrink-0 hover:underline"
                    >
                      Reset Default
                    </button>
                  )}
                </>
              ) : (
                <span className="text-[var(--text-secondary)]">
                  Custom setup · Pick a gym profile above to save presets per gym
                </span>
              )}
            </div>

            <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface)] p-3 text-xs">
              <div>
                <div className="font-semibold">
                  Max Dumbbell Weight ({settings.units} per hand)
                </div>
                <div className="text-[var(--text-muted)]">
                  Per-dumbbell rack cap (weight of one dumbbell, 0 = no cap)
                </div>
              </div>
              <input
                type="number"
                min={0}
                step={5}
                value={settings.maxDumbbellWeight}
                onChange={(e) =>
                  onUpdateSettings({
                    maxDumbbellWeight: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-20 h-9 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold tabular-nums"
              />
            </label>

            <div className="space-y-2">
              {EQUIPMENT_CATEGORIES.map((cat) => {
                const isOpen = Boolean(openEquipCategories[cat.id]);
                const enabledCount = cat.keys.filter((k) => Boolean(settings.equipment[k])).length;
                const allEnabled = enabledCount === cat.keys.length;
                return (
                  <div
                    key={cat.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenEquipCategories((prev) => ({
                            ...prev,
                            [cat.id]: !prev[cat.id],
                          }))
                        }
                        aria-expanded={isOpen}
                        className="flex-1 flex items-center justify-between gap-2 text-left min-w-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold truncate">{cat.label}</span>
                          <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-bold text-[var(--text-secondary)] tabular-nums shrink-0">
                            {enabledCount}/{cat.keys.length}
                          </span>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleEquipmentCategory(cat.keys, !allEnabled)}
                        className="px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-bold text-[var(--text-secondary)] hover:border-[var(--accent)] shrink-0"
                      >
                        {allEnabled ? 'None' : 'All'}
                      </button>
                    </div>

                    {isOpen && (
                      <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] bg-[var(--bg-card)]/60 px-3">
                        {cat.keys.map((eqKey) => {
                          const enabled = Boolean(settings.equipment[eqKey]);
                          return (
                            <label
                              key={eqKey}
                              className="flex items-center justify-between py-2.5 text-xs cursor-pointer"
                            >
                              <span className="font-medium">{EQUIPMENT_LABELS[eqKey]}</span>
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={() => onToggleEquipment(eqKey)}
                                className="h-4 w-4 accent-[var(--accent)]"
                              />
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </SettingsCard>

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showTraining, 'protocol')}
            title="Training Protocol Targets"
            subtitle={`${settings.liftsPerWorkout} lifts · ${settings.setsPerLift}/${
              settings.isolationSetsPerLift ?? 2
            } sets · ${settings.compoundRepMin}–${settings.compoundRepMax} / ${
              settings.isolationRepMin
            }–${settings.isolationRepMax} reps`}
            isOpen={isSectionOpen('protocol')}
            onToggle={() => toggleSection('protocol')}
          >
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 col-span-2">
                <span className="text-[var(--text-secondary)] block">Lifts / Workout</span>
                <input
                  type="number"
                  min={4}
                  max={10}
                  value={settings.liftsPerWorkout}
                  onChange={(e) =>
                    onUpdateSettings({
                      liftsPerWorkout: Math.max(4, Math.min(10, Number(e.target.value) || 6)),
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)] block">Compound Sets</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={settings.setsPerLift}
                  onChange={(e) =>
                    onUpdateSettings({
                      setsPerLift: Math.max(1, Math.min(5, Number(e.target.value) || 3)),
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)] block">Isolation Sets</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={settings.isolationSetsPerLift ?? 2}
                  onChange={(e) =>
                    onUpdateSettings({
                      isolationSetsPerLift: Math.max(1, Math.min(5, Number(e.target.value) || 2)),
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)] block">Compound Reps</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={3}
                    value={settings.compoundRepMin}
                    onChange={(e) => {
                      const nextMin = Math.max(3, Number(e.target.value) || 5);
                      onUpdateSettings({
                        compoundRepMin: nextMin,
                        compoundRepMax: Math.max(nextMin, settings.compoundRepMax),
                      });
                    }}
                    className="w-full h-10 px-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-semibold tabular-nums"
                  />
                  <span>–</span>
                  <input
                    type="number"
                    min={3}
                    value={settings.compoundRepMax}
                    onChange={(e) => {
                      const nextMax = Math.max(3, Number(e.target.value) || 8);
                      onUpdateSettings({
                        compoundRepMin: Math.min(settings.compoundRepMin, nextMax),
                        compoundRepMax: nextMax,
                      });
                    }}
                    className="w-full h-10 px-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-semibold tabular-nums"
                  />
                </div>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)] block">Isolation Reps</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={5}
                    value={settings.isolationRepMin}
                    onChange={(e) => {
                      const nextMin = Math.max(5, Number(e.target.value) || 8);
                      onUpdateSettings({
                        isolationRepMin: nextMin,
                        isolationRepMax: Math.max(nextMin, settings.isolationRepMax),
                      });
                    }}
                    className="w-full h-10 px-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-semibold tabular-nums"
                  />
                  <span>–</span>
                  <input
                    type="number"
                    min={5}
                    value={settings.isolationRepMax}
                    onChange={(e) => {
                      const nextMax = Math.max(5, Number(e.target.value) || 12);
                      onUpdateSettings({
                        isolationRepMin: Math.min(settings.isolationRepMin, nextMax),
                        isolationRepMax: nextMax,
                      });
                    }}
                    className="w-full h-10 px-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-semibold tabular-nums"
                  />
                </div>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)] block">Compound Rest (sec)</span>
                <input
                  type="number"
                  step={15}
                  value={settings.compoundRestSec}
                  onChange={(e) =>
                    onUpdateSettings({
                      compoundRestSec: Math.max(30, Number(e.target.value) || 150),
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)] block">Isolation Rest (sec)</span>
                <input
                  type="number"
                  step={15}
                  value={settings.isolationRestSec}
                  onChange={(e) =>
                    onUpdateSettings({
                      isolationRestSec: Math.max(30, Number(e.target.value) || 75),
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold tabular-nums"
                />
              </label>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)] text-xs">
              <label className="flex items-center justify-between cursor-pointer">
                <span>Auto-generate warmup sets on compound opener</span>
                <input
                  type="checkbox"
                  checked={settings.autoWarmups}
                  onChange={(e) => onUpdateSettings({ autoWarmups: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Auto-pair trailing isolation exercises as supersets</span>
                <input
                  type="checkbox"
                  checked={settings.autoSupersets}
                  onChange={(e) => onUpdateSettings({ autoSupersets: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => setShowEstimator(true)}
              className="w-full h-10 rounded-xl bg-[var(--bg-surface)] text-xs font-semibold flex items-center justify-between px-3 text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2">
                <Calculator className="h-3.5 w-3.5 text-[var(--accent)]" />
                Estimate Starting Weights
              </span>
              <span className="text-[11px] font-medium text-[var(--emerald)]">
                {settings.startingWeights ? 'Custom estimates active' : 'Default'}
              </span>
            </button>
          </SettingsCard>

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showTraining, 'custom_exercises')}
            title="Custom Exercises"
            subtitle={`${customExercises.length} custom lift${
              customExercises.length === 1 ? '' : 's'
            }`}
            rightAction={
              <button
                type="button"
                onClick={() => setEditingCustomEx('new')}
                className="h-8 px-2.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                New
              </button>
            }
            isOpen={isSectionOpen('custom_exercises')}
            onToggle={() => toggleSection('custom_exercises')}
          >
            {customExercises.length === 0 ? (
              <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-secondary)] text-center">
                No custom exercises yet.
              </div>
            ) : (
              <div className="space-y-2">
                {customExercises.map((ex) => (
                  <div
                    key={ex.id}
                    className="rounded-xl bg-[var(--bg-surface)] px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{ex.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {ex.category} · {ex.primaryMuscles.map((m) => MUSCLE_LABELS[m]).join(', ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingCustomEx(ex)}
                        className="h-8 w-8 rounded-lg bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-secondary)]"
                        aria-label="Edit custom exercise"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCustomExercise(ex.id)}
                        className="h-8 w-8 rounded-lg bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400"
                        aria-label="Delete custom exercise"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SettingsCard>
        </div>

      {/* ================= INTEGRATIONS & CLOUD (BOTTOM) ================= */}
      <div
        className={`${showIntegrations ? 'space-y-3' : 'hidden'} ${
          desktopSection === 'all' ||
          desktopSection === 'runner' ||
          desktopSection === 'strava' ||
          desktopSection === 'coach' ||
          desktopSection === 'cloud'
            ? 'lg:block lg:space-y-4'
            : 'lg:hidden'
        }`}
      >
        {activeCategory === 'all' && (
          <div className="lg:hidden text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-1 pt-1">
            Integrations, Runner &amp; Account
          </div>
        )}

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showIntegrations, 'runner')}
            title="Endurance Sports & Watch Sync"
            subtitle={
              enduranceEnabled
                ? `${enduranceModeLabel} (${getEffectiveRunUnit(settings)}) · ${
                    garminStatus.connected
                      ? 'Garmin Connect linked'
                      : intervalsStatus.connected
                      ? 'Watch sync linked'
                      : 'Watch sync optional'
                  }`
                : 'Off'
            }
            icon={
              settings.cyclingFeaturesEnabled && !settings.runnerFeaturesEnabled ? (
                <Bike className="h-4 w-4 text-[var(--accent)]" />
              ) : (
                <Footprints className="h-4 w-4 text-[var(--accent)]" />
              )
            }
            badge={
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  enduranceEnabled
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {enduranceEnabled ? enduranceModeLabel : 'Off'}
              </span>
            }
            isOpen={isSectionOpen('runner')}
            onToggle={() => toggleSection('runner')}
          >
            <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-medium">Enable Running &amp; marathon tools</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Shows Run calendar workouts, 5K–Marathon plans, Runner split &amp; Strava run
                  recovery.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.runnerFeaturesEnabled}
                onChange={(e) => handleToggleRunnerFeatures(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--accent)]"
              />
            </label>

            <label className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-medium">Enable Cycling &amp; bike computer tools</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Shows Ride scheduling with FTP power zones, pushes to Garmin/Wahoo/Intervals &amp;
                  pulls Strava rides.
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(settings.cyclingFeaturesEnabled)}
                onChange={(e) => handleToggleCyclingFeatures(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--accent)]"
              />
            </label>

            {settings.cyclingFeaturesEnabled && (
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium">Cycling FTP (Watts)</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Used to convert Z1–Z7 power targets into watts for Garmin, Wahoo &amp; Apple Watch
                  </div>
                </div>
                <input
                  type="number"
                  min={50}
                  max={600}
                  placeholder="e.g. 250"
                  value={settings.cyclingFtpWatts ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (!raw) {
                      onUpdateSettings({ cyclingFtpWatts: null });
                      return;
                    }
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      onUpdateSettings({
                        cyclingFtpWatts: Math.max(50, Math.min(600, Math.round(parsed))),
                      });
                    }
                  }}
                  className="w-24 h-8 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold tabular-nums"
                />
              </div>
            )}

            {enduranceEnabled && (
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium">Endurance Distance Unit</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Track interval meters stay selectable per step
                  </div>
                </div>
                <div className="flex rounded-xl bg-[var(--bg-surface)] p-1 font-semibold">
                  {(['mi', 'km'] as const).map((ru) => {
                    const current = getEffectiveRunUnit(settings);
                    return (
                      <button
                        key={ru}
                        type="button"
                        onClick={() => onUpdateSettings({ runDistanceUnit: ru })}
                        className={`px-2.5 py-1 rounded-lg transition ${
                          current === ru
                            ? 'bg-[var(--accent)] text-white'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {ru === 'mi' ? 'Miles' : 'km'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {enduranceEnabled && userEmail && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Watch className="h-3.5 w-3.5 text-[var(--blue)]" />
                    <span>Garmin Connect (Direct Watch Sync)</span>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      garminStatus.connected
                        ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                        : garminStatus.configured
                        ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {garminStatus.connected
                      ? 'Connected'
                      : garminStatus.configured
                      ? 'Ready'
                      : 'Setup Needed'}
                  </span>
                </div>

                {garminStatus.connected ? (
                  <div className="space-y-2">
                    <div className="rounded-xl bg-[var(--bg-surface)] p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">Garmin Connect Linked</div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {garminStatus.garminUserId
                            ? `User ${garminStatus.garminUserId} · `
                            : ''}
                          Direct workout push active in Plan
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={garminBusy}
                        onClick={async () => {
                          setGarminBusy(true);
                          setGarminFeedback(null);
                          try {
                            await onDisconnectGarmin();
                            setGarminFeedback('Disconnected Garmin Connect.');
                          } catch (err) {
                            setGarminFeedback(
                              err instanceof Error ? err.message : 'Disconnect failed'
                            );
                          } finally {
                            setGarminBusy(false);
                          }
                        }}
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] shrink-0"
                      >
                        Disconnect
                      </button>
                    </div>
                    <label className="rounded-xl bg-[var(--bg-surface)] p-2.5 flex items-start justify-between gap-3 cursor-pointer">
                      <div className="min-w-0">
                        <div className="font-semibold text-xs">Auto-push next 4 days</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Automatically keeps your next 4 days of workouts scheduled and updated on your Garmin calendar, with nightly roll-forward.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings.garminAutoSync !== false}
                        onChange={(e) =>
                          onUpdateSettings({ garminAutoSync: e.target.checked })
                        }
                        className="mt-0.5 h-4 w-4 accent-[var(--accent)] shrink-0"
                      />
                    </label>
                    {onSyncGarminWindow && (
                      <button
                        type="button"
                        disabled={garminBusy}
                        onClick={async () => {
                          setGarminBusy(true);
                          setGarminFeedback(null);
                          try {
                            await onSyncGarminWindow();
                            setGarminFeedback('Synced upcoming 4-day window to Garmin Connect.');
                          } catch (err) {
                            setGarminFeedback(
                              err instanceof Error ? err.message : '4-day Garmin sync failed'
                            );
                          } finally {
                            setGarminBusy(false);
                          }
                        }}
                        className="w-full h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold hover:border-[var(--blue)] disabled:opacity-50"
                      >
                        {garminBusy ? 'Syncing 4 Days...' : 'Sync 4 Days Now'}
                      </button>
                    )}
                  </div>
                ) : garminStatus.configured ? (
                  <div className="space-y-2">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Connect your Garmin account via OAuth 2.0 PKCE to push structured runs straight
                      to your Garmin calendar and automatically match completed watch runs.
                    </p>
                    <button
                      type="button"
                      disabled={garminBusy}
                      onClick={async () => {
                        setGarminBusy(true);
                        setGarminFeedback(null);
                        try {
                          await onConnectGarmin();
                        } catch (err) {
                          setGarminFeedback(
                            err instanceof Error
                              ? err.message
                              : 'Could not launch Garmin Connect sign-in'
                          );
                          setGarminBusy(false);
                        }
                      }}
                      className="w-full h-9 rounded-xl bg-[var(--blue)] text-white font-bold disabled:opacity-45"
                    >
                      {garminBusy ? 'Connecting...' : 'Connect with Garmin'}
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    Direct Garmin Connect sync is deployed and activates as soon as{' '}
                    <code>GARMIN_CLIENT_ID</code> and <code>GARMIN_CLIENT_SECRET</code> are saved
                    in Supabase secrets. Meanwhile, use Watch Sync (Intervals.icu) below or 1-tap{' '}
                    <code>.fit</code> downloads in Plan.
                  </p>
                )}
                {garminFeedback && (
                  <p className="text-[11px] text-[var(--accent)]">{garminFeedback}</p>
                )}
              </div>
            )}

            {enduranceEnabled && userEmail && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Watch className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Watch Sync (Intervals.icu)</span>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      intervalsStatus.connected
                        ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {intervalsStatus.connected ? 'Connected' : 'Optional'}
                  </span>
                </div>

                {intervalsStatus.connected ? (
                  <div className="rounded-xl bg-[var(--bg-surface)] p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {intervalsStatus.athleteName || 'Intervals.icu Athlete'}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        ID {intervalsStatus.athleteId ?? '0'} · 1-tap Watch push active in Plan
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={intervalsBusy}
                      onClick={async () => {
                        setIntervalsBusy(true);
                        setIntervalsFeedback(null);
                        try {
                          await onDisconnectIntervals();
                          setIntervalsFeedback('Disconnected Intervals.icu watch sync.');
                        } catch (err) {
                          setIntervalsFeedback(
                            err instanceof Error ? err.message : 'Disconnect failed'
                          );
                        } finally {
                          setIntervalsBusy(false);
                        }
                      }}
                      className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                    >
                      Disconnect
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!intervalsApiKeyInput.trim()) return;
                      setIntervalsBusy(true);
                      setIntervalsFeedback(null);
                      try {
                        await onConnectIntervals(
                          intervalsApiKeyInput.trim(),
                          intervalsAthleteIdInput.trim() || '0'
                        );
                        setIntervalsApiKeyInput('');
                        setIntervalsAthleteIdInput('');
                        setIntervalsFeedback('Watch Sync connected via Intervals.icu!');
                      } catch (err) {
                        setIntervalsFeedback(
                          err instanceof Error ? err.message : 'Could not verify API key'
                        );
                      } finally {
                        setIntervalsBusy(false);
                      }
                    }}
                    className="space-y-2"
                  >
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Push planned workouts straight to Garmin / COROS / Wahoo watches via{' '}
                      <a
                        href="https://intervals.icu/settings"
                        target="_blank"
                        rel="noreferrer"
                        className="underline text-[var(--accent)]"
                      >
                        Intervals.icu Settings → Developer Settings
                      </a>
                      .
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <input
                        type="password"
                        required
                        value={intervalsApiKeyInput}
                        onChange={(e) => setIntervalsApiKeyInput(e.target.value)}
                        placeholder="Intervals API Key"
                        className="sm:col-span-2 h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-mono"
                      />
                      <input
                        type="text"
                        value={intervalsAthleteIdInput}
                        onChange={(e) => setIntervalsAthleteIdInput(e.target.value)}
                        placeholder="Athlete ID (0)"
                        className="h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={intervalsBusy || !intervalsApiKeyInput.trim()}
                      className="w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-bold disabled:opacity-45"
                    >
                      {intervalsBusy ? 'Verifying...' : 'Connect Watch Sync'}
                    </button>
                  </form>
                )}
                {intervalsFeedback && (
                  <p className="text-[11px] text-[var(--accent)]">{intervalsFeedback}</p>
                )}
              </div>
            )}

            {userEmail && tempoHqStatus && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Footprints className="h-3.5 w-3.5 text-[var(--blue)]" />
                    <span>TempoHQ Calendar Sync</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {tempoHqStatus.discountEligible && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)]">
                        50% Off Active
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        tempoHqStatus.connected
                          ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {tempoHqStatus.connected ? 'Connected' : 'Not Linked'}
                    </span>
                  </div>
                </div>

                {tempoHqStatus.connected ? (
                  <div className="rounded-xl bg-[var(--bg-surface)] p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          {tempoHqStatus.teamName || 'TempoHQ'}
                          {tempoHqStatus.athleteName ? ` · ${tempoHqStatus.athleteName}` : ''}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {tempoHqStatus.lastSyncedAt
                            ? `Synced ${new Date(tempoHqStatus.lastSyncedAt).toLocaleString()} (${tempoHqStatus.lastSyncCount} runs)`
                            : 'Auto-syncs next 4 weeks of runs on launch'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onSyncTempoHq && (
                          <button
                            type="button"
                            disabled={tempoHqBusy}
                            onClick={async () => {
                              setTempoHqBusy(true);
                              setTempoHqFeedback(null);
                              try {
                                await onSyncTempoHq();
                                setTempoHqFeedback('Synced latest runs from TempoHQ.');
                              } catch (err) {
                                setTempoHqFeedback(
                                  err instanceof Error ? err.message : 'TempoHQ sync failed'
                                );
                              } finally {
                                setTempoHqBusy(false);
                              }
                            }}
                            className="h-8 px-2.5 rounded-lg bg-[var(--blue)] text-white text-[11px] font-bold disabled:opacity-50"
                          >
                            {tempoHqBusy ? 'Syncing...' : 'Sync Now'}
                          </button>
                        )}
                        {onDisconnectTempoHq && (
                          <button
                            type="button"
                            disabled={tempoHqBusy}
                            onClick={async () => {
                              setTempoHqBusy(true);
                              setTempoHqFeedback(null);
                              try {
                                await onDisconnectTempoHq(true);
                                setTempoHqFeedback('Disconnected TempoHQ link.');
                              } catch (err) {
                                setTempoHqFeedback(
                                  err instanceof Error ? err.message : 'Disconnect failed'
                                );
                              } finally {
                                setTempoHqBusy(false);
                              }
                            }}
                            className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                          >
                            Disconnect
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    Open <strong>TempoHQ → Settings</strong> and click{' '}
                    <strong>Connect to Foundry (50% Off)</strong> to automatically import your
                    team&apos;s workouts and unlock 50% off Foundry forever.
                  </p>
                )}
                {tempoHqFeedback && (
                  <p className="text-[11px] text-[var(--accent)]">{tempoHqFeedback}</p>
                )}
              </div>
            )}
          </SettingsCard>

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showIntegrations, 'wearables')}
            title="Watches & Recovery Wearables"
            subtitle={
              wearableStatuses.latestRecovery
                ? formatRecoverySummaryBadge(wearableStatuses.latestRecovery)
                : 'Apple Watch, Health Connect, Polar, Oura, WHOOP & COROS'
            }
            icon={<HeartPulse className="h-4 w-4 text-[var(--emerald)]" />}
            badge={
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  CLOUD_WEARABLE_PROVIDERS.some(
                    (p) => wearableStatuses.statuses[p].connected
                  ) || settings.nativeHealthSyncEnabled
                    ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {CLOUD_WEARABLE_PROVIDERS.some((p) => wearableStatuses.statuses[p].connected) ||
                settings.nativeHealthSyncEnabled
                  ? 'Active'
                  : 'Optional'}
              </span>
            }
            isOpen={isSectionOpen('wearables')}
            onToggle={() => toggleSection('wearables')}
          >
            {/* On-Device Apple Health / Watch & Android Health Connect */}
            <div className="rounded-xl bg-[var(--bg-surface)] p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold">
                  <Watch className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>{nativeHealthInfo.label}</span>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    settings.nativeHealthSyncEnabled
                      ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                      : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                  }`}
                >
                  {nativeHealthInfo.isNative
                    ? settings.nativeHealthSyncEnabled
                      ? 'Enabled'
                      : 'Ready'
                    : 'Mobile App Only'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                {nativeHealthInfo.platform === 'android'
                  ? 'Logs completed lifts & mobility sessions to Health Connect and reads sleep duration for daily training readiness.'
                  : 'Logs completed lifts & mobility sessions to close Exercise rings, pulls HRV & sleep recovery, and sends structured runs to Apple Watch (WorkoutKit).'}
              </p>
              {nativeHealthInfo.isNative && onToggleNativeHealthSync ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={wearableBusyId === 'native'}
                    onClick={async () => {
                      setWearableBusyId('native');
                      setWearableFeedback(null);
                      try {
                        await onToggleNativeHealthSync(!settings.nativeHealthSyncEnabled);
                        setWearableFeedback({
                          provider: 'native',
                          text: !settings.nativeHealthSyncEnabled
                            ? 'Native health sync enabled.'
                            : 'Native health sync disabled.',
                        });
                      } catch (err) {
                        setWearableFeedback({
                          provider: 'native',
                          text: err instanceof Error ? err.message : 'Unable to update permissions.',
                        });
                      } finally {
                        setWearableBusyId(null);
                      }
                    }}
                    className={`h-8 px-3 rounded-lg text-[11px] font-bold ${
                      settings.nativeHealthSyncEnabled
                        ? 'bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                        : 'bg-[var(--accent)] text-white'
                    }`}
                  >
                    {settings.nativeHealthSyncEnabled ? 'Disable Health Sync' : 'Connect Health'}
                  </button>
                  {settings.nativeHealthSyncEnabled && onSyncNativeRecovery && (
                    <button
                      type="button"
                      disabled={wearableBusyId === 'native-sync'}
                      onClick={async () => {
                        setWearableBusyId('native-sync');
                        setWearableFeedback(null);
                        try {
                          await onSyncNativeRecovery();
                          setWearableFeedback({
                            provider: 'native',
                            text:
                              nativeHealthInfo.platform === 'android'
                                ? 'Refreshed sleep recovery from Health Connect.'
                                : 'Refreshed HRV & sleep recovery from device health.',
                          });
                        } catch (err) {
                          setWearableFeedback({
                            provider: 'native',
                            text: err instanceof Error ? err.message : 'Sync failed.',
                          });
                        } finally {
                          setWearableBusyId(null);
                        }
                      }}
                      className="h-8 px-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-semibold"
                    >
                      Refresh Recovery
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Apple Watch &amp; Wear OS Health Connect unlock automatically when opened inside
                  the Foundry iOS or Android app.
                </p>
              )}
              {wearableFeedback?.provider === 'native' && (
                <p className="text-[11px] text-[var(--accent)]">{wearableFeedback.text}</p>
              )}
            </div>

            {/* Cloud Watch & Recovery Wearables */}
            {!userEmail ? (
              <p className="text-xs text-[var(--text-secondary)] pt-1">
                Sign in to Cloud Sync below to link Polar, Oura, WHOOP, or COROS.
              </p>
            ) : (
              <div className="space-y-2.5 pt-1">
                {CLOUD_WEARABLE_PROVIDERS.map((provider) => {
                  const status = wearableStatuses.statuses[provider];
                  const meta = WEARABLE_PROVIDER_META[provider];
                  const busy = wearableBusyId === provider;
                  return (
                    <div
                      key={provider}
                      className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold">{meta.name}</div>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            status.connected
                              ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                              : status.configured
                              ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {status.connected
                            ? 'Connected'
                            : status.configured
                            ? 'Ready'
                            : provider === 'coros'
                            ? 'Awaiting API Approval'
                            : 'Setup Needed'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">{meta.subtitle}</p>
                      {status.connected ? (
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-surface)] p-2.5">
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">
                            {status.lastSyncedAt
                              ? `Synced ${new Date(status.lastSyncedAt).toLocaleString()}`
                              : 'Linked — tap Sync Now to pull latest readiness'}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {onSyncWearable && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setWearableBusyId(provider);
                                  setWearableFeedback(null);
                                  try {
                                    await onSyncWearable(provider);
                                    setWearableFeedback({
                                      provider,
                                      text: `Synced latest ${meta.name} recovery data.`,
                                    });
                                  } catch (err) {
                                    setWearableFeedback({
                                      provider,
                                      text: err instanceof Error ? err.message : 'Sync failed',
                                    });
                                  } finally {
                                    setWearableBusyId(null);
                                  }
                                }}
                                className="h-7 px-2.5 rounded-lg bg-[var(--blue)] text-white text-[11px] font-bold disabled:opacity-45"
                              >
                                Sync Now
                              </button>
                            )}
                            {onDisconnectWearable && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setWearableBusyId(provider);
                                  setWearableFeedback(null);
                                  try {
                                    await onDisconnectWearable(provider);
                                    setWearableFeedback({
                                      provider,
                                      text: `Disconnected ${meta.name}.`,
                                    });
                                  } catch (err) {
                                    setWearableFeedback({
                                      provider,
                                      text: err instanceof Error ? err.message : 'Disconnect failed',
                                    });
                                  } finally {
                                    setWearableBusyId(null);
                                  }
                                }}
                                className="h-7 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                              >
                                Disconnect
                              </button>
                            )}
                          </div>
                        </div>
                      ) : status.configured && onConnectWearable ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setWearableBusyId(provider);
                            setWearableFeedback(null);
                            try {
                              await onConnectWearable(provider);
                            } catch (err) {
                              setWearableFeedback({
                                provider,
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : `Could not launch ${meta.name} sign-in`,
                              });
                              setWearableBusyId(null);
                            }
                          }}
                          className="w-full h-8 rounded-xl bg-[var(--blue)] text-white font-bold text-[11px] disabled:opacity-45"
                        >
                          {busy ? 'Connecting...' : `Connect ${meta.name}`}
                        </button>
                      ) : (
                        <p className="text-[11px] text-[var(--text-muted)]">{meta.setupHint}</p>
                      )}
                      {wearableFeedback?.provider === provider && (
                        <p className="text-[11px] text-[var(--accent)]">{wearableFeedback.text}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SettingsCard>

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showIntegrations, 'strava')}
            title="Strava Integration"
            subtitle={
              stravaStatus.connected
                ? stravaStatus.athleteName ?? 'Connected'
                : 'Two-way sync for rides, runs & strength sessions'
            }
            icon={<Activity className="h-4 w-4 text-[#FC4C02]" />}
            badge={
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  stravaStatus.connected
                    ? 'bg-[#FC4C02]/15 text-[#FC4C02]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {stravaStatus.connected ? 'Connected' : 'Not connected'}
              </span>
            }
            isOpen={isSectionOpen('strava')}
            onToggle={() => toggleSection('strava')}
          >
            {!userEmail ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Sign in to Supabase Cloud Sync below first to connect your Strava account.
              </p>
            ) : stravaStatus.connected ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-[var(--bg-surface)] p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {stravaStatus.athleteName ?? 'Strava Athlete'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {enduranceEnabled
                        ? `${stravaRunsCount} recent ${
                            settings.cyclingFeaturesEnabled && !settings.runnerFeaturesEnabled
                              ? stravaRunsCount === 1
                                ? 'ride'
                                : 'rides'
                              : settings.cyclingFeaturesEnabled
                              ? stravaRunsCount === 1
                                ? 'activity'
                                : 'activities'
                              : stravaRunsCount === 1
                              ? 'run'
                              : 'runs'
                          } loaded (30d)`
                        : 'Ready to upload finished strength & mobility sessions'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {enduranceEnabled && (
                      <button
                        type="button"
                        disabled={stravaBusy}
                        onClick={async () => {
                          setStravaBusy(true);
                          setStravaErr(null);
                          try {
                            await onRefreshStravaRuns();
                          } catch (e) {
                            setStravaErr(e instanceof Error ? e.message : 'Strava sync failed');
                          } finally {
                            setStravaBusy(false);
                          }
                        }}
                        className="h-9 px-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${stravaBusy ? 'animate-spin' : ''}`}
                        />
                        {settings.cyclingFeaturesEnabled && !settings.runnerFeaturesEnabled
                          ? 'Sync Rides'
                          : settings.cyclingFeaturesEnabled
                          ? 'Sync Strava'
                          : 'Sync Runs'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={stravaBusy}
                      onClick={async () => {
                        setStravaBusy(true);
                        setStravaErr(null);
                        try {
                          await onDisconnectStrava();
                        } catch (e) {
                          setStravaErr(
                            e instanceof Error ? e.message : 'Disconnect failed'
                          );
                        } finally {
                          setStravaBusy(false);
                        }
                      }}
                      className="h-9 px-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>

                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <div>
                    <div className="font-medium">Auto-post finished lifts to Strava</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Leave off if your GPS watch already uploads strength sessions
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.stravaAutoPost}
                    onChange={(e) => onUpdateSettings({ stravaAutoPost: e.target.checked })}
                    className="h-4 w-4 accent-[#FC4C02]"
                  />
                </label>

                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <div>
                    <div className="font-medium">Include Foundry rich summary &amp; milestones on Strava posts</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Includes PR count, session RPE &amp; lifetime tonnage equivalency; turn off for minimal exercise sets only
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.stravaRichSummary !== false}
                    onChange={(e) => onUpdateSettings({ stravaRichSummary: e.target.checked })}
                    className="h-4 w-4 accent-[#FC4C02]"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-[var(--text-secondary)]">
                  {enduranceEnabled
                    ? 'Push completed lifts to Strava with full sets & PRs, and pull your runs/rides to match Plan workouts & adjust leg readiness.'
                    : 'Push completed lifts and mobility sessions to Strava with full sets, reps, weights & PRs.'}
                </p>
                <button
                  type="button"
                  disabled={stravaBusy}
                  onClick={async () => {
                    setStravaBusy(true);
                    setStravaErr(null);
                    try {
                      await onConnectStrava();
                    } catch (e) {
                      setStravaErr(e instanceof Error ? e.message : 'Strava connect failed');
                      setStravaBusy(false);
                    }
                  }}
                  className="w-full h-10 rounded-xl bg-[#FC4C02] text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5 fill-current"
                    aria-hidden="true"
                  >
                    <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
                  </svg>
                  <span>{stravaBusy ? 'Connecting...' : 'Connect with Strava'}</span>
                </button>
              </div>
            )}

            <div className="pt-1 flex items-center justify-end text-[10px] font-semibold tracking-wide text-[#FC4C02]">
              Powered by Strava
            </div>

            {stravaErr && <p className="text-xs text-[var(--amber)]">{stravaErr}</p>}
          </SettingsCard>

          {(coachingFeatureAvailable ||
            ptFeatureAvailable ||
            athleteCoachLinks.length > 0) && (
            <SettingsCard
              wrapperClassName={getCardWrapperClass(showIntegrations, 'coach')}
              title="Practitioners &amp; Coaching"
              subtitle={
                settings.ptModeEnabled && settings.coachModeEnabled
                  ? 'Coach & PT workspaces enabled'
                  : settings.ptModeEnabled
                  ? 'PT workspace enabled'
                  : settings.coachModeEnabled
                  ? 'Coach workspace enabled'
                  : athleteCoachLinks.length > 0
                  ? `${athleteCoachLinks.length} connected practitioner${
                      athleteCoachLinks.length === 1 ? '' : 's'
                    }`
                  : 'Coach & Physical Therapist workspaces'
              }
              icon={<Users className="h-4 w-4 text-[var(--accent)]" />}
              rightAction={
                userEmail ? (
                  <div className="flex items-center gap-1.5">
                    {coachingFeatureAvailable && settings.coachModeEnabled && (
                      <button
                        type="button"
                        onClick={onOpenCoachWorkspace}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold"
                      >
                        Coach →
                      </button>
                    )}
                    {ptFeatureAvailable && settings.ptModeEnabled && onOpenPtWorkspace && (
                      <button
                        type="button"
                        onClick={onOpenPtWorkspace}
                        className="px-2.5 py-1 rounded-lg bg-[var(--emerald)] text-white text-[11px] font-bold"
                      >
                        PT →
                      </button>
                    )}
                  </div>
                ) : undefined
              }
              isOpen={isSectionOpen('coach')}
              onToggle={() => toggleSection('coach')}
            >
              {coachingFeatureAvailable && (
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium">Enable Coach View</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Assign exact exercises, track athlete sets &amp; RPE, and manage rosters
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.coachModeEnabled)}
                    onChange={(e) => onUpdateSettings({ coachModeEnabled: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                  />
                </label>
              )}

              {ptFeatureAvailable && (
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer pt-2 border-t border-[var(--border-subtle)]/70">
                  <div>
                    <div className="font-medium flex items-center gap-1.5">
                      <HeartPulse className="h-3.5 w-3.5 text-[var(--emerald)]" />
                      Enable Physical Therapist (PT) View
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Build &amp; email interactive PT plans and monitor patient adherence &amp; pain
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.ptModeEnabled)}
                    onChange={(e) => onUpdateSettings({ ptModeEnabled: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-[var(--emerald)]"
                  />
                </label>
              )}

              {userEmail && (
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2.5 text-xs">
                  {athleteCoachLinks.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Connected Practitioners
                      </div>
                      {athleteCoachLinks.map((link) => (
                        <div
                          key={link.id}
                          className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold truncate">
                              <span className="truncate">
                                {link.coachProfile?.displayName ||
                                  (link.linkType === 'pt'
                                    ? 'Connected Physical Therapist'
                                    : 'Connected Coach')}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                  link.linkType === 'pt'
                                    ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                                    : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                }`}
                              >
                                {link.linkType === 'pt' ? 'PT' : 'Coach'}
                              </span>
                            </div>
                            {(link.coachProfile?.clinicName || link.coachProfile?.organization) && (
                              <div className="text-[11px] text-[var(--text-muted)] truncate">
                                {link.coachProfile?.clinicName || link.coachProfile?.organization}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={coachBusy}
                            onClick={async () => {
                              setCoachBusy(true);
                              setCoachFeedback(null);
                              try {
                                await revokeCoachLink(link.id);
                                await onRefreshCoachLinks();
                                setCoachFeedback('Disconnected from coach.');
                              } catch (err) {
                                setCoachFeedback(
                                  err instanceof Error ? err.message : 'Disconnect failed'
                                );
                              } finally {
                                setCoachBusy(false);
                              }
                            }}
                            className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                          >
                            Disconnect
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!inviteCodeInput.trim()) return;
                      setCoachBusy(true);
                      setCoachFeedback(null);
                      try {
                        await acceptCoachInvite(inviteCodeInput, athleteDisplayName);
                        setInviteCodeInput('');
                        setAthleteDisplayName('');
                        await onRefreshCoachLinks();
                        setCoachFeedback('Connected! Prescribed runs & lifts now appear in Plan.');
                      } catch (err) {
                        setCoachFeedback(
                          err instanceof Error ? err.message : 'Invalid invite code'
                        );
                      } finally {
                        setCoachBusy(false);
                      }
                    }}
                    className="space-y-2"
                  >
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Join a Coach via Invite Code
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={inviteCodeInput}
                        onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                        placeholder="Code (e.g. FND-4K9M)"
                        className="h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-mono font-bold uppercase"
                      />
                      <input
                        type="text"
                        value={athleteDisplayName}
                        onChange={(e) => setAthleteDisplayName(e.target.value)}
                        placeholder="Your Name (optional)"
                        className="h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={coachBusy || !inviteCodeInput.trim()}
                      className="w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-bold disabled:opacity-45"
                    >
                      {coachBusy ? 'Connecting...' : 'Join Coach'}
                    </button>
                    {coachFeedback && (
                      <p className="text-[11px] text-[var(--accent)]">{coachFeedback}</p>
                    )}
                  </form>
                </div>
              )}
            </SettingsCard>
          )}

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showIntegrations, 'developer_api')}
            title="Developer API & MCP Access"
            subtitle="Connect Claude, ChatGPT, Shortcuts, or scripts with a personal API key"
            icon={<Terminal className="h-4 w-4 text-[var(--blue)]" />}
            badge={
              isExternalWebBillingAllowed() ? (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--blue-soft)] text-[var(--blue)]">
                  Sync Pass
                </span>
              ) : undefined
            }
            isOpen={isSectionOpen('developer_api')}
            onToggle={() => toggleSection('developer_api')}
          >
            <div className="space-y-3 text-xs">
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Generate scoped bearer keys (<code className="font-mono">fnd_live_...</code>) to read workouts, PRs &amp; schedules via REST API or connect any AI assistant via Remote MCP.
              </p>

              <div className="space-y-2 rounded-xl bg-[var(--bg-surface)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Remote MCP Server URL</div>
                    <div className="font-mono text-[11px] truncate">{FOUNDRY_MCP_URL}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(FOUNDRY_MCP_URL).catch(() => {});
                      setCopiedTarget('mcp_url');
                      setTimeout(() => setCopiedTarget(null), 2000);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedTarget === 'mcp_url' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">REST API Base URL</div>
                    <div className="font-mono text-[11px] truncate">{FOUNDRY_API_BASE_URL}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(FOUNDRY_API_BASE_URL).catch(() => {});
                      setCopiedTarget('api_url');
                      setTimeout(() => setCopiedTarget(null), 2000);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedTarget === 'api_url' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              {!userEmail ? (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Sign in under Cloud Sync &amp; Account below to create API &amp; MCP keys.
                </p>
              ) : (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const trimmed = newKeyName.trim() || 'Personal Assistant';
                      setApiKeyBusy(true);
                      setApiKeyFeedback(null);
                      const res = await createApiKey({ name: trimmed, scope: newKeyScope });
                      if (res.key && res.record) {
                        setNewKeyPlaintext(res.key);
                        setApiKeys((prev) => [res.record!, ...prev]);
                        setNewKeyName('');
                        setApiKeyFeedback({
                          ok: true,
                          text: 'API key created! Copy it now — it will not be shown again.',
                        });
                      } else {
                        setApiKeyFeedback({
                          ok: false,
                          text: res.error ?? 'Unable to create API key.',
                        });
                      }
                      setApiKeyBusy(false);
                    }}
                    className="space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2">
                      <input
                        type="text"
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        placeholder="Key label (e.g. Claude Desktop)"
                        maxLength={60}
                        className="h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs"
                      />
                      <select
                        value={newKeyScope}
                        onChange={(e) =>
                          setNewKeyScope(e.target.value === 'read_write' ? 'read_write' : 'read')
                        }
                        aria-label="API key permissions"
                        className="h-9 px-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs font-semibold"
                      >
                        <option value="read">Read Only</option>
                        <option value="read_write">Read &amp; Schedule</option>
                      </select>
                      <button
                        type="submit"
                        disabled={apiKeyBusy}
                        className="h-9 px-3.5 rounded-xl bg-[var(--blue)] text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {apiKeyBusy ? 'Creating...' : 'Create Key'}
                      </button>
                    </div>
                  </form>

                  {newKeyPlaintext && (
                    <div className="rounded-xl border border-[var(--emerald)]/45 bg-[var(--emerald-soft)]/50 p-3 space-y-2">
                      <div className="text-[11px] font-bold text-[var(--emerald)]">
                        Save your new key now (shown once):
                      </div>
                      <div className="font-mono text-[11px] break-all rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] px-2.5 py-2">
                        {newKeyPlaintext}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard?.writeText(newKeyPlaintext).catch(() => {});
                            setCopiedTarget('plaintext_key');
                            setTimeout(() => setCopiedTarget(null), 2000);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--emerald)] text-white text-[10px] font-bold flex items-center gap-1"
                        >
                          <Copy className="h-3 w-3" />
                          {copiedTarget === 'plaintext_key' ? 'Key Copied!' : 'Copy Key'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard
                              ?.writeText(buildMcpConfigSnippet(newKeyPlaintext))
                              .catch(() => {});
                            setCopiedTarget('mcp_json');
                            setTimeout(() => setCopiedTarget(null), 2000);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-bold flex items-center gap-1"
                        >
                          <Copy className="h-3 w-3" />
                          {copiedTarget === 'mcp_json' ? 'MCP JSON Copied!' : 'Copy MCP Config JSON'}
                        </button>
                      </div>
                    </div>
                  )}

                  {apiKeyFeedback && (
                    <div
                      className={`rounded-xl px-3 py-2 text-[11px] font-medium border ${
                        apiKeyFeedback.ok
                          ? 'bg-[var(--emerald-soft)] border-[var(--emerald)]/40 text-[var(--emerald)]'
                          : 'bg-[var(--amber-soft)] border-[var(--amber)]/40 text-[var(--amber)]'
                      }`}
                    >
                      {apiKeyFeedback.text}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                      Your Keys {apiKeysLoading ? '(Loading...)' : `(${apiKeys.filter((k) => !k.revokedAt).length} active)`}
                    </div>
                    {apiKeys.length === 0 ? (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        No keys yet. Create one above to connect Claude, ChatGPT, or scripts.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {apiKeys.map((k) => (
                          <div
                            key={k.id}
                            className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold truncate flex items-center gap-1.5">
                                <span>{k.name}</span>
                                <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[9px] font-bold uppercase">
                                  {k.scope === 'read_write' ? 'Read + Schedule' : 'Read Only'}
                                </span>
                                {k.revokedAt && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-red-500/15 text-red-400 text-[9px] font-bold uppercase">
                                    Revoked
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)] font-mono">
                                {k.keyPrefix}••••••••
                                {k.lastUsedAt
                                  ? ` · Last used ${new Date(k.lastUsedAt).toLocaleDateString()}`
                                  : ' · Never used'}
                              </div>
                            </div>
                            {!k.revokedAt && (
                              <button
                                type="button"
                                disabled={apiKeyBusy}
                                onClick={async () => {
                                  setApiKeyBusy(true);
                                  const res = await revokeApiKey(k.id);
                                  if (res.ok) {
                                    setApiKeys((prev) =>
                                      prev.map((row) =>
                                        row.id === k.id
                                          ? { ...row, revokedAt: new Date().toISOString() }
                                          : row
                                      )
                                    );
                                  } else if (res.error) {
                                    setApiKeyFeedback({ ok: false, text: res.error });
                                  }
                                  setApiKeyBusy(false);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-semibold text-red-500 hover:border-red-500 shrink-0"
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </SettingsCard>

          <SettingsCard
            wrapperClassName={getCardWrapperClass(showIntegrations, 'cloud')}
            title="Cloud Sync & Account"
            subtitle={userEmail ?? 'Local device backup & account management'}
            icon={
              userEmail && syncStatus !== 'offline' ? (
                <Cloud className="h-4 w-4 text-[var(--emerald)]" />
              ) : (
                <CloudOff className="h-4 w-4 text-[var(--text-muted)]" />
              )
            }
            badge={
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  syncStatus === 'error'
                    ? 'bg-red-500/15 text-red-400'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {syncStatus === 'syncing'
                  ? 'Syncing...'
                  : syncStatus === 'error'
                  ? `Sync error${pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}`
                  : syncStatus === 'offline'
                  ? `Offline (${pendingSyncCount} queued)`
                  : userEmail
                  ? pendingSyncCount > 0
                    ? `${pendingSyncCount} pending`
                    : 'Synced'
                  : 'Local only'}
              </span>
            }
            isOpen={isSectionOpen('cloud', passwordRecoveryMode)}
            onToggle={() => toggleSection('cloud')}
          >
            {!isSupabaseConfigured ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Running in local-only mode. Configure your Supabase environment variables to
                enable cloud backup.
              </p>
            ) : userEmail ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-[var(--bg-surface)] p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0" />
                      {userEmail}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {lastSyncedAt
                        ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}`
                        : 'Ready to sync'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onTriggerSync}
                      className="h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sync
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="h-9 w-9 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)]"
                      aria-label="Sign out"
                      title="Sign out and clear local cache"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {passwordRecoveryMode && (
                  <form
                    onSubmit={handlePasswordUpdate}
                    className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Set a new password</span>
                      <button
                        type="button"
                        onClick={onDismissPasswordRecovery}
                        className="text-[var(--text-muted)] underline"
                      >
                        Cancel
                      </button>
                    </div>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (6+ chars)"
                      className="w-full h-9 px-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs"
                    />
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full h-9 rounded-lg bg-[var(--accent)] text-white text-xs font-bold"
                    >
                      Update Password
                    </button>
                  </form>
                )}
                {authMessage && <p className="text-xs text-[var(--emerald)]">{authMessage}</p>}

                {/* Live .ics Calendar Feed */}
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
                      <span className="font-bold">Live Calendar Feed (.ics)</span>
                      {isExternalWebBillingAllowed() && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[var(--blue-soft)] text-[var(--blue)] text-[9px] font-bold">
                          Sync Pass
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Subscribe once in Google Calendar, Apple Calendar, or Outlook — scheduled lifts, runs &amp; deload weeks update automatically.
                  </p>
                  {calendarFeedLoading ? (
                    <div className="text-[11px] text-[var(--text-muted)]">Loading feed URL...</div>
                  ) : calendarFeed ? (
                    <div className="space-y-2">
                      <div className="font-mono text-[10px] truncate rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-2">
                        {calendarFeed.feedUrl}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard?.writeText(calendarFeed.feedUrl).catch(() => {});
                            setCalendarFeedCopied(true);
                            setTimeout(() => setCalendarFeedCopied(false), 2000);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold flex items-center gap-1"
                        >
                          <Copy className="h-3 w-3" />
                          {calendarFeedCopied ? 'Copied!' : 'Copy Feed URL'}
                        </button>
                        <a
                          href={calendarFeed.webcalUrl}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--blue-soft)] text-[var(--blue)] text-[11px] font-bold flex items-center gap-1"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Subscribe (Apple / Outlook)
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            setCalendarFeedLoading(true);
                            const res = await rotateCalendarFeedToken();
                            if (res.data) {
                              setCalendarFeed(res.data);
                              setCalendarFeedError(null);
                            } else if (res.error) {
                              setCalendarFeedError(res.error);
                            }
                            setCalendarFeedLoading(false);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Rotate Link
                        </button>
                      </div>
                    </div>
                  ) : calendarFeedError ? (
                    <p className="text-[11px] text-[var(--amber)]">{calendarFeedError}</p>
                  ) : null}
                </div>

                {/* Rolling Cloud Backup Snapshots */}
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Cloud className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0" />
                      <span className="font-bold">Cloud Backup Snapshots</span>
                      {isExternalWebBillingAllowed() && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[var(--blue-soft)] text-[var(--blue)] text-[9px] font-bold">
                          Sync Pass
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {snapshots.length}/10 saved
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Save point-in-time cloud restore points before switching devices or starting a new block.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={snapshotLabel}
                      onChange={(e) => setSnapshotLabel(e.target.value)}
                      placeholder="Snapshot label (e.g. Pre-Marathon Block)"
                      maxLength={60}
                      className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs"
                    />
                    <button
                      type="button"
                      disabled={snapshotBusy}
                      onClick={async () => {
                        const sb = getSupabaseClient();
                        const uid = (await sb?.auth.getUser())?.data.user?.id;
                        if (!uid) return;
                        setSnapshotBusy(true);
                        setSnapshotFeedback(null);
                        try {
                          const created = await createCloudSnapshot({
                            userId: uid,
                            label: snapshotLabel,
                            payload: {
                              exportedAt: new Date().toISOString(),
                              settings,
                              workouts,
                              plannedWorkouts,
                              preferences: preferences ?? {},
                              customExercises,
                            },
                          });
                          setSnapshots((prev) => [created, ...prev].slice(0, 10));
                          setSnapshotLabel('');
                          setSnapshotFeedback({
                            ok: true,
                            text: `Saved snapshot "${created.label}" (${created.workoutCount} workouts).`,
                          });
                        } catch (err) {
                          setSnapshotFeedback({
                            ok: false,
                            text: err instanceof Error ? err.message : 'Unable to save snapshot.',
                          });
                        } finally {
                          setSnapshotBusy(false);
                        }
                      }}
                      className="h-9 px-3 rounded-xl bg-[var(--emerald)] text-white text-xs font-bold shrink-0 disabled:opacity-50"
                    >
                      {snapshotBusy ? 'Saving...' : 'Save Snapshot'}
                    </button>
                  </div>
                  {snapshotFeedback && (
                    <div
                      className={`rounded-xl px-3 py-2 text-[11px] font-medium border ${
                        snapshotFeedback.ok
                          ? 'bg-[var(--emerald-soft)] border-[var(--emerald)]/40 text-[var(--emerald)]'
                          : 'bg-[var(--amber-soft)] border-[var(--amber)]/40 text-[var(--amber)]'
                      }`}
                    >
                      {snapshotFeedback.text}
                    </div>
                  )}
                  {snapshots.length > 0 && (
                    <div className="space-y-1.5">
                      {snapshots.map((snap) => (
                        <div
                          key={snap.id}
                          className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{snap.label}</div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {new Date(snap.createdAt).toLocaleString()} · {snap.workoutCount} workouts · {snap.plannedCount} scheduled
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {onRestoreCloudSnapshot && (
                              confirmRestoreSnapshotId === snap.id ? (
                                <button
                                  type="button"
                                  disabled={snapshotBusy}
                                  onClick={async () => {
                                    const sb = getSupabaseClient();
                                    const uid = (await sb?.auth.getUser())?.data.user?.id;
                                    if (!uid) return;
                                    setSnapshotBusy(true);
                                    try {
                                      const payload = await fetchCloudSnapshotById(uid, snap.id);
                                      onRestoreCloudSnapshot(payload);
                                      setConfirmRestoreSnapshotId(null);
                                      setSnapshotFeedback({
                                        ok: true,
                                        text: `Restored "${snap.label}" cleanly.`,
                                      });
                                    } catch (err) {
                                      setSnapshotFeedback({
                                        ok: false,
                                        text: err instanceof Error ? err.message : 'Restore failed.',
                                      });
                                    } finally {
                                      setSnapshotBusy(false);
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg bg-[var(--accent)] text-white text-[10px] font-bold"
                                >
                                  Confirm Restore
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={snapshotBusy}
                                  onClick={() => setConfirmRestoreSnapshotId(snap.id)}
                                  className="px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-semibold"
                                >
                                  Restore
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              disabled={snapshotBusy}
                              onClick={async () => {
                                const sb = getSupabaseClient();
                                const uid = (await sb?.auth.getUser())?.data.user?.id;
                                if (!uid) return;
                                await deleteCloudSnapshot(uid, snap.id).catch(() => {});
                                setSnapshots((prev) => prev.filter((s) => s.id !== snap.id));
                              }}
                              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-500"
                              aria-label="Delete snapshot"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-[var(--border-subtle)]">
                  {!confirmDeleteAcct ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteAcct(true);
                        setDeleteConfirmText('');
                        setDeleteErr(null);
                      }}
                      className="text-[11px] font-semibold text-red-500 hover:underline flex items-center gap-1"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete Account &amp; All Data
                    </button>
                  ) : (
                    <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3 space-y-2 text-xs">
                      <div className="font-bold text-red-500">
                        Permanently delete your account?
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        This permanently deletes your cloud backups, workouts, settings, and Strava
                        link. Type <span className="font-bold">DELETE</span> to confirm.
                      </p>
                      <input
                        type="text"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder="Type DELETE"
                        className="w-full h-9 px-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-semibold"
                      />
                      {deleteErr && <p className="text-[11px] text-red-500">{deleteErr}</p>}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={deleteBusy}
                          onClick={() => {
                            setConfirmDeleteAcct(false);
                            setDeleteConfirmText('');
                            setDeleteErr(null);
                          }}
                          className="flex-1 h-9 rounded-lg bg-[var(--bg-surface)] font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deleteBusy || deleteConfirmText.trim() !== 'DELETE'}
                          onClick={async () => {
                            setDeleteBusy(true);
                            setDeleteErr(null);
                            try {
                              await onDeleteAccount();
                              setConfirmDeleteAcct(false);
                              setDeleteConfirmText('');
                            } catch (err) {
                              setDeleteErr(
                                err instanceof Error ? err.message : 'Account deletion failed'
                              );
                            } finally {
                              setDeleteBusy(false);
                            }
                          }}
                          className="flex-1 h-9 rounded-lg bg-red-600 text-white font-bold disabled:opacity-45"
                        >
                          {deleteBusy ? 'Deleting...' : 'Permanently Delete'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-2.5">
                <p className="text-xs text-[var(--text-secondary)]">
                  Sign in once per device to back up &amp; sync workouts across your phone and
                  computer.
                </p>
                <div className="flex rounded-xl bg-[var(--bg-surface)] p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signin');
                      setAuthMessage(null);
                    }}
                    className={`flex-1 py-1.5 rounded-lg ${
                      authMode === 'signin'
                        ? 'bg-[var(--bg-card)] shadow-xs'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setAuthMessage(null);
                    }}
                    className={`flex-1 py-1.5 rounded-lg ${
                      authMode === 'signup'
                        ? 'bg-[var(--bg-card)] shadow-xs'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>
                {authMode !== 'reset' && (
                  <>
                    <GoogleSignInButton
                      label={authMode === 'signup' ? 'Continue with Google' : 'Sign in with Google'}
                      disabled={authBusy || googleBusy}
                      busy={googleBusy}
                      onClick={handleGoogleSignIn}
                    />
                    <div className="relative flex items-center justify-center py-0.5">
                      <div className="border-t border-[var(--border-subtle)] w-full" />
                      <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider bg-[var(--bg-card)] text-[var(--text-muted)]">
                        or with email
                      </span>
                    </div>
                  </>
                )}
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm"
                />
                {authMode !== 'reset' && (
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (6+ chars)"
                    className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm"
                  />
                )}
                {authMessage && <p className="text-xs text-[var(--amber)]">{authMessage}</p>}
                <button
                  type="submit"
                  disabled={authBusy || googleBusy}
                  className="w-full h-10 rounded-xl bg-[var(--accent)] text-white text-xs font-bold disabled:opacity-60"
                >
                  {authBusy
                    ? 'Working...'
                    : authMode === 'reset'
                    ? 'Send Password Reset Email'
                    : authMode === 'signup'
                    ? 'Create Sync Account'
                    : 'Sign In & Sync'}
                </button>
                <div className="text-center">
                  {authMode === 'reset' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('signin');
                        setAuthMessage(null);
                      }}
                      className="text-[11px] text-[var(--text-secondary)] underline"
                    >
                      Back to Sign In
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('reset');
                        setAuthMessage(null);
                      }}
                      className="text-[11px] text-[var(--text-secondary)] underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
              </form>
            )}

            <div className="pt-3 border-t border-[var(--border-subtle)] rounded-b-xl">
              <div className="rounded-xl bg-[var(--bg-surface)] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold">
                    {isExternalWebBillingAllowed() ? 'Foundry Pricing Model' : 'Account & Access'}
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                    {isExternalWebBillingAllowed() ? 'Early Access' : 'Active'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                  {isExternalWebBillingAllowed()
                    ? (() => {
                        const unlockOffer = getActiveAppUnlockOffer();
                        return unlockOffer.isFoundingMemberPromo
                          ? `${unlockOffer.regularDisplay} one-time app unlock (Founding Members: ${unlockOffer.display}) · Optional ${MODEL_2_PRICING.syncPassAnnualDisplay} Cloud & Watch Sync Pass — never required to use Foundry.`
                          : `${unlockOffer.display} one-time app unlock (own offline forever) · Optional ${MODEL_2_PRICING.syncPassAnnualDisplay} Cloud & Watch Sync Pass — never required to use Foundry.`;
                      })()
                    : 'Offline-first strength, mobility, running, cycling & guided PT tracking is included with no paywalls. Sign in under Cloud Sync to back up and sync your account across devices.'}
                </p>
                {(onOpenBilling || (!isNativePlatform() && onOpenInstallPhone)) && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    {onOpenBilling && (
                      <button
                        type="button"
                        onClick={onOpenBilling}
                        className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[11px] font-bold"
                      >
                        {isExternalWebBillingAllowed()
                          ? 'View Plans & Billing'
                          : 'Account & Access'}
                      </button>
                    )}
                    {!isNativePlatform() && onOpenInstallPhone && (
                      <button
                        type="button"
                        onClick={onOpenInstallPhone}
                        className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-[11px] font-bold"
                      >
                        Get on Your Phone (QR)
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            {userEmail && isExternalWebBillingAllowed() && (
              <div className="pt-3 border-t border-[var(--border-subtle)]">
                <ReferralCard userEmail={userEmail} />
              </div>
            )}
          </SettingsCard>
        </div>
        </div>
      </div>

      {showEstimator && (
        <div
          data-no-ptr="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowEstimator(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <StartingWeightEstimatorForm
              initialUnits={settings.units}
              hasExistingEstimates={Boolean(settings.startingWeights)}
              initialBaselines={settings.startingWeights ?? null}
              onApply={({ baselines, units }) => {
                onApplyStartingWeights(baselines, units);
                setShowEstimator(false);
              }}
              onSkip={() => setShowEstimator(false)}
              onResetDefaults={() => {
                onApplyStartingWeights(null);
                setShowEstimator(false);
              }}
            />
          </div>
        </div>
      )}

      {editingCustomEx && (
        <CustomExerciseModal
          initialExercise={editingCustomEx === 'new' ? null : editingCustomEx}
          showRunnerOption={settings.runnerFeaturesEnabled}
          onSave={(ex) => {
            onSaveCustomExercise(ex);
            setEditingCustomEx(null);
          }}
          onClose={() => setEditingCustomEx(null)}
        />
      )}

      {showDigestPreview && (
        <WeeklyDigestPreviewModal
          prefs={weeklyDigestPrefs}
          settings={settings}
          workouts={workouts}
          plannedWorkouts={plannedWorkouts}
          stravaRuns={stravaRuns}
          customExercises={customExercises}
          userEmail={userEmail}
          onClose={() => setShowDigestPreview(false)}
        />
      )}

      {legalDoc && <LegalDocModal doc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}
