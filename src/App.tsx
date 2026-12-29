import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Bike,
  Calendar,
  Clock,
  Cloud,
  CloudOff,
  CreditCard,
  Dumbbell,
  Flag,
  Footprints,
  HeartPulse,
  History,
  Moon,
  Play,
  RefreshCw,
  Settings as SettingsIcon,
  Smartphone,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { PullToRefresh } from './components/PullToRefresh';
import type { OnboardingCompletionMode } from './components/OnboardingModal';

const ActiveWorkout = lazy(() =>
  import('./components/ActiveWorkout').then((m) => ({ default: m.ActiveWorkout }))
);
const BillingModal = lazy(() =>
  import('./components/BillingModal').then((m) => ({ default: m.BillingModal }))
);
const InstallPhoneModal = lazy(() =>
  import('./components/InstallPhoneModal').then((m) => ({ default: m.InstallPhoneModal }))
);
const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const TrialLockModal = lazy(() =>
  import('./components/TrialLockModal').then((m) => ({ default: m.TrialLockModal }))
);
const PtPlanPreviewModal = lazy(() =>
  import('./components/PtPlanPreviewModal').then((m) => ({ default: m.PtPlanPreviewModal }))
);
const WhatsNewModal = lazy(() =>
  import('./components/WhatsNewModal').then((m) => ({ default: m.WhatsNewModal }))
);
import { buildExerciseMap } from './data/exercises';
import { LATEST_RELEASE, shouldShowWhatsNew } from './data/releases';
import {
  applyEquipmentMutation,
  DEFAULT_SETTINGS,
  getGymProfileEquipment,
  GYM_PROFILE_PRESETS,
  MOBILITY_DAY_KEY,
  PT_DAY_KEY,
  resetGymProfileToDefault,
  SPLITS,
} from './data/splits';
import { buildRepeatWorkout } from './engine/generator';
import { toLocalDateString } from './engine/hybridPlan';
import {
  buildPtScheduleFromPrescription,
  prescriptionToPhysicalTherapyConfig,
} from './engine/ptPrescription';
import { getActivePlanProgress } from './engine/runPlans';
import { getEffectiveRunUnit } from './engine/runningZones';
import {
  filterStravaActivitiesBySettings,
  getEnduranceTabLabel,
  getStravaActivitySport,
  hasEnduranceFeatures,
  isEndurancePlannedSport,
} from './lib/enduranceSports';
import { deleteCurrentAccount } from './lib/accountClient';
import {
  handleBackAction,
  installBrowserBackListener,
  notifyBackStateChanged,
  setRootBackFallback,
} from './lib/backNavigation';
import {
  claimReferralCode,
  DEFAULT_STRIPE_BILLING_CONFIG,
  fetchStripeBillingConfig,
  redeemGiftCode,
  type StripeBillingConfig,
} from './lib/billingClient';
import {
  captureGiftCodeFromUrl,
  clearPendingGiftCode,
  getPendingGiftCode,
} from './lib/gift';
import {
  captureReferralCodeFromUrl,
  clearPendingReferralCode,
  getPendingReferralCode,
} from './lib/referral';
import { acceptCoachInvite, fetchCoachLinks } from './lib/coachClient';
import { buildInvestorDemoDataset, type DemoCoachData } from './lib/demoData';
import { getActiveAppUnlockOffer } from './data/pricing';
import {
  DEFAULT_ENTITLEMENTS,
  fetchUserEntitlements,
  isPtOnlyPlannedWorkout,
  isPtOnlyWorkout,
  loadCachedEntitlements,
  resolveEntitlementAccess,
  type UserEntitlements,
} from './lib/entitlements';
import {
  capturePractitionerPreviewFromUrl,
  GARMIN_BRIDGE_ENABLED,
  isCoachingFeaturesAvailable,
  isPractitionerPreviewEnabled,
  isPtWorkspaceAvailable,
} from './lib/featureFlags';
import type { CloudSnapshotPayload } from './lib/cloudSnapshots';
import { computeCumulativeVolume } from './lib/volumeEquivalency';
import {
  captureCoachInviteFromUrl,
  capturePtPlanTokenFromUrl,
  clearPendingCoachInviteCode,
  clearPendingPtPlanToken,
  getPendingCoachInviteCode,
  getPendingPtPlanToken,
} from './lib/ptPlanLink';
import {
  buildWearableRedirectUri,
  disconnectWearable,
  exchangeWearableCode,
  fetchWearableStatuses,
  getWearableAuthorizeUrl,
  isWearableOAuthState,
  loadWearableStatuses,
  parseWearableOAuthProvider,
  pushPlannedRunToWahoo,
  saveNativeRecoverySnapshot,
  saveWearableStatuses,
  syncWearableRecovery,
} from './lib/wearablesClient';
import {
  exportCompletedWorkoutToNativeHealth,
  fetchNativeRecoverySnapshot,
  getNativeHealthPlatformInfo,
  getNativeHealthProvider,
  pushPlannedRunToAppleWatch,
  requestNativeHealthPermissions,
} from './lib/nativeHealthBridge';
import type { AllWearableStatuses, CloudWearableProvider } from './types/wearables';
import {
  buildGarminRedirectUri,
  DEFAULT_GARMIN_STATUS,
  disconnectGarmin,
  exchangeGarminCode,
  fetchGarminStatus,
  fetchRecentGarminActivities,
  getGarminAuthorizeUrl,
  isGarminOAuthState,
  mapGarminActivitiesToRunSummaries,
  mergeStravaAndGarminRuns,
  pushPlannedWorkoutToGarmin,
  syncGarminWindowBatch,
  unscheduleGarminWorkout,
} from './lib/garminClient';
import { planGarminWindowSync } from './lib/garminAutoSync';
import { generateWorkout } from './engine/generator';
import { downloadFile } from './lib/format';
import {
  applyPendingOnboardingToSettings,
  consumePendingOnboarding,
  handleNativeOAuthCallbackUrl,
} from './lib/googleAuth';
import {
  connectIntervalsApiKey,
  disconnectIntervals,
  fetchIntervalsStatus,
  pushPlannedRunToIntervals,
} from './lib/intervalsClient';
import {
  closeExternalAuthBrowser,
  getNativePlatform,
  isExternalWebBillingAllowed,
  isNativePlatform,
  openExternalAuthUrl,
  registerNativeBackButtonHandler,
  registerNativeDeepLinkHandler,
} from './lib/nativePlatform';
import {
  buildUpcomingNativeReminders,
  buildWeeklyStrengthRecapNotification,
  cancelAllScheduledWorkoutReminders,
  cancelWorkoutReminderNotification,
  checkDueInAppReminders,
  clearWorkoutNotifications,
  initNativeNotifications,
  requestNotificationPermission,
  showScheduledReminderBrowserNotification,
  subscribeNativeNotificationAction,
  syncScheduledWorkoutReminders,
  syncWeeklyRecapNotification,
  useNotificationStatus,
} from './lib/notifications';
import { computeWeeklyDigestData } from './engine/weeklyDigest';
import {
  clearPendingTempoHqToken,
  DEFAULT_TEMPOHQ_STATUS,
  disconnectTempoHq,
  exchangeTempoHqConnectToken,
  fetchTempoHqStatus,
  loadPendingTempoHqToken,
  savePendingTempoHqToken,
  syncTempoHqWorkouts,
} from './lib/tempohqClient';
import { initPwaUpdater, type PwaUpdaterControls } from './lib/pwaUpdate';
import {
  clearLocalUserData,
  isOnboarded,
  loadActiveDraft,
  loadCustomExercises,
  loadCustomMuscles,
  loadGarminStatus,
  loadGarminRuns,
  loadIntervalsStatus,
  loadLastSeenRelease,
  loadLastSyncedAt,
  loadOwnerUserId,
  loadPlannedWorkouts,
  loadPreferences,
  loadSettings,
  loadStravaRuns,
  loadStravaStatus,
  loadSyncQueue,
  loadTrialStartedAt,
  loadWorkouts,
  markOnboarded,
  saveActiveDraft,
  saveCustomExercises,
  saveCustomMuscles,
  saveGarminStatus,
  saveGarminRuns,
  saveIntervalsStatus,
  saveLastSeenRelease,
  saveOwnerUserId,
  savePlannedWorkouts,
  savePreferences,
  saveSettings,
  saveStravaRuns,
  saveStravaStatus,
  saveTrialStartedAt,
  saveWorkouts,
  shouldResetLocalCacheForUser,
} from './lib/storage';
import {
  disconnectStrava,
  exchangeStravaCode,
  fetchRecentStravaRuns,
  fetchStravaStatus,
  getStravaAuthorizeUrl,
  postWorkoutToStrava,
} from './lib/stravaClient';
import { matchStravaRunsToPlannedWorkouts } from './lib/stravaPlanMatch';
import { getSupabaseClient } from './lib/supabase';
import { isSupabaseConfigured } from './lib/supabaseConfig';
import {
  enqueueSyncOp,
  flushSyncQueue,
  pullAndMergeCloud,
  type SyncStatus,
} from './lib/sync';
import { computeTrialStatus, formatTrialCountdown } from './lib/trial';
import type { CoachAthleteLink } from './types/coach';
import type {
  GarminStatus,
  IntervalsStatus,
  PlannedWorkout,
  RunDistanceUnit,
  RunningPaceProfile,
  TempoHqLinkStatus,
} from './types/running';
import type {
  EquipmentKey,
  ExerciseDef,
  ExercisePreference,
  GymProfileId,
  MuscleGroup,
  SavedGymProfileId,
  SplitId,
  StartingWeightBaselines,
  StravaRunSummary,
  StravaStatus,
  Units,
  UserSettings,
  Workout,
} from './types/workout';
import { TrainView } from './views/TrainView';
import type { DesktopSettingsSectionId } from './views/SettingsView';

const CoachView = lazy(() =>
  import('./views/CoachView').then((m) => ({ default: m.CoachView }))
);
const HistoryView = lazy(() =>
  import('./views/HistoryView').then((m) => ({ default: m.HistoryView }))
);
const PtView = lazy(() =>
  import('./views/PtView').then((m) => ({ default: m.PtView }))
);
const PlanView = lazy(() =>
  import('./views/PlanView').then((m) => ({ default: m.PlanView }))
);
const ProgressView = lazy(() =>
  import('./views/ProgressView').then((m) => ({ default: m.ProgressView }))
);
const SettingsView = lazy(() =>
  import('./views/SettingsView').then((m) => ({ default: m.SettingsView }))
);

type TabId = 'train' | 'plan' | 'history' | 'progress' | 'settings' | 'coach' | 'pt';

const EMPTY_STRAVA_RUNS: StravaRunSummary[] = [];

export function App() {
  const [tab, setTab] = useState<TabId>('train');
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const settingsRef = useRef<UserSettings>(settings);
  settingsRef.current = settings;
  const [workouts, setWorkouts] = useState<Workout[]>(() => loadWorkouts());
  const [preferences, setPreferences] = useState<Record<string, ExercisePreference>>(() =>
    loadPreferences()
  );
  const [customExercises, setCustomExercises] = useState<ExerciseDef[]>(() =>
    loadCustomExercises()
  );
  const [customMuscles, setCustomMuscles] = useState<MuscleGroup[]>(
    () => loadCustomMuscles() as MuscleGroup[]
  );
  const [plannedWorkouts, setPlannedWorkouts] = useState<PlannedWorkout[]>(() =>
    loadPlannedWorkouts()
  );
  const [athleteCoachLinks, setAthleteCoachLinks] = useState<CoachAthleteLink[]>([]);
  const [practitionerPreview, setPractitionerPreview] = useState<boolean>(() =>
    isPractitionerPreviewEnabled()
  );
  const [pendingCoachInviteCode, setPendingCoachInviteCode] = useState<string | null>(() =>
    getPendingCoachInviteCode()
  );
  const [acceptingCoachInvite, setAcceptingCoachInvite] = useState(false);
  const [activePtPlanToken, setActivePtPlanToken] = useState<string | null>(() =>
    getPendingPtPlanToken()
  );
  const [requestedTrainDayKey, setRequestedTrainDayKey] = useState<string | null>(null);
  const [requestedPlannedWorkoutId, setRequestedPlannedWorkoutId] = useState<string | null>(null);
  const [requestedOpenSchedule, setRequestedOpenSchedule] = useState(false);
  const [requestedSettingsSection, setRequestedSettingsSection] =
    useState<DesktopSettingsSectionId | null>(null);
  const { permission: notifPermission } = useNotificationStatus();
  const [dismissedReminderIds, setDismissedReminderIds] = useState<Set<string>>(() => new Set());
  const [reminderNowMs, setReminderNowMs] = useState<number>(() => Date.now());
  const [stravaStatus, setStravaStatus] = useState<StravaStatus>(() => loadStravaStatus());
  const [stravaRuns, setStravaRuns] = useState<StravaRunSummary[]>(() => loadStravaRuns());
  const [intervalsStatus, setIntervalsStatus] = useState<IntervalsStatus>(() =>
    loadIntervalsStatus()
  );
  const [garminStatus, setGarminStatus] = useState<GarminStatus>(() =>
    loadGarminStatus()
  );
  const [garminRuns, setGarminRuns] = useState<StravaRunSummary[]>(() =>
    loadGarminRuns()
  );
  const garminAutoSyncGuardRef = useRef<{
    sig: string;
    ts: number;
    inFlight: boolean;
    rateLimitedUntilMs: number;
  }>({ sig: '', ts: 0, inFlight: false, rateLimitedUntilMs: 0 });
  const garminStrengthGenContextRef = useRef<{
    workouts: Workout[];
    preferences: Record<string, ExercisePreference>;
    customExercises: ExerciseDef[];
    stravaRuns: StravaRunSummary[];
    customMuscles: MuscleGroup[];
    exerciseMap: Record<string, ExerciseDef>;
  }>({
    workouts,
    preferences,
    customExercises,
    stravaRuns,
    customMuscles,
    exerciseMap: {},
  });
  const plannedWorkoutsRef = useRef<PlannedWorkout[]>(plannedWorkouts);
  plannedWorkoutsRef.current = plannedWorkouts;
  const [wearableStatuses, setWearableStatuses] = useState<AllWearableStatuses>(() =>
    loadWearableStatuses()
  );
  const [tempoHqStatus, setTempoHqStatus] = useState<TempoHqLinkStatus>(
    DEFAULT_TEMPOHQ_STATUS
  );
  const [hasPendingTempoHqToken, setHasPendingTempoHqToken] = useState<boolean>(() =>
    Boolean(loadPendingTempoHqToken())
  );
  const tempoHqAutoSyncedRef = useRef<string | null>(null);
  const tempoHqStatusCacheRef = useRef<{
    userId: string;
    status: TempoHqLinkStatus;
  } | null>(null);
  const tempoHqStatusInFlightRef = useRef<{
    userId: string;
    promise: Promise<TempoHqLinkStatus>;
  } | null>(null);
  const tempoHqStatusRef = useRef<TempoHqLinkStatus>(tempoHqStatus);
  tempoHqStatusRef.current = tempoHqStatus;
  const [stravaMessage, setStravaMessage] = useState<string | null>(null);

  const [activeDraft, setActiveDraft] = useState<Workout | null>(() => loadActiveDraft());
  const activeDraftRef = useRef<Workout | null>(activeDraft);
  activeDraftRef.current = activeDraft;
  const [isWorkoutFullscreen, setIsWorkoutFullscreen] = useState<boolean>(() =>
    Boolean(activeDraft)
  );

  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userCreatedAt, setUserCreatedAt] = useState<string | null>(null);
  const [nativeOAuthBounceHref, setNativeOAuthBounceHref] = useState<string | null>(null);
  const nativeOAuthBouncedRef = useRef(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'signed_out'
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => loadSyncQueue().length
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadLastSyncedAt());
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [confirmMinimizedCancel, setConfirmMinimizedCancel] = useState(false);
  const isInitialOnboardingRef = useRef<boolean>(
    !isOnboarded() &&
      workouts.length === 0 &&
      new Date(settings.updatedAt).getTime() === 0
  );
  const [showOnboarding, setShowOnboarding] = useState<boolean>(
    () => isInitialOnboardingRef.current
  );
  const [showWhatsNew, setShowWhatsNew] = useState<boolean>(() =>
    shouldShowWhatsNew(
      loadLastSeenRelease(),
      LATEST_RELEASE.version,
      isInitialOnboardingRef.current
    )
  );
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const pwaUpdaterRef = useRef<PwaUpdaterControls | null>(null);
  const dismissedStravaMatchIdsRef = useRef<Set<string>>(new Set());
  const [demoMode, setDemoMode] = useState(false);
  const demoModeRef = useRef(false);
  demoModeRef.current = demoMode;
  const [demoCoachData, setDemoCoachData] = useState<DemoCoachData | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [trialStartedAt, setTrialStartedAt] = useState<string | null>(() =>
    loadTrialStartedAt()
  );
  const [trialNowMs, setTrialNowMs] = useState(() => Date.now());
  const [showTrialAuthModal, setShowTrialAuthModal] = useState(false);
  const [showInstallPhoneModal, setShowInstallPhoneModal] = useState(false);
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [billingModalAction, setBillingModalAction] = useState<
    'switch-annual' | 'gift' | 'pt-upgrade' | null
  >(null);
  const [ptGateFeatureLabel, setPtGateFeatureLabel] = useState<string | null>(null);
  const pendingPtGateActionRef = useRef<(() => void) | null>(null);
  const [entitlements, setEntitlements] = useState<UserEntitlements>({
    ...DEFAULT_ENTITLEMENTS,
  });
  const [billingConfig, setBillingConfig] = useState<StripeBillingConfig>({
    ...DEFAULT_STRIPE_BILLING_CONFIG,
  });
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  } | null>(null);
  const realSnapshotRef = useRef<{
    settings: UserSettings;
    workouts: Workout[];
    preferences: Record<string, ExercisePreference>;
    plannedWorkouts: PlannedWorkout[];
    stravaRuns: StravaRunSummary[];
    activeDraft: Workout | null;
    tab: TabId;
  } | null>(null);

  const resetLocalReactState = useCallback(() => {
    setSettings({ ...DEFAULT_SETTINGS, equipment: { ...DEFAULT_SETTINGS.equipment } });
    setWorkouts([]);
    setPreferences({});
    setCustomExercises([]);
    setCustomMuscles(['chest', 'back', 'quads', 'core']);
    setPlannedWorkouts([]);
    setAthleteCoachLinks([]);
    setActiveDraft(null);
    setIsWorkoutFullscreen(false);
    setConfirmMinimizedCancel(false);
    dismissedStravaMatchIdsRef.current.clear();
    setStravaStatus({
      configured: false,
      connected: false,
      athleteId: null,
      athleteName: null,
      scope: null,
      connectedAt: null,
    });
    setStravaRuns([]);
    setIntervalsStatus({
      connected: false,
      athleteId: null,
      athleteName: null,
      authMode: null,
      oauthConfigured: false,
      connectedAt: null,
    });
    setGarminStatus({ ...DEFAULT_GARMIN_STATUS });
    setGarminRuns([]);
    setEntitlements({ ...DEFAULT_ENTITLEMENTS });
    setBillingConfig({ ...DEFAULT_STRIPE_BILLING_CONFIG });
    setPendingSyncCount(0);
    setLastSyncedAt(null);
    setUserCreatedAt(null);
  }, []);

  const exerciseMap = useMemo(
    () => buildExerciseMap(customExercises),
    [customExercises]
  );

  useEffect(() => {
    if (isNativePlatform()) {
      void initNativeNotifications();
    }
  }, []);

  useEffect(() => {
    if (!isNativePlatform()) return;
    return subscribeNativeNotificationAction((event) => {
      if (event.actionId === 'tap' && event.extra?.kind === 'workout_reminder') {
        if (activeDraftRef.current) return;
        const sport = event.extra.sport;
        setTab(sport === 'run' || sport === 'bike' ? 'plan' : 'train');
      }
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setReminderNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const upcomingReminderCount = useMemo(
    () => buildUpcomingNativeReminders(plannedWorkouts, reminderNowMs).length,
    [plannedWorkouts, reminderNowMs]
  );

  const reminderSyncSignature = useMemo(
    () =>
      plannedWorkouts
        .filter((pw) => pw.status === 'planned' && pw.reminderEnabled)
        .map(
          (pw) =>
            `${pw.id}|${pw.scheduledDate}|${pw.reminderTime ?? '07:00'}|${pw.title}|${pw.sport}|${pw.notes ?? ''}|${pw.strengthSnapshot?.exercises?.length ?? 0}`
        )
        .join(';'),
    [plannedWorkouts]
  );

  useEffect(() => {
    if (!isNativePlatform() || demoMode || notifPermission !== 'granted') return;
    void syncScheduledWorkoutReminders(plannedWorkouts);
  }, [reminderSyncSignature, notifPermission, demoMode, plannedWorkouts]);

  useEffect(() => {
    if (!isNativePlatform() || demoMode) return;
    const weeklyPrefs = settings.weeklyDigest;
    const enabled = Boolean(weeklyPrefs?.weeklyRecapNotificationEnabled);
    if (!enabled || notifPermission !== 'granted') {
      void syncWeeklyRecapNotification(false, null);
      return;
    }
    const digest = computeWeeklyDigestData({
      workouts,
      plannedWorkouts,
      stravaRuns,
      settings,
      customExercises,
    });
    const payload = buildWeeklyStrengthRecapNotification(digest, {
      dayOfWeek: weeklyPrefs?.dayOfWeek ?? 0,
      hour: weeklyPrefs?.hour ?? 18,
    });
    void syncWeeklyRecapNotification(true, payload);
  }, [
    demoMode,
    notifPermission,
    workouts,
    plannedWorkouts,
    stravaRuns,
    settings,
    customExercises,
  ]);

  const dueReminderWorkouts = useMemo(() => {
    const due = checkDueInAppReminders(plannedWorkouts, new Date(reminderNowMs));
    return due.filter((pw) => !dismissedReminderIds.has(pw.id));
  }, [plannedWorkouts, reminderNowMs, dismissedReminderIds]);

  useEffect(() => {
    if (dueReminderWorkouts.length === 0 || typeof window === 'undefined') return;
    const todayStr = toLocalDateString(new Date(reminderNowMs));
    let notified: Record<string, string> = {};
    try {
      const raw = window.localStorage.getItem('foundry_notified_reminders_v1');
      if (raw) notified = JSON.parse(raw) as Record<string, string>;
    } catch {
      notified = {};
    }
    let changed = false;
    for (const pw of dueReminderWorkouts) {
      if (notified[pw.id] !== todayStr) {
        notified[pw.id] = todayStr;
        changed = true;
        showScheduledReminderBrowserNotification(pw).catch(() => {});
      }
    }
    if (changed) {
      try {
        window.localStorage.setItem('foundry_notified_reminders_v1', JSON.stringify(notified));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [dueReminderWorkouts, reminderNowMs]);

  useEffect(() => {
    pwaUpdaterRef.current = initPwaUpdater(() => {
      setUpdateAvailable(true);
      setUpdateDismissed(false);
    });
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
        }
      );
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  useEffect(() => {
    if (!userId) {
      setEntitlements({ ...DEFAULT_ENTITLEMENTS });
      return;
    }
    const cached = loadCachedEntitlements(userId);
    if (cached) setEntitlements(cached);
    void fetchUserEntitlements(userId).then(setEntitlements);
    if (isExternalWebBillingAllowed()) {
      void fetchStripeBillingConfig().then(setBillingConfig);
    }
  }, [userId]);

  useEffect(() => {
    captureReferralCodeFromUrl();
    captureGiftCodeFromUrl();
    setPractitionerPreview(capturePractitionerPreviewFromUrl());
    const inviteCode = captureCoachInviteFromUrl();
    if (inviteCode) setPendingCoachInviteCode(inviteCode);
    const ptToken = capturePtPlanTokenFromUrl();
    if (ptToken) setActivePtPlanToken(ptToken);
  }, []);

  useEffect(() => {
    if (!userId) return;
    const pendingGiftCode = getPendingGiftCode();
    if (!pendingGiftCode) return;

    let cancelled = false;
    void redeemGiftCode(pendingGiftCode)
      .then(async (res) => {
        if (cancelled) return;
        if (
          res.redeemed ||
          res.reason === 'already_unlocked' ||
          res.reason === 'already_redeemed' ||
          res.reason === 'invalid' ||
          res.reason === 'refunded'
        ) {
          clearPendingGiftCode();
        }
        const next = await fetchUserEntitlements(userId);
        if (!cancelled) setEntitlements(next);
        if (!cancelled && res.redeemed) {
          setStravaMessage(
            res.senderName
              ? `Gift from ${res.senderName} claimed! Lifetime Foundry App Unlock is now active.`
              : 'Gift claimed! Lifetime Foundry App Unlock is now active on your account.'
          );
        } else if (!cancelled && res.reason === 'already_unlocked') {
          setStravaMessage(
            'Your account already has Lifetime App Unlock — share that gift link with someone else!'
          );
        }
      })
      .catch(() => {
        // Keep pending gift code for retry on next authenticated load
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const pendingRefCode = getPendingReferralCode();
    if (!pendingRefCode) return;

    let cancelled = false;
    void claimReferralCode(pendingRefCode)
      .then(async (res) => {
        if (cancelled) return;
        if (res.claimed || res.alreadyReferred || res.reason) {
          clearPendingReferralCode();
        }
        const next = await fetchUserEntitlements(userId);
        if (!cancelled) setEntitlements(next);
        if (!cancelled && res.claimed) {
          setStravaMessage(
            "Friend invite applied! You'll get 3 months of Sync Pass free when you unlock Foundry."
          );
        }
      })
      .catch(() => {
        // Keep pending referral code in storage so next authenticated session retries cleanly
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const connectToken = params.get('tempohq_connect');
    if (connectToken && connectToken.trim()) {
      savePendingTempoHqToken(connectToken.trim());
      setHasPendingTempoHqToken(true);
      params.delete('tempohq_connect');
      const cleanSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`
      );
      if (!userId) {
        setShowOnboarding(false);
        setShowTrialAuthModal(true);
      }
    }
  }, [userId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const billingStatus = params.get('billing');
    if (!billingStatus) return;
    params.delete('billing');
    const cleanSearch = params.toString();
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`
    );
    if (billingStatus === 'success') {
      if (userId) void fetchUserEntitlements(userId).then(setEntitlements);
      setStravaMessage('Payment confirmed! Your Foundry account has been updated.');
    } else if (billingStatus === 'cancel') {
      setStravaMessage('Checkout canceled — your account remains unchanged.');
    } else if (billingStatus === 'switch-annual') {
      setBillingModalAction('switch-annual');
      setShowBillingModal(true);
    } else if (billingStatus === 'manage' || billingStatus === 'unlock') {
      setBillingModalAction(null);
      setShowBillingModal(true);
    } else if (billingStatus === 'gift') {
      setBillingModalAction('gift');
      setShowBillingModal(true);
    } else if (billingStatus === 'gift_success') {
      setBillingModalAction('gift');
      setShowBillingModal(true);
      setStravaMessage('Gift purchased! Your gift claim link is ready below and has been emailed.');
    }
  }, [userId]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', settings.theme === 'dark' ? '#0B0D12' : '#F4F6FA');
    }
  }, [settings.theme]);

  useEffect(() => {
    if (!stravaMessage) return;
    const t = window.setTimeout(() => setStravaMessage(null), 5000);
    return () => window.clearTimeout(t);
  }, [stravaMessage]);

  const loadAthleteCoachLinks = useCallback(async (uid: string | null) => {
    if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      const res = await fetchCoachLinks(uid);
      setAthleteCoachLinks(res.asAthlete);
    } catch {
      // Non-fatal offline/no-coach state
    }
  }, []);

  const refreshIntervalsData = useCallback(async (uid: string | null) => {
    if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      const st = await fetchIntervalsStatus();
      setIntervalsStatus(st);
      saveIntervalsStatus(st);
    } catch {
      // Non-fatal offline / unconfigured state
    }
  }, []);

  const refreshGarminData = useCallback(async (uid: string | null) => {
    if (
      !GARMIN_BRIDGE_ENABLED ||
      !uid ||
      (typeof navigator !== 'undefined' && !navigator.onLine)
    ) {
      return;
    }
    try {
      const st = await fetchGarminStatus();
      setGarminStatus(st);
      saveGarminStatus(st);
      if (st.connected) {
        const rawActs = await fetchRecentGarminActivities(30);
        const mapped = mapGarminActivitiesToRunSummaries(rawActs);
        setGarminRuns(mapped);
        saveGarminRuns(mapped);
      } else {
        setGarminRuns([]);
        saveGarminRuns([]);
      }
    } catch {
      // Non-fatal: garmin-bridge may not be deployed or configured yet
    }
  }, []);

  const refreshWearablesData = useCallback(async (uid: string | null) => {
    if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      const st = await fetchWearableStatuses();
      const nativeProvider = getNativeHealthProvider();
      setWearableStatuses((prev) => {
        const preserveNative =
          settingsRef.current.nativeHealthSyncEnabled &&
          nativeProvider != null &&
          prev.latestRecovery?.provider === nativeProvider &&
          (!st.latestRecovery || st.latestRecovery.recordedDate <= prev.latestRecovery.recordedDate);
        const merged: AllWearableStatuses = preserveNative
          ? { ...st, latestRecovery: prev.latestRecovery }
          : st;
        saveWearableStatuses(merged);
        return merged;
      });
    } catch {
      // Non-fatal: wearables-bridge may not be configured yet
    }
  }, []);

  const refreshStravaData = useCallback(
    async (uid: string | null, includeRuns: boolean) => {
      if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      try {
        const status = await fetchStravaStatus();
        setStravaStatus(status);
        saveStravaStatus(status);
        if (status.connected && includeRuns) {
          const runs = await fetchRecentStravaRuns(30, true);
          setStravaRuns(runs);
          saveStravaRuns(runs);
        }
      } catch {
        // Non-fatal: keep cached Strava status/runs offline
      }
    },
    []
  );

  const enterDemoMode = useCallback(() => {
    if (!demoModeRef.current) {
      realSnapshotRef.current = {
        settings,
        workouts,
        preferences,
        plannedWorkouts,
        stravaRuns,
        activeDraft,
        tab,
      };
    }
    const demo = buildInvestorDemoDataset();
    setSettings(demo.settings);
    setWorkouts(demo.workouts);
    setPreferences(demo.preferences);
    setPlannedWorkouts(demo.plannedWorkouts);
    setStravaRuns(demo.stravaRuns);
    setDemoCoachData(demo.coachData);
    setActiveDraft(null);
    setIsWorkoutFullscreen(false);
    setConfirmMinimizedCancel(false);
    setShowOnboarding(false);
    setShowWhatsNew(false);
    setStravaMessage(null);
    demoModeRef.current = true;
    setDemoMode(true);
    setTab('train');
  }, [settings, workouts, preferences, plannedWorkouts, stravaRuns, activeDraft, tab, setTab]);

  const exitDemoMode = useCallback(() => {
    const snap = realSnapshotRef.current;
    if (snap) {
      setSettings(snap.settings);
      setWorkouts(snap.workouts);
      setPreferences(snap.preferences);
      setPlannedWorkouts(snap.plannedWorkouts);
      setStravaRuns(snap.stravaRuns);
      setActiveDraft(snap.activeDraft);
      setTab(snap.tab);
      realSnapshotRef.current = null;
    } else {
      setSettings(loadSettings());
      setWorkouts(loadWorkouts());
      setPreferences(loadPreferences());
      setPlannedWorkouts(loadPlannedWorkouts());
      setStravaRuns(loadStravaRuns());
      setActiveDraft(loadActiveDraft());
    }
    demoModeRef.current = false;
    setDemoMode(false);
    setDemoCoachData(null);
    setIsWorkoutFullscreen(false);
    setConfirmMinimizedCancel(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('demo')) {
        url.searchParams.delete('demo');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }
  }, [setTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1') {
      enterDemoMode();
    }
    // Run once on initial mount for deep links like ?demo=1
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canUseCloudSyncRef = useRef<boolean>(true);
  const runSync = useCallback(
    async (
      uid: string | null,
      pull = false,
      options?: { protectRemoteSettingsIfUnowned?: boolean }
    ) => {
      if (demoModeRef.current) return;
      if (!uid) {
        setSyncStatus(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'signed_out'
        );
        return;
      }
      if (!canUseCloudSyncRef.current) {
        setSyncStatus('signed_out');
        setPendingSyncCount(loadSyncQueue().length);
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        setPendingSyncCount(loadSyncQueue().length);
        return;
      }

      setSyncStatus('syncing');
      try {
        if (pull) {
          const merged = await pullAndMergeCloud(uid, options);
          let effectiveSettings = merged.settings;
          const pendingOnboarding = consumePendingOnboarding();
          if (pendingOnboarding && merged.workouts.length === 0) {
            effectiveSettings = applyPendingOnboardingToSettings(
              merged.settings,
              pendingOnboarding
            );
            saveSettings(effectiveSettings);
            enqueueSyncOp({ type: 'upsert_settings', payload: effectiveSettings });
            await flushSyncQueue(uid);
          }
          settingsRef.current = effectiveSettings;
          setSettings((prev) =>
            JSON.stringify(prev) === JSON.stringify(effectiveSettings)
              ? prev
              : effectiveSettings
          );
          setWorkouts(merged.workouts);
          setPreferences(merged.preferences);
          setCustomExercises(merged.customExercises);
          setPlannedWorkouts(merged.plannedWorkouts);
          const enduranceEnabled = hasEnduranceFeatures(effectiveSettings);
          refreshStravaData(uid, enduranceEnabled);
          void loadAthleteCoachLinks(uid);
          void refreshWearablesData(uid);
          void refreshGarminData(uid);
          if (enduranceEnabled) {
            void refreshIntervalsData(uid);
          }
        } else {
          const res = await flushSyncQueue(uid);
          if (res.error) throw new Error(res.error);
        }
        setPendingSyncCount(loadSyncQueue().length);
        setLastSyncedAt(loadLastSyncedAt());
        setSyncStatus('synced');
      } catch {
        setPendingSyncCount(loadSyncQueue().length);
        setSyncStatus('error');
      }
    },
    [
      refreshStravaData,
      loadAthleteCoachLinks,
      refreshIntervalsData,
      refreshGarminData,
      refreshWearablesData,
    ]
  );

  // Supabase Auth listener
  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;

    let lastSyncedUid: string | null = null;
    const handleAuthenticatedUser = (uid: string) => {
      if (demoModeRef.current) return;
      const existingOwner = loadOwnerUserId();
      const isFreshUnownedSignIn = !existingOwner;
      if (shouldResetLocalCacheForUser(existingOwner, uid)) {
        clearLocalUserData();
        resetLocalReactState();
      }
      saveOwnerUserId(uid);
      markOnboarded();
      setShowOnboarding(false);
      setShowTrialAuthModal(false);
      lastSyncedUid = uid;
      runSync(uid, true, { protectRemoteSettingsIfUnowned: isFreshUnownedSignIn });
    };

    sb.auth
      .getSession()
      .then(({ data }) => {
        const u = data.session?.user ?? null;
        setUserId(u?.id ?? null);
        setUserEmail(u?.email ?? null);
        setUserCreatedAt(u?.created_at ?? null);
        if (u?.id && lastSyncedUid !== u.id) {
          handleAuthenticatedUser(u.id);
        }
      })
      .finally(() => {
        setAuthReady(true);
      });

    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      const u = session?.user ?? null;
      setUserId(u?.id ?? null);
      setUserEmail(u?.email ?? null);
      setUserCreatedAt(u?.created_at ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
        setTab('settings');
      }
      if (u?.id) {
        if (
          (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') &&
          lastSyncedUid === u.id
        ) {
          return;
        }
        handleAuthenticatedUser(u.id);
      } else {
        lastSyncedUid = null;
        setSyncStatus(navigator.onLine ? 'signed_out' : 'offline');
      }
    });

    return () => sub.subscription.unsubscribe();
  }, [runSync, resetLocalReactState]);

  useEffect(() => {
    return registerNativeDeepLinkHandler((incomingUrl) => {
      void handleNativeOAuthCallbackUrl(incomingUrl);
    });
  }, []);

  useEffect(() => {
    if (!authReady || userId || demoMode || !isSupabaseConfigured || showOnboarding) return;
    if (!trialStartedAt) {
      const nowIso = new Date().toISOString();
      setTrialStartedAt(nowIso);
      saveTrialStartedAt(nowIso);
    }
  }, [authReady, userId, demoMode, showOnboarding, trialStartedAt]);

  const hasFreePtPatientLink = athleteCoachLinks.some(
    (l) => l.accessScope === 'pt_patient_free' && l.status === 'active'
  );
  const ptTrialTickActive = Boolean(
    hasFreePtPatientLink &&
      !entitlements.appUnlocked &&
      settings.ptFullAppTrialStartedAt
  );

  useEffect(() => {
    if (!ptTrialTickActive && (userId || demoMode || !trialStartedAt)) return;
    const refresh = () => setTrialNowMs(Date.now());
    const id = window.setInterval(refresh, 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [userId, demoMode, trialStartedAt, ptTrialTickActive]);

  const trialStatus = computeTrialStatus({
    userId,
    demoMode,
    isCloudConfigured: isSupabaseConfigured,
    trialStartedAt,
    isNative: isNativePlatform(),
    nowMs: trialNowMs,
  });

  const entitlementAccess = resolveEntitlementAccess({
    entitlements,
    trialStatus,
    hasFreePtPatientLink,
    ptFullAppTrialStartedAt: settings.ptFullAppTrialStartedAt ?? null,
    userCreatedAt,
    isNative: isNativePlatform(),
    nowMs: trialNowMs,
  });
  canUseCloudSyncRef.current = entitlementAccess.canUseCloudSync;

  const handleTriggerNativeInstall = async (): Promise<boolean> => {
    if (!deferredInstallPrompt) return false;
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      setDeferredInstallPrompt(null);
      return choice.outcome === 'accepted';
    } catch {
      return false;
    }
  };

  // Handle Strava and Garmin OAuth callbacks via web URL or native deep link
  const processExternalOAuthParams = useCallback((params: URLSearchParams, cleanBrowserHistory: boolean) => {
    const code = params.get('code');
    const state = params.get('state');
    const scope = params.get('scope') ?? undefined;
    const oauthErr = params.get('error');

    const isStrava = state === 'foundry_strava' || Boolean(state?.startsWith('foundry_strava:'));
    const isGarmin = isGarminOAuthState(state);
    const isWearable = isWearableOAuthState(state);
    if (!isStrava && !isGarmin && !isWearable) return;

    // Web-to-app trampoline: if an OAuth flow started in the native iOS/Android app
    // and landed in mobile Safari/Chrome without a web session, bounce back via custom scheme.
    if (
      cleanBrowserHistory &&
      !isNativePlatform() &&
      code &&
      !userId &&
      authReady
    ) {
      const bounceHref = `com.foundrylift.app://auth-callback${window.location.search}`;
      setNativeOAuthBounceHref(bounceHref);
      if (!nativeOAuthBouncedRef.current) {
        nativeOAuthBouncedRef.current = true;
        window.location.assign(bounceHref);
      }
      return;
    }

    if (cleanBrowserHistory) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    void closeExternalAuthBrowser();
    setTab('settings');

    if (oauthErr) {
      setStravaMessage(
        `${
          isGarmin ? 'Garmin Connect' : isWearable ? 'Wearable' : 'Strava'
        } authorization canceled (${oauthErr}).`
      );
      return;
    }

    if (!code) return;

    if (isWearable && state) {
      const wProvider = parseWearableOAuthProvider(state);
      if (wProvider) {
        exchangeWearableCode(wProvider, code, state)
          .then((st) => {
            setWearableStatuses(st);
            saveWearableStatuses(st);
            setStravaMessage(`Connected ${wProvider.toUpperCase()} watch/recovery sync!`);
          })
          .catch((err) => {
            setStravaMessage(
              err instanceof Error ? err.message : 'Wearable connection failed'
            );
          });
      }
      return;
    }

    if (isGarmin && state) {
      exchangeGarminCode(code, state)
        .then((status) => {
          setGarminStatus(status);
          saveGarminStatus(status);
          setStravaMessage('Connected to Garmin Connect!');
        })
        .catch((err) => {
          setStravaMessage(
            err instanceof Error ? err.message : 'Garmin connection failed'
          );
        });
      return;
    }

    exchangeStravaCode(code, scope, state)
      .then(async (status) => {
        setStravaStatus(status);
        saveStravaStatus(status);
        const latestSettings = loadSettings();
        if (hasEnduranceFeatures(latestSettings)) {
          const runs = await fetchRecentStravaRuns(30, true);
          setStravaRuns(runs);
          saveStravaRuns(runs);
        }
        setStravaMessage(`Connected to Strava as ${status.athleteName ?? 'Athlete'}!`);
      })
      .catch((err) => {
        setStravaMessage(
          err instanceof Error ? err.message : 'Strava connection failed'
        );
      });
  }, [userId, authReady]);

  useEffect(() => {
    if (!userId) return;
    processExternalOAuthParams(new URLSearchParams(window.location.search), true);
    return registerNativeDeepLinkHandler((incomingUrl) => {
      try {
        const parsed = new URL(incomingUrl);
        processExternalOAuthParams(parsed.searchParams, false);
      } catch {
        // Ignore malformed deep links
      }
    });
  }, [userId, processExternalOAuthParams]);

  useEffect(() => {
    const onOnline = () => runSync(userId, false);
    const onOffline = () => setSyncStatus('offline');
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && userId) {
        runSync(userId, false);
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId, runSync]);

  const navBackRef = useRef({
    tab,
    isWorkoutFullscreen: Boolean(activeDraft) && isWorkoutFullscreen,
  });
  navBackRef.current.tab = tab;
  navBackRef.current.isWorkoutFullscreen = Boolean(activeDraft) && isWorkoutFullscreen;

  useEffect(() => {
    const clearFallback = setRootBackFallback({
      canGoBack: () =>
        navBackRef.current.isWorkoutFullscreen || navBackRef.current.tab !== 'train',
      onBack: () => {
        if (navBackRef.current.isWorkoutFullscreen) {
          navBackRef.current.isWorkoutFullscreen = false;
          setIsWorkoutFullscreen(false);
          return true;
        }
        if (navBackRef.current.tab !== 'train') {
          navBackRef.current.tab = 'train';
          setTab('train');
          return true;
        }
        return false;
      },
    });
    const clearBrowser = installBrowserBackListener();
    const clearNative = registerNativeBackButtonHandler(handleBackAction);
    return () => {
      clearFallback();
      clearBrowser();
      clearNative();
    };
  }, []);

  useEffect(() => {
    notifyBackStateChanged();
  }, [tab, isWorkoutFullscreen, activeDraft]);

  const persistAndSyncSettings = useCallback(
    (stamped: UserSettings) => {
      if (demoModeRef.current) return;
      saveSettings(stamped);
      // Do not enqueue anonymous onboarding settings before a user signs in
      if (userId || loadOwnerUserId()) {
        const q = enqueueSyncOp({ type: 'upsert_settings', payload: stamped });
        setPendingSyncCount(q.length);
        if (userId) runSync(userId, false);
      }
    },
    [userId, runSync]
  );

  const commitSettings = useCallback(
    (next: UserSettings) => {
      const stamped = { ...next, updatedAt: new Date().toISOString() };
      settingsRef.current = stamped;
      setSettings(stamped);
      persistAndSyncSettings(stamped);
    },
    [persistAndSyncSettings]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      const updatedAt = new Date().toISOString();
      const next = { ...settingsRef.current, ...patch, updatedAt };
      settingsRef.current = next;
      setSettings((prev) => ({
        ...prev,
        ...patch,
        updatedAt,
      }));
      persistAndSyncSettings(next);
    },
    [persistAndSyncSettings]
  );

  const handleUpdateSettingsRef = useRef(handleUpdateSettings);
  handleUpdateSettingsRef.current = handleUpdateSettings;

  const handleSelectGymPreset = (preset: SavedGymProfileId) => {
    commitSettings({
      ...settings,
      activeGymProfile: preset,
      equipment: getGymProfileEquipment(settings, preset),
    });
  };

  const handleToggleEquipment = (key: EquipmentKey) => {
    commitSettings(
      applyEquipmentMutation(settings, { [key]: !settings.equipment[key] })
    );
  };

  const handleToggleEquipmentCategory = (keys: EquipmentKey[], enable: boolean) => {
    const patch: Partial<Record<EquipmentKey, boolean>> = {};
    for (const k of keys) patch[k] = enable;
    commitSettings(applyEquipmentMutation(settings, patch));
  };

  const handleResetGymProfile = (profile: SavedGymProfileId) => {
    commitSettings(resetGymProfileToDefault(settings, profile));
  };

  const handleUpdatePreference = (
    exerciseId: string,
    patch: Partial<ExercisePreference>
  ) => {
    const prev = preferences[exerciseId] ?? {
      exerciseId,
      pinned: false,
      excluded: false,
      personalNote: '',
      updatedAt: new Date().toISOString(),
    };
    const updated: ExercisePreference = {
      ...prev,
      ...patch,
      exerciseId,
      updatedAt: new Date().toISOString(),
    };
    const nextMap = { ...preferences, [exerciseId]: updated };
    setPreferences(nextMap);
    if (demoModeRef.current) return;
    savePreferences(nextMap);
    const q = enqueueSyncOp({ type: 'upsert_preference', payload: updated });
    setPendingSyncCount(q.length);
    if (userId) runSync(userId, false);
  };

  const handleSaveCustomExercise = (exercise: ExerciseDef) => {
    const stamped: ExerciseDef = {
      ...exercise,
      isCustom: true,
      updatedAt: new Date().toISOString(),
    };
    const exists = customExercises.some((e) => e.id === stamped.id);
    const next = exists
      ? customExercises.map((e) => (e.id === stamped.id ? stamped : e))
      : [...customExercises, stamped].sort((a, b) => a.name.localeCompare(b.name));
    setCustomExercises(next);
    if (demoModeRef.current) return;
    saveCustomExercises(next);
    const q = enqueueSyncOp({ type: 'upsert_custom_exercise', payload: stamped });
    setPendingSyncCount(q.length);
    if (userId) runSync(userId, false);
  };

  const handleDeleteCustomExercise = (exerciseId: string) => {
    const next = customExercises.filter((e) => e.id !== exerciseId);
    setCustomExercises(next);
    if (demoModeRef.current) return;
    saveCustomExercises(next);
    const q = enqueueSyncOp({ type: 'delete_custom_exercise', payload: { exerciseId } });
    setPendingSyncCount(q.length);
    if (userId) runSync(userId, false);
  };

  const handlePostToStrava = async (workout: Workout) => {
    if (demoModeRef.current) {
      setStravaMessage('Interactive Demo Mode — Strava uploads are disabled.');
      return;
    }
    if (!userId) {
      setStravaMessage('Sign in to Supabase in Settings before posting to Strava.');
      return;
    }
    // Ensure workout is synced first so the Edge Function can record strava_activity_id
    await runSync(userId, false);
    const cumulativeLifetimeVolume = computeCumulativeVolume(
      workouts.some((w) => w.id === workout.id) ? workouts : [workout, ...workouts]
    );
    const res = await postWorkoutToStrava(workout, exerciseMap, settings.units, {
      richSummary: settings.stravaRichSummary !== false,
      cumulativeLifetimeVolume,
    });
    if (res.stravaActivityId != null) {
      const updated: Workout = {
        ...workout,
        stravaActivityId: res.stravaActivityId,
        updatedAt: new Date().toISOString(),
      };
      setWorkouts((prev) => {
        const next = prev.map((w) => (w.id === workout.id ? updated : w));
        saveWorkouts(next);
        return next;
      });
      const q = enqueueSyncOp({ type: 'upsert_workout', payload: updated });
      setPendingSyncCount(q.length);
      void runSync(userId, false);
    }
    if (res.pending) {
      setStravaMessage('Uploaded to Strava — processing exercises now.');
    } else if (res.alreadyPosted) {
      setStravaMessage('Already posted on Strava!');
    } else if (res.structured) {
      setStravaMessage('Posted structured workout to Strava!');
    } else {
      setStravaMessage('Workout posted to Strava!');
    }
  };

  const handleConnectStrava = async () => {
    if (demoModeRef.current) {
      setStravaMessage('Interactive Demo Mode — external Strava auth is disabled.');
      return;
    }
    const redirectUri = isNativePlatform()
      ? 'foundrylift://auth-callback'
      : `${window.location.origin}${window.location.pathname}`;
    const url = await getStravaAuthorizeUrl(redirectUri);
    await openExternalAuthUrl(url);
  };

  const handleDisconnectStrava = async () => {
    const status = await disconnectStrava();
    setStravaStatus(status);
    saveStravaStatus(status);
    setStravaRuns([]);
    saveStravaRuns([]);
    setStravaMessage('Disconnected Strava.');
  };

  const handleRefreshStravaRuns = async () => {
    if (demoModeRef.current) {
      setStravaMessage('Interactive Demo Mode includes 10 pre-loaded sample runs.');
      return;
    }
    const runs = await fetchRecentStravaRuns(30, true);
    setStravaRuns(runs);
    saveStravaRuns(runs);
    const visible = filterStravaActivitiesBySettings(runs, loadSettings());
    const bikeCount = visible.filter((r) => getStravaActivitySport(r) === 'bike').length;
    const runCount = visible.length - bikeCount;
    if (bikeCount > 0 && runCount > 0) {
      setStravaMessage(
        `Synced ${visible.length} Strava activities (${runCount} run${
          runCount === 1 ? '' : 's'
        }, ${bikeCount} ride${bikeCount === 1 ? '' : 's'}) (30d).`
      );
    } else if (bikeCount > 0) {
      setStravaMessage(
        `Synced ${bikeCount} Strava ride${bikeCount === 1 ? '' : 's'} (30d).`
      );
    } else {
      setStravaMessage(`Synced ${runCount} Strava run${runCount === 1 ? '' : 's'} (30d).`);
    }
  };

  const handleConnectIntervals = async (apiKey: string, athleteId = '0') => {
    const status = await connectIntervalsApiKey(apiKey, athleteId);
    setIntervalsStatus(status);
    saveIntervalsStatus(status);
    setStravaMessage(`Connected Watch Sync (${status.athleteName ?? 'Intervals.icu'})!`);
  };

  const handleDisconnectIntervals = async () => {
    const status = await disconnectIntervals();
    setIntervalsStatus(status);
    saveIntervalsStatus(status);
    setStravaMessage('Disconnected Watch Sync.');
  };

  const handlePushRunToIntervals = async (workout: PlannedWorkout) => {
    const effectiveUnit =
      settings.runDistanceUnit ?? (settings.units === 'kg' ? 'km' : 'mi');
    const res = await pushPlannedRunToIntervals(
      workout,
      effectiveUnit,
      settings.runningPaceProfile ?? null,
      settings.cyclingFtpWatts ?? null
    );
    if (res.intervalsEventId != null) {
      const updated: PlannedWorkout = {
        ...workout,
        intervalsEventId: res.intervalsEventId,
        updatedAt: new Date().toISOString(),
      };
      handleSavePlannedWorkout(updated);
    }
  };

  const handleConnectGarmin = async () => {
    if (demoModeRef.current) {
      setStravaMessage('Interactive Demo Mode — external Garmin auth is disabled.');
      return;
    }
    const redirectUri = buildGarminRedirectUri(
      isNativePlatform(),
      window.location.origin,
      window.location.pathname
    );
    const url = await getGarminAuthorizeUrl(redirectUri);
    await openExternalAuthUrl(url);
  };

  const handleDisconnectGarmin = async () => {
    const status = await disconnectGarmin();
    setGarminStatus(status);
    saveGarminStatus(status);
    setGarminRuns([]);
    saveGarminRuns([]);
    setStravaMessage('Disconnected Garmin Connect.');
  };

  const handlePushRunToGarmin = async (workout: PlannedWorkout) => {
    const fallbackStrengthSnapshot =
      workout.sport === 'strength' && !workout.strengthSnapshot && workout.strengthDayKey
        ? generateWorkout({
            splitId: settingsRef.current.activeSplit,
            settings: settingsRef.current,
            dayKey: workout.strengthDayKey,
            completedWorkouts: workouts,
            preferences,
            customExercises,
            stravaRuns,
            customMuscles,
          })
        : null;
    const res = await pushPlannedWorkoutToGarmin(workout, {
      paceProfile: settingsRef.current.runningPaceProfile ?? null,
      cyclingFtpWatts: settingsRef.current.cyclingFtpWatts ?? null,
      units: settingsRef.current.units,
      exerciseMap,
      fallbackStrengthSnapshot,
    });
    if (res.garminWorkoutId != null || res.garminScheduleId != null) {
      const updated: PlannedWorkout = {
        ...workout,
        ...(fallbackStrengthSnapshot ? { strengthSnapshot: fallbackStrengthSnapshot } : {}),
        garminWorkoutId: res.garminWorkoutId,
        garminScheduleId: res.garminScheduleId,
        garminSyncedHash: res.garminSyncedHash ?? null,
        updatedAt: new Date().toISOString(),
      };
      handleSavePlannedWorkout(updated);
    }
  };

  const handlePushStrengthPreviewToGarmin = async (previewWorkout: Workout) => {
    const todayStr = toLocalDateString(new Date());
    const existing = plannedWorkoutsRef.current.find(
      (pw) =>
        pw.status === 'planned' &&
        pw.sport === 'strength' &&
        pw.scheduledDate === todayStr &&
        pw.strengthDayKey === previewWorkout.dayKey
    );
    const nowIso = new Date().toISOString();
    const target: PlannedWorkout = existing
      ? {
          ...existing,
          title: previewWorkout.title,
          strengthSnapshot: previewWorkout,
          updatedAt: nowIso,
        }
      : {
          id: `pw-garmin-${previewWorkout.dayKey}-${todayStr}`,
          scheduledDate: todayStr,
          sport: 'strength',
          title: previewWorkout.title,
          notes: previewWorkout.notes ?? '',
          status: 'planned',
          strengthDayKey: previewWorkout.dayKey,
          strengthSnapshot: previewWorkout,
          updatedAt: nowIso,
        };
    const res = await pushPlannedWorkoutToGarmin(target, {
      units: settingsRef.current.units,
      exerciseMap,
      fallbackStrengthSnapshot: previewWorkout,
    });
    handleSavePlannedWorkout({
      ...target,
      garminWorkoutId: res.garminWorkoutId,
      garminScheduleId: res.garminScheduleId,
      garminSyncedHash: res.garminSyncedHash ?? null,
      updatedAt: new Date().toISOString(),
    });
  };

  const runGarminWindowSync = useCallback(
    async (force = false) => {
      if (
        !GARMIN_BRIDGE_ENABLED ||
        demoModeRef.current ||
        !userId ||
        !garminStatus.connected ||
        (typeof navigator !== 'undefined' && !navigator.onLine)
      ) {
        return;
      }
      const guard = garminAutoSyncGuardRef.current;
      if (!force && Date.now() < guard.rateLimitedUntilMs) return;

      const ctx = garminStrengthGenContextRef.current;
      const todayStr = toLocalDateString(new Date());
      const fallbackStrengthSnapshots: Record<string, Workout> = {};
      for (const pw of plannedWorkoutsRef.current) {
        if (
          pw.status === 'planned' &&
          pw.sport === 'strength' &&
          !pw.strengthSnapshot &&
          pw.strengthDayKey &&
          pw.scheduledDate >= todayStr
        ) {
          fallbackStrengthSnapshots[pw.id] = generateWorkout({
            splitId: settingsRef.current.activeSplit,
            settings: { ...settingsRef.current, defaultLineupMode: 'repeat' },
            dayKey: pw.strengthDayKey,
            completedWorkouts: ctx.workouts,
            preferences: ctx.preferences,
            customExercises: ctx.customExercises,
            stravaRuns: ctx.stravaRuns,
            customMuscles: ctx.customMuscles,
          });
        }
      }
      const plan = planGarminWindowSync({
        plannedWorkouts: plannedWorkoutsRef.current,
        todayStr,
        paceProfile: settingsRef.current.runningPaceProfile ?? null,
        cyclingFtpWatts: settingsRef.current.cyclingFtpWatts ?? null,
        units: settingsRef.current.units,
        exerciseMap: ctx.exerciseMap,
        fallbackStrengthSnapshots,
      });
      if (!plan.batchSignature) return;

      if (guard.inFlight) return;
      if (
        !force &&
        guard.sig === plan.batchSignature &&
        Date.now() - guard.ts < 10 * 60_000
      ) {
        return;
      }

      guard.inFlight = true;
      guard.sig = plan.batchSignature;
      guard.ts = Date.now();
      try {
        const timezone =
          typeof Intl !== 'undefined'
            ? Intl.DateTimeFormat().resolvedOptions().timeZone ||
              'America/Indiana/Indianapolis'
            : 'America/Indiana/Indianapolis';
        const res = await syncGarminWindowBatch({
          items: plan.toPush,
          unschedules: plan.toUnschedule,
          timezone,
        });

        if (res.rateLimited) {
          guard.rateLimitedUntilMs =
            Date.now() + Math.max(60, res.retryAfterSec ?? 1800) * 1000;
        }

        const unschedSet = new Set(res.unscheduledIds ?? []);
        const resultMap = new Map(
          (res.results ?? [])
            .filter((r) => !r.error && r.garminWorkoutId)
            .map((r) => [r.plannedWorkoutId, r])
        );
        if (unschedSet.size === 0 && resultMap.size === 0) return;

        const nowIso = new Date().toISOString();
        const updatedList: PlannedWorkout[] = [];
        const nextPlanned = plannedWorkoutsRef.current.map((pw) => {
          if (unschedSet.has(pw.id)) {
            const cleared: PlannedWorkout = {
              ...pw,
              garminWorkoutId: null,
              garminScheduleId: null,
              garminSyncedHash: null,
              updatedAt: nowIso,
            };
            updatedList.push(cleared);
            return cleared;
          }
          const matched = resultMap.get(pw.id);
          if (matched) {
            const fallbackSnap = fallbackStrengthSnapshots[pw.id];
            const synced: PlannedWorkout = {
              ...pw,
              ...(!pw.strengthSnapshot && fallbackSnap
                ? { strengthSnapshot: fallbackSnap }
                : {}),
              garminWorkoutId: matched.garminWorkoutId,
              garminScheduleId: matched.garminScheduleId,
              garminSyncedHash: matched.garminSyncedHash,
              updatedAt: nowIso,
            };
            updatedList.push(synced);
            return synced;
          }
          return pw;
        });

        setPlannedWorkouts(nextPlanned);
        savePlannedWorkouts(nextPlanned);
        let q = loadSyncQueue();
        for (const item of updatedList) {
          q = enqueueSyncOp({ type: 'upsert_planned_workout', payload: item });
        }
        setPendingSyncCount(q.length);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err ?? '');
        if (msg.includes('429') || msg.toLowerCase().includes('too many request')) {
          guard.rateLimitedUntilMs = Date.now() + 30 * 60_000;
        }
      } finally {
        guard.inFlight = false;
      }
    },
    [userId, garminStatus.connected]
  );

  useEffect(() => {
    if (
      !GARMIN_BRIDGE_ENABLED ||
      demoMode ||
      !userId ||
      !garminStatus.connected ||
      settings.garminAutoSync === false
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void runGarminWindowSync(false);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [
    demoMode,
    userId,
    garminStatus.connected,
    settings.garminAutoSync,
    settings.runningPaceProfile,
    settings.cyclingFtpWatts,
    plannedWorkouts,
    runGarminWindowSync,
  ]);

  const handleConnectWearable = async (provider: CloudWearableProvider) => {
    if (demoModeRef.current) {
      setStravaMessage('Interactive Demo Mode — external wearable auth is disabled.');
      return;
    }
    const redirectUri = buildWearableRedirectUri(
      isNativePlatform(),
      window.location.origin,
      window.location.pathname
    );
    const url = await getWearableAuthorizeUrl(provider, redirectUri);
    await openExternalAuthUrl(url);
  };

  const handleSyncWearable = async (provider: CloudWearableProvider) => {
    const st = await syncWearableRecovery(provider);
    setWearableStatuses(st);
    saveWearableStatuses(st);
  };

  const handleDisconnectWearable = async (provider: CloudWearableProvider) => {
    const st = await disconnectWearable(provider);
    setWearableStatuses(st);
    saveWearableStatuses(st);
    setStravaMessage(`Disconnected ${provider.toUpperCase()}.`);
  };

  const handleToggleNativeHealthSync = async (enable: boolean) => {
    if (!enable) {
      handleUpdateSettings({ nativeHealthSyncEnabled: false });
      const nativeProvider = getNativeHealthProvider();
      if (nativeProvider) {
        setWearableStatuses((prev) => {
          if (prev.latestRecovery?.provider !== nativeProvider) return prev;
          const next: AllWearableStatuses = { ...prev, latestRecovery: null };
          saveWearableStatuses(next);
          return next;
        });
      }
      return;
    }
    const res = await requestNativeHealthPermissions();
    if (!res.granted) {
      throw new Error(res.error || 'Health permissions were not granted.');
    }
    handleUpdateSettings({ nativeHealthSyncEnabled: true });
    await handleSyncNativeRecovery();
  };

  const lastNativeRecoverySyncAtRef = useRef<number>(0);

  const handleSyncNativeRecovery = useCallback(async () => {
    const nativeProvider = getNativeHealthProvider();
    if (!nativeProvider) return;
    lastNativeRecoverySyncAtRef.current = Date.now();
    const snap = await fetchNativeRecoverySnapshot();
    if (!snap) {
      setWearableStatuses((prev) => {
        if (prev.latestRecovery?.provider !== nativeProvider) return prev;
        const next: AllWearableStatuses = { ...prev, latestRecovery: null };
        saveWearableStatuses(next);
        return next;
      });
      return;
    }
    setWearableStatuses((prev) => {
      const next: AllWearableStatuses = { ...prev, latestRecovery: snap };
      saveWearableStatuses(next);
      return next;
    });
    if (userId && (typeof navigator === 'undefined' || navigator.onLine)) {
      try {
        const next = await saveNativeRecoverySnapshot(
          snap.provider === 'apple_health' ? 'apple_health' : 'health_connect',
          snap
        );
        setWearableStatuses(next);
        saveWearableStatuses(next);
      } catch {
        // Keep local native recovery snapshot when offline or cloud persistence fails
      }
    }
  }, [userId]);

  useEffect(() => {
    if (!settings.nativeHealthSyncEnabled || !isNativePlatform()) return;
    const syncIfStale = (minIntervalMs = 0) => {
      if (Date.now() - lastNativeRecoverySyncAtRef.current < minIntervalMs) return;
      void handleSyncNativeRecovery();
    };
    syncIfStale(1500);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncIfStale(1500);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let cancelled = false;
    let removeAppListener: (() => Promise<void>) | null = null;
    void import('@capacitor/app')
      .then(({ App: CapApp }) =>
        CapApp.addListener('appStateChange', ({ isActive }) => {
          if (isActive) syncIfStale(1500);
        })
      )
      .then((handle) => {
        if (cancelled) {
          void handle.remove();
        } else {
          removeAppListener = () => handle.remove();
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (removeAppListener) void removeAppListener();
    };
  }, [settings.nativeHealthSyncEnabled, handleSyncNativeRecovery]);

  useEffect(() => {
    if (tab !== 'train' || !settings.nativeHealthSyncEnabled || !isNativePlatform()) return;
    if (Date.now() - lastNativeRecoverySyncAtRef.current < 10_000) return;
    void handleSyncNativeRecovery();
  }, [tab, settings.nativeHealthSyncEnabled, handleSyncNativeRecovery]);

  const handlePushRunToAppleWatch = async (workout: PlannedWorkout) => {
    const res = await pushPlannedRunToAppleWatch(
      workout,
      settings.runningPaceProfile ?? null,
      settings.cyclingFtpWatts ?? null
    );
    if (!res.scheduled) {
      throw new Error(res.error || 'Unable to push workout to Apple Watch.');
    }
  };

  const handlePushRunToWahoo = async (workout: PlannedWorkout) => {
    const res = await pushPlannedRunToWahoo(
      workout,
      settings.runningPaceProfile ?? null,
      settings.cyclingFtpWatts ?? null
    );
    if (res.wahooPlanId != null || res.wahooWorkoutId != null) {
      const updated: PlannedWorkout = {
        ...workout,
        wahooPlanId: res.wahooPlanId,
        wahooWorkoutId: res.wahooWorkoutId,
        updatedAt: new Date().toISOString(),
      };
      handleSavePlannedWorkout(updated);
    }
  };

  const handleToggleLockScreenNotifications = async () => {
    if (settings.lockScreenNotifications) {
      handleUpdateSettings({ lockScreenNotifications: false });
      await clearWorkoutNotifications();
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm === 'granted') {
      handleUpdateSettings({ lockScreenNotifications: true });
    } else {
      handleUpdateSettings({ lockScreenNotifications: false });
      const platform = getNativePlatform();
      setStravaMessage(
        perm === 'denied'
          ? platform === 'ios'
            ? 'Notifications are blocked in iOS Settings → Foundry → Notifications.'
            : platform === 'android'
            ? 'Notifications are blocked in Android Settings → Apps → Foundry → Notifications.'
            : 'Notifications are blocked in your browser site settings — allow notifications for Foundry to show lock-screen timers.'
          : 'Notification permission was not granted.'
      );
    }
  };

  const handleRequestPhoneNotifications = async () => {
    const perm = await requestNotificationPermission();
    if (perm !== 'granted') {
      const platform = getNativePlatform();
      setStravaMessage(
        perm === 'denied'
          ? platform === 'ios'
            ? 'Notifications are off — enable them in iOS Settings → Foundry → Notifications.'
            : platform === 'android'
            ? 'Notifications are off — enable them in Android Settings → Apps → Foundry → Notifications.'
            : 'Notifications are blocked in your browser site settings.'
          : 'Notification permission was not granted.'
      );
    }
  };

  const handlePullToRefresh = async () => {
    if (pwaUpdaterRef.current) {
      void pwaUpdaterRef.current.checkForUpdate();
    } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.update())
        .catch(() => {});
    }
    if (userId) {
      await runSync(userId, true);
    }
  };

  const handleCloseWhatsNew = () => {
    saveLastSeenRelease(LATEST_RELEASE.version);
    setShowWhatsNew(false);
  };

  const handleSignOut = async () => {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut();
    }
    await clearWorkoutNotifications();
    await cancelAllScheduledWorkoutReminders();
    clearLocalUserData();
    resetLocalReactState();
    setUserId(null);
    setUserEmail(null);
    setPasswordRecoveryMode(false);
    setShowTrialAuthModal(false);
    setShowOnboarding(true);
    setSyncStatus(
      typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'signed_out'
    );
  };

  const handleDeleteAccount = async () => {
    await deleteCurrentAccount();
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut().catch(() => {});
    }
    await clearWorkoutNotifications();
    await cancelAllScheduledWorkoutReminders();
    clearLocalUserData();
    saveTrialStartedAt(null);
    setTrialStartedAt(null);
    resetLocalReactState();
    setUserId(null);
    setUserEmail(null);
    setPasswordRecoveryMode(false);
    setShowTrialAuthModal(false);
    setShowOnboarding(true);
    setSyncStatus(
      typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'signed_out'
    );
    setStravaMessage('Account and all cloud data permanently deleted.');
  };

  const handleApplyStartingWeights = (
    baselines: StartingWeightBaselines | null,
    chosenUnits?: Units
  ) => {
    const nextUnits = chosenUnits ?? settings.units;
    const unitsChanged = nextUnits !== settings.units;
    commitSettings({
      ...settings,
      units: nextUnits,
      barbellWeight: unitsChanged
        ? nextUnits === 'kg'
          ? 20
          : 45
        : settings.barbellWeight,
      maxDumbbellWeight: unitsChanged
        ? nextUnits === 'kg'
          ? 36
          : 80
        : settings.maxDumbbellWeight,
      startingWeights: baselines,
    });
  };

  const handleCompleteOnboarding = (
    gymProfile: Exclude<GymProfileId, 'custom'>,
    splitId: SplitId,
    startingWeights: StartingWeightBaselines | null,
    chosenUnits: Units,
    runnerEnabled: boolean,
    mode: OnboardingCompletionMode
  ) => {
    markOnboarded();
    saveLastSeenRelease(LATEST_RELEASE.version);
    if ((mode === 'trial' || !userId) && !trialStartedAt) {
      const nowIso = new Date().toISOString();
      setTrialStartedAt(nowIso);
      saveTrialStartedAt(nowIso);
    }
    setShowOnboarding(false);
    const unitsChanged = chosenUnits !== settings.units;
    commitSettings({
      ...settings,
      activeGymProfile: gymProfile,
      equipment: { ...GYM_PROFILE_PRESETS[gymProfile].equipment },
      activeSplit: splitId,
      liftsPerWorkout: SPLITS[splitId].defaultLifts,
      units: chosenUnits,
      runnerFeaturesEnabled: runnerEnabled,
      barbellWeight: unitsChanged
        ? chosenUnits === 'kg'
          ? 20
          : 45
        : settings.barbellWeight,
      maxDumbbellWeight: unitsChanged
        ? chosenUnits === 'kg'
          ? 36
          : 80
        : settings.maxDumbbellWeight,
      startingWeights,
    });
  };

  const handleSyncTempoHq = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await syncTempoHqWorkouts();
      const nextStatus = await fetchTempoHqStatus();
      tempoHqStatusCacheRef.current = { userId, status: nextStatus };
      setTempoHqStatus(nextStatus);
      await runSync(userId, true);
      setStravaMessage(
        `Synced ${res.upsertedCount} TempoHQ run${res.upsertedCount === 1 ? '' : 's'} to your calendar.`
      );
    } catch (err) {
      const reqSyncPass =
        err instanceof Error &&
        (err as Error & { requiresSyncPass?: boolean }).requiresSyncPass;
      if (reqSyncPass) {
        setShowBillingModal(true);
      }
      throw err;
    }
  }, [userId, runSync]);

  const handleDisconnectTempoHq = useCallback(
    async (removeFuturePlanned: boolean) => {
      if (!userId) return;
      await disconnectTempoHq(removeFuturePlanned);
      const resetStatus = { ...DEFAULT_TEMPOHQ_STATUS };
      tempoHqStatusCacheRef.current = { userId, status: resetStatus };
      setTempoHqStatus(resetStatus);
      await runSync(userId, true);
      setStravaMessage('Disconnected TempoHQ calendar sync.');
    },
    [userId, runSync]
  );

  useEffect(() => {
    if (!userId || demoMode) {
      tempoHqStatusCacheRef.current = null;
      tempoHqStatusInFlightRef.current = null;
      if (!userId) {
        tempoHqAutoSyncedRef.current = null;
      }
      setTempoHqStatus(DEFAULT_TEMPOHQ_STATUS);
      return;
    }
    let cancelled = false;
    const pendingToken = loadPendingTempoHqToken();

    const getSessionTempoHqStatus = (): Promise<TempoHqLinkStatus> => {
      const cached = tempoHqStatusCacheRef.current;
      if (cached && cached.userId === userId) {
        return Promise.resolve(cached.status);
      }
      const inFlight = tempoHqStatusInFlightRef.current;
      if (inFlight && inFlight.userId === userId) {
        return inFlight.promise;
      }
      const promise = fetchTempoHqStatus()
        .then((status) => {
          tempoHqStatusCacheRef.current = { userId, status };
          return status;
        })
        .finally(() => {
          if (tempoHqStatusInFlightRef.current?.promise === promise) {
            tempoHqStatusInFlightRef.current = null;
          }
        });
      tempoHqStatusInFlightRef.current = { userId, promise };
      return promise;
    };

    const runTempoHqSetup = async () => {
      if (pendingToken) {
        clearPendingTempoHqToken();
        setHasPendingTempoHqToken(false);
        try {
          const res = await exchangeTempoHqConnectToken(pendingToken);
          if (cancelled) return;
          if (!loadSettings().runnerFeaturesEnabled) {
            handleUpdateSettingsRef.current({ runnerFeaturesEnabled: true });
          }
          const [nextEnt, nextSt] = await Promise.all([
            fetchUserEntitlements(userId),
            fetchTempoHqStatus(),
          ]);
          tempoHqStatusCacheRef.current = { userId, status: nextSt };
          if (cancelled) return;
          setEntitlements(nextEnt);
          setTempoHqStatus(nextSt);
          await runSync(userId, true);
          setTab('plan');
          setStravaMessage(
            res.syncResult
              ? `Connected to ${res.teamName} — 50% discount unlocked & ${res.syncResult.upsertedCount} runs synced!`
              : `Connected to ${res.teamName} — 50% TempoHQ discount unlocked!`
          );
          if (res.requiresSyncPass) {
            setShowBillingModal(true);
          }
          return;
        } catch (err) {
          if (!cancelled) {
            setStravaMessage(
              err instanceof Error ? err.message : 'Unable to link TempoHQ account.'
            );
          }
        }
      }

      const st = await getSessionTempoHqStatus();
      if (cancelled) return;
      if (tempoHqStatusRef.current !== st) {
        setTempoHqStatus(st);
      }

      if (
        st.connected &&
        entitlementAccess.canUseCloudSync &&
        tempoHqAutoSyncedRef.current !== userId
      ) {
        tempoHqAutoSyncedRef.current = userId;
        try {
          const syncRes = await syncTempoHqWorkouts();
          if (cancelled) return;
          const refreshedSt = await fetchTempoHqStatus();
          tempoHqStatusCacheRef.current = { userId, status: refreshedSt };
          if (!cancelled) setTempoHqStatus(refreshedSt);
          if (syncRes.upsertedCount > 0 || syncRes.removedCount > 0) {
            await runSync(userId, true);
          }
        } catch {
          // Non-fatal background sync error
        }
      }
    };

    void runTempoHqSetup();
    return () => {
      cancelled = true;
    };
  }, [userId, demoMode, entitlementAccess.canUseCloudSync, runSync, setTab]);

  const handleExportJsonBackup = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      settings,
      workouts,
      plannedWorkouts,
      preferences,
      customExercises,
    };
    downloadFile(
      `foundry-backup-${toLocalDateString(new Date())}.json`,
      JSON.stringify(backup, null, 2),
      'application/json'
    );
  };

  const handleRestoreCloudSnapshot = (snapshot: CloudSnapshotPayload) => {
    const stamp = new Date().toISOString();
    const restoredSettings: UserSettings = {
      ...snapshot.settings,
      updatedAt: stamp,
    };
    setSettings(restoredSettings);
    setWorkouts(snapshot.workouts ?? []);
    setPlannedWorkouts(snapshot.plannedWorkouts ?? []);
    setPreferences(snapshot.preferences ?? {});
    setCustomExercises(snapshot.customExercises ?? []);
    if (demoModeRef.current) return;
    saveSettings(restoredSettings);
    saveWorkouts(snapshot.workouts ?? []);
    savePlannedWorkouts(snapshot.plannedWorkouts ?? []);
    savePreferences(snapshot.preferences ?? {});
    saveCustomExercises(snapshot.customExercises ?? []);
    enqueueSyncOp({ type: 'upsert_settings', payload: restoredSettings });
    for (const w of snapshot.workouts ?? []) {
      enqueueSyncOp({ type: 'upsert_workout', payload: w });
    }
    for (const pw of snapshot.plannedWorkouts ?? []) {
      enqueueSyncOp({ type: 'upsert_planned_workout', payload: pw });
    }
    for (const pref of Object.values(snapshot.preferences ?? {})) {
      enqueueSyncOp({ type: 'upsert_preference', payload: pref });
    }
    for (const ex of snapshot.customExercises ?? []) {
      enqueueSyncOp({ type: 'upsert_custom_exercise', payload: ex });
    }
    if (userId) runSync(userId, false);
  };

  const handleChangeDraft = (next: Workout | null) => {
    setActiveDraft(next);
    if (!demoModeRef.current) {
      saveActiveDraft(next);
    }
  };

  const requireFullAppAccess = (featureLabel: string, action: () => void): void => {
    if (entitlementAccess.isPtOnlyMode) {
      pendingPtGateActionRef.current = action;
      setPtGateFeatureLabel(featureLabel);
      setBillingModalAction('pt-upgrade');
      setShowBillingModal(true);
      return;
    }
    if (!entitlementAccess.canUseApp && isExternalWebBillingAllowed()) {
      if (userId) {
        setShowBillingModal(true);
      } else {
        setShowTrialAuthModal(true);
      }
      return;
    }
    action();
  };

  const handleStartPtFullAppTrial = () => {
    if (!entitlementAccess.canStartPtFullAppTrial) return;
    handleUpdateSettings({ ptFullAppTrialStartedAt: new Date().toISOString() });
    const pending = pendingPtGateActionRef.current;
    pendingPtGateActionRef.current = null;
    setShowBillingModal(false);
    setBillingModalAction(null);
    setPtGateFeatureLabel(null);
    pending?.();
  };

  const handleStartWorkout = (workout: Workout) => {
    const startNow = () => {
      setConfirmMinimizedCancel(false);
      handleChangeDraft(workout);
      setIsWorkoutFullscreen(true);
    };
    if (isPtOnlyWorkout(workout)) {
      startNow();
      return;
    }
    requireFullAppAccess(workout.title || 'Strength & Conditioning', startNow);
  };

  const handleRepeatWorkout = (source: Workout) => {
    const next = buildRepeatWorkout(source, workouts, settings, customExercises);
    handleStartWorkout(next);
  };

  const handleFinishWorkout = (finalWorkout: Workout) => {
    const nextWorkouts = [finalWorkout, ...workouts];
    setWorkouts(nextWorkouts);
    handleChangeDraft(null);
    setIsWorkoutFullscreen(false);
    setTab('history');
    if (demoModeRef.current) return;

    const todayStr = toLocalDateString(new Date());
    const matchingPlanned = plannedWorkouts.find(
      (pw) =>
        pw.status === 'planned' &&
        !isEndurancePlannedSport(pw.sport) &&
        pw.scheduledDate === todayStr &&
        (pw.strengthDayKey === finalWorkout.dayKey ||
          (finalWorkout.dayKey === MOBILITY_DAY_KEY && pw.sport === 'mobility') ||
          (finalWorkout.dayKey === PT_DAY_KEY && pw.sport === 'physical_therapy'))
    );
    if (matchingPlanned) {
      const updatedPlanned: PlannedWorkout = {
        ...matchingPlanned,
        status: 'completed',
        completedWorkoutId: finalWorkout.id,
        athleteRpe: finalWorkout.sessionRpe ?? matchingPlanned.athleteRpe ?? null,
        updatedAt: new Date().toISOString(),
      };
      const nextPlanned = plannedWorkouts.map((p) =>
        p.id === updatedPlanned.id ? updatedPlanned : p
      );
      setPlannedWorkouts(nextPlanned);
      savePlannedWorkouts(nextPlanned);
      enqueueSyncOp({ type: 'upsert_planned_workout', payload: updatedPlanned });
      cancelWorkoutReminderNotification(updatedPlanned.id).catch(() => {});
    }

    saveWorkouts(nextWorkouts);
    if (settings.nativeHealthSyncEnabled && isNativePlatform()) {
      void exportCompletedWorkoutToNativeHealth(finalWorkout);
    }
    const q = enqueueSyncOp({ type: 'upsert_workout', payload: finalWorkout });
    setPendingSyncCount(q.length);
    if (userId) {
      runSync(userId, false).then(() => {
        if (stravaStatus.connected && settings.stravaAutoPost && navigator.onLine) {
          handlePostToStrava(finalWorkout).catch(() => {});
        }
      });
    }
  };

  const handleUpdateWorkout = (updated: Workout) => {
    const nextWorkouts = workouts.map((w) => (w.id === updated.id ? updated : w));
    setWorkouts(nextWorkouts);
    if (demoModeRef.current) return;
    saveWorkouts(nextWorkouts);
    const q = enqueueSyncOp({ type: 'upsert_workout', payload: updated });
    setPendingSyncCount(q.length);
    if (userId) runSync(userId, false);
  };

  const handleDeleteWorkout = (workoutId: string) => {
    const nextWorkouts = workouts.filter((w) => w.id !== workoutId);
    setWorkouts(nextWorkouts);
    if (demoModeRef.current) return;
    saveWorkouts(nextWorkouts);
    const q = enqueueSyncOp({ type: 'delete_workout', payload: { workoutId } });
    setPendingSyncCount(q.length);
    if (userId) runSync(userId, false);
  };

  const handleSavePlannedWorkout = (item: PlannedWorkout) => {
    const saveNow = () => {
      const existing = plannedWorkouts.find((p) => p.id === item.id);
      if (
        existing?.completedStravaActivityId != null &&
        item.completedStravaActivityId == null
      ) {
        dismissedStravaMatchIdsRef.current.add(item.id);
      } else if (item.completedStravaActivityId != null) {
        dismissedStravaMatchIdsRef.current.delete(item.id);
      }
      const isStrengthFamily =
        item.sport === 'strength' ||
        item.sport === 'mobility' ||
        item.sport === 'physical_therapy';
      const itemDayKey = item.strengthDayKey?.trim().toLowerCase() ?? '';
      const collidingDuplicates =
        item.status === 'planned' && isStrengthFamily && itemDayKey
          ? plannedWorkouts.filter(
              (p) =>
                p.id !== item.id &&
                p.status === 'planned' &&
                p.scheduledDate === item.scheduledDate &&
                p.sport === item.sport &&
                (p.strengthDayKey?.trim().toLowerCase() ?? '') === itemDayKey
            )
          : [];
      const collidingIds = new Set(collidingDuplicates.map((p) => p.id));
      const exists = Boolean(existing);
      const baseList = collidingIds.size > 0
        ? plannedWorkouts.filter((p) => !collidingIds.has(p.id))
        : plannedWorkouts;
      const next = (
        exists
          ? baseList.map((p) => (p.id === item.id ? item : p))
          : [...baseList, item]
      ).sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
      setPlannedWorkouts(next);
      if (demoModeRef.current) return;
      if (garminStatus.connected && userId) {
        for (const dup of collidingDuplicates) {
          if (dup.garminScheduleId || dup.garminWorkoutId) {
            void unscheduleGarminWorkout({
              garminScheduleId: dup.garminScheduleId,
              garminWorkoutId: dup.garminWorkoutId,
            }).catch(() => {});
          }
        }
      }
      savePlannedWorkouts(next);
      let q = loadSyncQueue();
      for (const dupId of collidingIds) {
        dismissedStravaMatchIdsRef.current.delete(dupId);
        cancelWorkoutReminderNotification(dupId).catch(() => {});
        q = enqueueSyncOp({ type: 'delete_planned_workout', payload: { plannedId: dupId } });
      }
      q = enqueueSyncOp({ type: 'upsert_planned_workout', payload: item });
      setPendingSyncCount(q.length);
      if (userId) runSync(userId, false);
    };
    if (isPtOnlyPlannedWorkout(item)) {
      saveNow();
      return;
    }
    requireFullAppAccess(item.title || 'Scheduling Workouts', saveNow);
  };

  const handleDeletePlannedWorkout = (plannedId: string) => {
    const removed = plannedWorkouts.find((p) => p.id === plannedId);
    dismissedStravaMatchIdsRef.current.delete(plannedId);
    cancelWorkoutReminderNotification(plannedId).catch(() => {});
    const next = plannedWorkouts.filter((p) => p.id !== plannedId);
    setPlannedWorkouts(next);
    if (demoModeRef.current) return;
    if ((removed?.garminScheduleId || removed?.garminWorkoutId) && garminStatus.connected && userId) {
      void unscheduleGarminWorkout({
        garminScheduleId: removed.garminScheduleId,
        garminWorkoutId: removed.garminWorkoutId,
      }).catch(() => {});
    }
    savePlannedWorkouts(next);
    const q = enqueueSyncOp({ type: 'delete_planned_workout', payload: { plannedId } });
    setPendingSyncCount(q.length);
    if (userId) runSync(userId, false);
  };

  const handleBatchUpdatePlannedWorkouts = (
    upserts: PlannedWorkout[],
    deleteIds: string[]
  ) => {
    const applyNow = () => {
      const deleteSet = new Set(deleteIds);
      const removedWithGarmin = plannedWorkouts.filter(
        (pw) => deleteSet.has(pw.id) && (pw.garminScheduleId || pw.garminWorkoutId)
      );
      for (const delId of deleteIds) {
        dismissedStravaMatchIdsRef.current.delete(delId);
      }
      const map = new Map<string, PlannedWorkout>();
      for (const pw of plannedWorkouts) {
        if (!deleteSet.has(pw.id)) {
          map.set(pw.id, pw);
        }
      }
      for (const up of upserts) {
        map.set(up.id, up);
      }
      const next = Array.from(map.values()).sort((a, b) =>
        a.scheduledDate.localeCompare(b.scheduledDate)
      );
      setPlannedWorkouts(next);
      if (demoModeRef.current) return;
      if (garminStatus.connected && userId) {
        for (const rem of removedWithGarmin) {
          void unscheduleGarminWorkout({
            garminScheduleId: rem.garminScheduleId,
            garminWorkoutId: rem.garminWorkoutId,
          }).catch(() => {});
        }
      }
      savePlannedWorkouts(next);
      let q = loadSyncQueue();
      for (const delId of deleteIds) {
        q = enqueueSyncOp({ type: 'delete_planned_workout', payload: { plannedId: delId } });
      }
      for (const up of upserts) {
        q = enqueueSyncOp({ type: 'upsert_planned_workout', payload: up });
      }
      setPendingSyncCount(q.length);
      if (userId) runSync(userId, false);
    };
    if (upserts.every(isPtOnlyPlannedWorkout)) {
      applyNow();
      return;
    }
    requireFullAppAccess('Training Plans & Recurring Schedules', applyNow);
  };

  const handleSavePaceZones = (
    profile: RunningPaceProfile | null,
    runDistanceUnit: RunDistanceUnit
  ) => {
    handleUpdateSettings({ runningPaceProfile: profile, runDistanceUnit });
  };

  const handleCoachLinksUpdated = useCallback(() => {
    if (userId) void loadAthleteCoachLinks(userId);
  }, [userId, loadAthleteCoachLinks]);

  const enduranceEnabled = hasEnduranceFeatures(settings);
  const mergedActivityRuns = useMemo(
    () =>
      demoMode
        ? stravaRuns
        : mergeStravaAndGarminRuns(stravaRuns, garminRuns),
    [demoMode, stravaRuns, garminRuns]
  );
  const effectiveStravaRuns = useMemo(
    () =>
      enduranceEnabled
        ? filterStravaActivitiesBySettings(mergedActivityRuns, settings)
        : EMPTY_STRAVA_RUNS,
    [enduranceEnabled, mergedActivityRuns, settings]
  );
  garminStrengthGenContextRef.current = {
    workouts,
    preferences,
    customExercises,
    stravaRuns: mergedActivityRuns,
    customMuscles,
    exerciseMap,
  };

  useEffect(() => {
    if (!enduranceEnabled || effectiveStravaRuns.length === 0) return;
    const eligible = plannedWorkouts.filter(
      (pw) => !dismissedStravaMatchIdsRef.current.has(pw.id)
    );
    const matches = matchStravaRunsToPlannedWorkouts(eligible, effectiveStravaRuns);
    if (matches.length === 0) return;
    const matchById = new Map(matches.map((m) => [m.id, m]));
    const next = plannedWorkouts
      .map((pw) => matchById.get(pw.id) ?? pw)
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
    setPlannedWorkouts(next);
    if (demoModeRef.current) return;
    savePlannedWorkouts(next);
    let qLen = 0;
    for (const m of matches) {
      qLen = enqueueSyncOp({ type: 'upsert_planned_workout', payload: m }).length;
    }
    setPendingSyncCount(qLen);
    if (userId) runSync(userId, false);
  }, [enduranceEnabled, effectiveStravaRuns, plannedWorkouts, userId, runSync]);

  const coachingFeatureAvailable =
    practitionerPreview || isCoachingFeaturesAvailable();
  const coachingEnabled =
    coachingFeatureAvailable && Boolean(settings.coachModeEnabled);
  const ptFeatureAvailable = practitionerPreview || isPtWorkspaceAvailable();
  const ptWorkspaceEnabled = ptFeatureAvailable && Boolean(settings.ptModeEnabled);

  const activeTab: TabId =
    !enduranceEnabled && tab === 'plan'
      ? 'train'
      : !coachingEnabled && tab === 'coach'
      ? 'train'
      : !ptWorkspaceEnabled && tab === 'pt'
      ? 'train'
      : tab;

  if (activeDraft && isWorkoutFullscreen) {
    return (
      <Suspense fallback={null}>
        <ActiveWorkout
          workout={activeDraft}
          settings={settings}
          completedWorkouts={workouts}
          stravaRuns={effectiveStravaRuns}
          preferences={preferences}
          customExercises={customExercises}
          onChangeWorkout={handleChangeDraft}
          onUpdatePreference={handleUpdatePreference}
          onSaveCustomExercise={handleSaveCustomExercise}
          onToggleSound={() => handleUpdateSettings({ soundEnabled: !settings.soundEnabled })}
          onToggleLockScreenNotifications={handleToggleLockScreenNotifications}
          notificationMessage={stravaMessage}
          onDismissNotificationMessage={() => setStravaMessage(null)}
          onMinimize={() => setIsWorkoutFullscreen(false)}
          onFinishWorkout={(final) => {
            clearWorkoutNotifications();
            handleFinishWorkout(final);
          }}
          onDiscardWorkout={() => {
            clearWorkoutNotifications();
            handleChangeDraft(null);
            setIsWorkoutFullscreen(false);
          }}
        />
      </Suspense>
    );
  }

  const enduranceTabLabel = getEnduranceTabLabel(settings);
  const enduranceTabIcon =
    enduranceTabLabel === 'Ride'
      ? Bike
      : enduranceTabLabel === 'Plan'
      ? Calendar
      : Footprints;

  const desktopNavItems = [
    { id: 'train' as const, label: 'Train', icon: Dumbbell },
    ...(enduranceEnabled
      ? [{ id: 'plan' as const, label: enduranceTabLabel, icon: enduranceTabIcon }]
      : []),
    ...(coachingEnabled ? [{ id: 'coach' as const, label: 'Coach', icon: Users }] : []),
    ...(ptWorkspaceEnabled ? [{ id: 'pt' as const, label: 'PT', icon: HeartPulse }] : []),
    { id: 'history' as const, label: 'History', icon: History },
    { id: 'progress' as const, label: 'Progress', icon: Activity },
    { id: 'settings' as const, label: 'Settings', icon: SettingsIcon },
  ];

  const activeRaceProgress =
    settings.runnerFeaturesEnabled && settings.activeRunPlan
      ? getActivePlanProgress(settings.activeRunPlan)
      : null;

  return (
    <div className="min-h-screen flex flex-col lg:pl-60">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 lg:left-0 z-30 border-r border-[var(--border-subtle)] bg-[var(--bg-card)]/95 backdrop-blur-md p-4 justify-between">
        <div className="space-y-5">
          <div className="flex items-center gap-2.5 px-1">
            <div className="h-9 w-9 rounded-xl bg-[var(--accent)] flex items-center justify-center text-white shadow-sm shrink-0">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold tracking-tight text-base leading-none">
                Foundry
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-1">
                Desktop Studio
              </div>
            </div>
          </div>

          <nav className="space-y-1" aria-label="Desktop Navigation">
            {desktopNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {activeRaceProgress && settings.activeRunPlan && (
            <button
              type="button"
              onClick={() => setTab('plan')}
              className="w-full text-left rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] p-3 space-y-1 hover:border-[var(--accent)] transition"
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase text-[var(--accent)]">
                <span className="flex items-center gap-1">
                  <Flag className="h-3 w-3" />
                  Active Block
                </span>
                <span>
                  {activeRaceProgress.daysUntilRace >= 0
                    ? `${activeRaceProgress.daysUntilRace}d`
                    : 'Done'}
                </span>
              </div>
              <div className="text-xs font-bold truncate text-[var(--text-primary)]">
                {settings.activeRunPlan.raceName}
              </div>
              <div className="text-[10px] text-[var(--text-secondary)] truncate">
                Wk {activeRaceProgress.currentWeek}/{activeRaceProgress.totalWeeks} ·{' '}
                {activeRaceProgress.phase}
              </div>
            </button>
          )}
        </div>

        <div className="space-y-2 pt-4 border-t border-[var(--border-subtle)] text-xs">
          {!isNativePlatform() && (
            <button
              type="button"
              onClick={() => setShowInstallPhoneModal(true)}
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] font-semibold flex items-center gap-2 text-[var(--text-primary)]"
            >
              <Smartphone className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
              <span>Get on Your Phone</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowBillingModal(true)}
            className="w-full h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] font-semibold flex items-center justify-between gap-2 text-[var(--text-primary)]"
          >
            <span className="flex items-center gap-2">
              <CreditCard className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
              <span>{isExternalWebBillingAllowed() ? 'Plans & Billing' : 'Account & Access'}</span>
            </span>
            <span className="text-[10px] font-bold text-[var(--emerald)]">
              {entitlements.appUnlocked
                ? 'Unlocked'
                : !isExternalWebBillingAllowed()
                ? 'Full Access'
                : entitlementAccess.isPtOnlyMode
                ? entitlementAccess.canStartPtFullAppTrial
                  ? 'PT Free · 7d Trial'
                  : 'PT Free'
                : entitlementAccess.hasFreePtPatientAccess &&
                  entitlementAccess.ptFullAppTrial.mode === 'active'
                ? `Trial · ${entitlementAccess.ptFullAppTrial.remainingDaysCeil}d`
                : !entitlementAccess.billingEnforced
                ? 'Free Beta'
                : getActiveAppUnlockOffer({
                    tempohqDiscountEligible: entitlements.tempohqDiscountEligible,
                  }).display}
            </span>
          </button>

          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() =>
                demoMode
                  ? setTab('settings')
                  : userId
                  ? runSync(userId, true)
                  : setTab('settings')
              }
              className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] flex items-center gap-1.5 truncate"
            >
              {syncStatus === 'synced' ? (
                <>
                  <Cloud className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0" />
                  <span className="truncate">Synced</span>
                </>
              ) : syncStatus === 'syncing' ? (
                <>
                  <Cloud className="h-3.5 w-3.5 text-[var(--accent)] animate-pulse shrink-0" />
                  <span className="truncate">Syncing</span>
                </>
              ) : (
                <>
                  <CloudOff className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                  <span className="truncate">{demoMode ? 'Demo' : 'Local'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              aria-label="Toggle light or dark theme"
              className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
            >
              {settings.theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/92 backdrop-blur-md safe-top">
        <div
          className={`${
            activeTab === 'coach' ? 'max-w-4xl' : 'max-w-xl'
          } mx-auto px-4 h-13 flex items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-[var(--accent)] flex items-center justify-center text-white shadow-sm">
              <Dumbbell className="h-4 w-4" />
            </div>
            <span className="font-extrabold tracking-tight text-base">Foundry</span>
          </div>

          <div className="flex items-center gap-2">
            {coachingEnabled && (
              <button
                type="button"
                onClick={() => setTab(activeTab === 'coach' ? 'train' : 'coach')}
                className={`h-8 px-2.5 rounded-full border text-[11px] font-bold flex items-center gap-1.5 transition ${
                  activeTab === 'coach'
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Coach</span>
              </button>
            )}

            <button
              onClick={() =>
                demoMode ? setTab('settings') : userId ? runSync(userId, true) : setTab('settings')
              }
              className="h-8 px-2.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] flex items-center gap-1.5"
            >
              {demoMode ? (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span className="text-[var(--accent)] font-semibold">Demo</span>
                </>
              ) : syncStatus === 'synced' ? (
                <>
                  <Cloud className="h-3.5 w-3.5 text-[var(--emerald)]" />
                  <span>Synced</span>
                </>
              ) : syncStatus === 'syncing' ? (
                <>
                  <Cloud className="h-3.5 w-3.5 text-[var(--accent)] animate-pulse" />
                  <span>Syncing</span>
                </>
              ) : syncStatus === 'offline' ? (
                <>
                  <CloudOff className="h-3.5 w-3.5 text-[var(--amber)]" />
                  <span>Offline</span>
                </>
              ) : syncStatus === 'error' ? (
                <>
                  <CloudOff className="h-3.5 w-3.5 text-red-400" />
                  <span className="text-red-400">Sync Error</span>
                </>
              ) : (
                <>
                  <CloudOff className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Local</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {pendingCoachInviteCode && !demoMode && (
        <div className="max-w-xl lg:max-w-6xl w-full mx-auto px-4 pt-3">
          <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-3 py-2 text-xs font-medium flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[var(--text-primary)] truncate">
              <Users className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
              <span className="truncate">
                Coach Invite Ready (<strong>{pendingCoachInviteCode}</strong>)
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {userId ? (
                <button
                  type="button"
                  disabled={acceptingCoachInvite}
                  onClick={async () => {
                    setAcceptingCoachInvite(true);
                    try {
                      await acceptCoachInvite(
                        pendingCoachInviteCode,
                        userEmail?.split('@')[0] ?? ''
                      );
                      clearPendingCoachInviteCode();
                      setPendingCoachInviteCode(null);
                      await loadAthleteCoachLinks(userId);
                      await runSync(userId, true);
                      setStravaMessage(
                        'Connected to your coach! Assigned workouts will appear on Train & Run.'
                      );
                    } catch (err) {
                      setStravaMessage(
                        err instanceof Error ? err.message : 'Could not accept coach invite'
                      );
                    } finally {
                      setAcceptingCoachInvite(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-bold text-[11px] disabled:opacity-50"
                >
                  {acceptingCoachInvite ? 'Connecting…' : 'Accept Invite'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTrialAuthModal(true)}
                  className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-bold text-[11px]"
                >
                  Sign In to Accept
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearPendingCoachInviteCode();
                  setPendingCoachInviteCode(null);
                }}
                className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-muted)]"
                aria-label="Dismiss coach invite banner"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {hasPendingTempoHqToken && !userId && (
        <div className="max-w-xl lg:max-w-6xl w-full mx-auto px-4 pt-3">
          <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/40 px-3 py-2 text-xs font-medium flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[var(--text-primary)] truncate">
              <Sparkles className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0" />
              <span className="truncate">
                <strong>TempoHQ Connect Ready</strong> — Sign in or create a free account to sync
                your runs &amp; unlock 50% off Foundry!
              </span>
            </span>
            <button
              type="button"
              onClick={() => setShowTrialAuthModal(true)}
              className="px-2.5 py-1 rounded-lg bg-[var(--emerald)] text-white font-bold text-[11px] shrink-0 active:scale-95"
            >
              Sign In
            </button>
          </div>
        </div>
      )}

      {demoMode && (
        <div className="max-w-xl lg:max-w-6xl w-full mx-auto px-4 pt-3">
          <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-3 py-2 text-xs font-medium flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[var(--text-primary)] truncate">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
              Interactive Demo — 8-week hybrid data loaded locally
            </span>
            <button
              type="button"
              onClick={exitDemoMode}
              className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-bold text-[11px] shrink-0 active:scale-95"
            >
              Exit Demo
            </button>
          </div>
        </div>
      )}

      {authReady && trialStatus.mode === 'active' && !showOnboarding && (
        <div className="max-w-xl lg:max-w-6xl w-full mx-auto px-4 pt-3">
          <div className="rounded-xl bg-[var(--blue-soft)] border border-[var(--blue)]/35 px-3 py-2 text-xs font-medium flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[var(--text-primary)] truncate">
              <Clock className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
              <span className="truncate">
                7-Day Trial · <strong>{formatTrialCountdown(trialStatus)}</strong> — sign up free to sync &amp; unlock unlimited access
              </span>
            </span>
            <button
              type="button"
              onClick={() => setShowTrialAuthModal(true)}
              className="px-2.5 py-1 rounded-lg bg-[var(--blue)] text-white font-bold text-[11px] shrink-0 active:scale-95"
            >
              Sign Up
            </button>
          </div>
        </div>
      )}

      {updateAvailable && !updateDismissed && (
        <div className="max-w-xl lg:max-w-6xl w-full mx-auto px-4 pt-3">
          <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-3 py-2 text-xs font-medium flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[var(--text-primary)] truncate">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
              New Foundry update ready
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={applyingUpdate}
                onClick={async () => {
                  if (applyingUpdate) return;
                  setApplyingUpdate(true);
                  try {
                    if (pwaUpdaterRef.current) {
                      await pwaUpdaterRef.current.applyUpdate();
                    } else if (typeof window !== 'undefined') {
                      window.location.reload();
                    }
                  } catch {
                    if (typeof window !== 'undefined') {
                      window.location.reload();
                    }
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-bold flex items-center gap-1 active:scale-95 disabled:opacity-70"
              >
                <RefreshCw className={`h-3 w-3 ${applyingUpdate ? 'animate-spin' : ''}`} />
                {applyingUpdate ? 'Refreshing...' : 'Refresh'}
              </button>
              <button
                onClick={() => setUpdateDismissed(true)}
                className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Dismiss update banner"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {stravaMessage && (
        <div className="max-w-xl lg:max-w-6xl w-full mx-auto px-4 pt-3">
          <div className="rounded-xl bg-[#FC4C02]/15 border border-[#FC4C02]/40 px-3 py-2 text-xs font-medium text-[#FC4C02] flex items-center justify-between">
            <span>{stravaMessage}</span>
            <button onClick={() => setStravaMessage(null)} className="underline ml-2">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {dueReminderWorkouts.length > 0 && (
        <div className="max-w-xl lg:max-w-6xl w-full mx-auto px-4 pt-3 space-y-2">
          {dueReminderWorkouts.map((pw) => (
            <div
              key={pw.id}
              className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-3 py-2 text-xs font-medium flex items-center justify-between gap-2"
            >
              <span className="flex items-center gap-1.5 text-[var(--text-primary)] truncate">
                <Bell className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">
                  Reminder ({pw.reminderTime ?? '07:00'}): <strong>{pw.title}</strong> scheduled today
                </span>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setDismissedReminderIds((prev) => new Set(prev).add(pw.id));
                    if (isEndurancePlannedSport(pw.sport)) {
                      setTab('plan');
                    } else {
                      if (pw.strengthDayKey) setRequestedTrainDayKey(pw.strengthDayKey);
                      setRequestedPlannedWorkoutId(pw.id);
                      setTab('train');
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white font-bold text-[11px]"
                >
                  Open Workout
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedReminderIds((prev) => new Set(prev).add(pw.id))
                  }
                  className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Dismiss reminder"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <main
        className={`flex-1 ${
          activeTab === 'coach' ? 'max-w-4xl' : 'max-w-xl lg:max-w-6xl'
        } w-full mx-auto px-4 pt-4`}
      >
        <PullToRefresh onRefresh={handlePullToRefresh}>
          {activeTab === 'train' && (
            <TrainView
              settings={settings}
              completedWorkouts={workouts}
              plannedWorkouts={plannedWorkouts}
              preferences={preferences}
              customExercises={customExercises}
              stravaRuns={effectiveStravaRuns}
              customMuscles={customMuscles}
              hasActiveDraft={Boolean(activeDraft)}
              wearableRecovery={wearableStatuses.latestRecovery}
              isSignedIn={Boolean(userId)}
              canUseCloudSync={entitlementAccess.canUseCloudSync}
              billingEnforced={entitlementAccess.billingEnforced}
              onOpenBilling={() => setShowBillingModal(true)}
              requestedDayKey={requestedTrainDayKey}
              requestedPlannedWorkoutId={requestedPlannedWorkoutId}
              requestedOpenSchedule={requestedOpenSchedule}
              onConsumeRequestedDay={() => setRequestedTrainDayKey(null)}
              onConsumeRequestedPlannedWorkout={() => setRequestedPlannedWorkoutId(null)}
              onConsumeRequestedOpenSchedule={() => setRequestedOpenSchedule(false)}
              onEditPtSettings={() => {
                setRequestedSettingsSection('physical_therapy');
                setTab('settings');
              }}
              onSavePlannedWorkout={handleSavePlannedWorkout}
              onBatchSavePlannedWorkouts={(items) => {
                const incomingIds = new Set(items.map((it) => it.id));
                const incomingKeys = new Set(
                  items
                    .filter(
                      (it) =>
                        it.status === 'planned' &&
                        (it.sport === 'strength' ||
                          it.sport === 'mobility' ||
                          it.sport === 'physical_therapy') &&
                        Boolean(it.strengthDayKey?.trim())
                    )
                    .map(
                      (it) =>
                        `${it.scheduledDate}::${it.sport}::${it.strengthDayKey!.trim().toLowerCase()}`
                    )
                );
                const collidingIds = plannedWorkouts
                  .filter(
                    (pw) =>
                      !incomingIds.has(pw.id) &&
                      pw.status === 'planned' &&
                      Boolean(pw.strengthDayKey?.trim()) &&
                      incomingKeys.has(
                        `${pw.scheduledDate}::${pw.sport}::${pw.strengthDayKey!.trim().toLowerCase()}`
                      )
                  )
                  .map((pw) => pw.id);
                handleBatchUpdatePlannedWorkouts(items, collidingIds);
              }}
              onDeletePlannedWorkout={handleDeletePlannedWorkout}
              onChangeCustomMuscles={(m) => {
                setCustomMuscles(m);
                if (!demoMode) saveCustomMuscles(m);
              }}
              onQuickSwitchGym={handleSelectGymPreset}
              onChangeModifier={(trainingModifier) =>
                handleUpdateSettings({ trainingModifier })
              }
              onUpdatePreference={handleUpdatePreference}
              onUpdateSwipeActions={(patch) => handleUpdateSettings(patch)}
              onSaveCustomExercise={handleSaveCustomExercise}
              onStartWorkout={handleStartWorkout}
              garminConnected={garminStatus.connected}
              onPushPreviewToGarmin={handlePushStrengthPreviewToGarmin}
            />
          )}

          <Suspense
            fallback={
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                Loading...
              </div>
            }
          >
            {activeTab === 'plan' && enduranceEnabled && (
              <PlanView
                settings={settings}
                plannedWorkouts={plannedWorkouts}
                completedWorkouts={workouts}
                activeCoaches={coachingFeatureAvailable ? athleteCoachLinks : []}
                intervalsConnected={intervalsStatus.connected}
                garminConnected={garminStatus.connected}
                appleWatchSupported={getNativeHealthPlatformInfo().appleWatchSupported}
                wahooConnected={wearableStatuses.statuses.wahoo.connected}
                onPushRunToAppleWatch={handlePushRunToAppleWatch}
                onPushRunToWahoo={handlePushRunToWahoo}
                tempoHqConnected={tempoHqStatus.connected}
                onSyncTempoHq={handleSyncTempoHq}
                onSavePlannedWorkout={handleSavePlannedWorkout}
                onDeletePlannedWorkout={handleDeletePlannedWorkout}
                onBatchUpdatePlannedWorkouts={handleBatchUpdatePlannedWorkouts}
                onUpdateSettings={handleUpdateSettings}
                onSavePaceZones={handleSavePaceZones}
                onStartPrescribedLift={(dayKey, plannedId) => {
                  if (dayKey) setRequestedTrainDayKey(dayKey);
                  if (plannedId) setRequestedPlannedWorkoutId(plannedId);
                  setTab('train');
                }}
                onPushRunToIntervals={handlePushRunToIntervals}
                onPushRunToGarmin={handlePushRunToGarmin}
                stravaRuns={effectiveStravaRuns}
                stravaConnected={stravaStatus.connected}
                onRefreshStravaRuns={handleRefreshStravaRuns}
              />
            )}

            {coachingEnabled && activeTab === 'coach' && (
              <CoachView
                userId={userId}
                userEmail={userEmail}
                settings={settings}
                customExercises={customExercises}
                demoCoachData={demoMode ? demoCoachData : null}
                onGoToSettings={() => setTab('settings')}
                onLinksUpdated={handleCoachLinksUpdated}
              />
            )}

            {ptWorkspaceEnabled && activeTab === 'pt' && (
              <PtView
                userId={userId}
                userEmail={userEmail}
                customExercises={customExercises}
                onGoToSettings={() => setTab('settings')}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                workouts={workouts}
                units={settings.units}
                customExercises={customExercises}
                stravaConnected={stravaStatus.connected}
                stravaRuns={effectiveStravaRuns}
                plannedWorkouts={plannedWorkouts}
                runDistanceUnit={getEffectiveRunUnit(settings)}
                hasActiveDraft={Boolean(activeDraft)}
                onPostToStrava={handlePostToStrava}
                onRepeatWorkout={handleRepeatWorkout}
                onUpdateWorkout={handleUpdateWorkout}
                onDeleteWorkout={handleDeleteWorkout}
              />
            )}

            {activeTab === 'progress' && (
              <ProgressView
                workouts={workouts}
                units={settings.units}
                customExercises={customExercises}
                stravaRuns={effectiveStravaRuns}
                plannedWorkouts={plannedWorkouts}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                workouts={workouts}
                plannedWorkouts={plannedWorkouts}
                preferences={preferences}
                customExercises={customExercises}
                userEmail={userEmail}
                syncStatus={syncStatus}
                pendingSyncCount={pendingSyncCount}
                lastSyncedAt={lastSyncedAt}
                entitlementAccess={entitlementAccess}
                onRestoreCloudSnapshot={handleRestoreCloudSnapshot}
                stravaStatus={stravaStatus}
                stravaRunsCount={stravaRuns.length}
                stravaRuns={effectiveStravaRuns}
                intervalsStatus={intervalsStatus}
                garminStatus={garminStatus}
                wearableStatuses={wearableStatuses}
                onConnectWearable={handleConnectWearable}
                onSyncWearable={handleSyncWearable}
                onDisconnectWearable={handleDisconnectWearable}
                onToggleNativeHealthSync={handleToggleNativeHealthSync}
                onSyncNativeRecovery={handleSyncNativeRecovery}
                tempoHqStatus={tempoHqStatus}
                athleteCoachLinks={athleteCoachLinks}
                passwordRecoveryMode={passwordRecoveryMode}
                onDismissPasswordRecovery={() => setPasswordRecoveryMode(false)}
                onUpdateSettings={handleUpdateSettings}
                onSelectGymPreset={handleSelectGymPreset}
                onToggleEquipment={handleToggleEquipment}
                onToggleEquipmentCategory={handleToggleEquipmentCategory}
                onResetGymProfile={handleResetGymProfile}
                onSaveCustomExercise={handleSaveCustomExercise}
                onDeleteCustomExercise={handleDeleteCustomExercise}
                onTriggerSync={() => userId && runSync(userId, true)}
                onRefreshCoachLinks={() => loadAthleteCoachLinks(userId)}
                coachingFeatureAvailable={coachingFeatureAvailable}
                ptFeatureAvailable={ptFeatureAvailable}
                onOpenCoachWorkspace={() => setTab('coach')}
                onOpenPtWorkspace={() => setTab('pt')}
                onSignOut={handleSignOut}
                onDeleteAccount={handleDeleteAccount}
                onConnectStrava={handleConnectStrava}
                onDisconnectStrava={handleDisconnectStrava}
                onRefreshStravaRuns={handleRefreshStravaRuns}
                onConnectIntervals={handleConnectIntervals}
                onDisconnectIntervals={handleDisconnectIntervals}
                onConnectGarmin={handleConnectGarmin}
                onDisconnectGarmin={handleDisconnectGarmin}
                onSyncGarminWindow={() => runGarminWindowSync(true)}
                onSyncTempoHq={handleSyncTempoHq}
                onDisconnectTempoHq={handleDisconnectTempoHq}
                onToggleLockScreenNotifications={handleToggleLockScreenNotifications}
                onRequestPhoneNotifications={handleRequestPhoneNotifications}
                upcomingReminderCount={upcomingReminderCount}
                onOpenWhatsNew={() => setShowWhatsNew(true)}
                onOpenInstallPhone={() => setShowInstallPhoneModal(true)}
                onOpenBilling={() => setShowBillingModal(true)}
                onApplyStartingWeights={handleApplyStartingWeights}
                onOpenPtInTrain={(openSchedule = false) => {
                  setRequestedTrainDayKey(PT_DAY_KEY);
                  setRequestedOpenSchedule(openSchedule);
                  setTab('train');
                }}
                requestedSection={requestedSettingsSection}
                onConsumeRequestedSection={() => setRequestedSettingsSection(null)}
                demoMode={demoMode}
                onEnterDemoMode={enterDemoMode}
                onExitDemoMode={exitDemoMode}
              />
            )}
          </Suspense>
        </PullToRefresh>
      </main>

      <Suspense fallback={null}>
        {showOnboarding && !userId && !demoMode && (
          <OnboardingModal
            initialUnits={settings.units}
            onComplete={handleCompleteOnboarding}
            onSignedIn={() => {
              markOnboarded();
              saveLastSeenRelease(LATEST_RELEASE.version);
              setShowOnboarding(false);
            }}
            onExploreDemo={enterDemoMode}
          />
        )}

        {!showOnboarding &&
          !demoMode &&
          !userId &&
          ((authReady && trialStatus.isLocked) || showTrialAuthModal) && (
            <TrialLockModal
              locked={Boolean(authReady && trialStatus.isLocked)}
              workoutsCount={workouts.length}
              plannedCount={plannedWorkouts.length}
              onExportBackup={handleExportJsonBackup}
              onAuthenticated={() => {
                markOnboarded();
                saveLastSeenRelease(LATEST_RELEASE.version);
                setShowTrialAuthModal(false);
              }}
              onClose={
                authReady && trialStatus.isLocked
                  ? undefined
                  : () => setShowTrialAuthModal(false)
              }
            />
          )}

        {showWhatsNew && (!showOnboarding || Boolean(userId)) && !trialStatus.isLocked && (
          <WhatsNewModal onClose={handleCloseWhatsNew} />
        )}
      </Suspense>

      {activeDraft && !isWorkoutFullscreen && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md">
          {!confirmMinimizedCancel ? (
            <div className="w-full h-12 rounded-2xl bg-[var(--accent)] text-white font-bold text-sm pl-4 pr-2 shadow-xl flex items-center justify-between gap-2">
              <button
                onClick={() => setIsWorkoutFullscreen(true)}
                className="flex-1 flex items-center justify-between gap-2 min-w-0 h-full"
              >
                <span className="truncate">In Progress: {activeDraft.title}</span>
                <span className="flex items-center gap-1 shrink-0">
                  <Play className="h-4 w-4 fill-current" />
                  Resume
                </span>
              </button>
              <button
                onClick={() => setConfirmMinimizedCancel(true)}
                className="h-8 w-8 rounded-xl bg-black/20 hover:bg-black/30 flex items-center justify-center shrink-0"
                aria-label="Cancel active workout"
                title="Cancel workout"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="w-full h-12 rounded-2xl bg-[var(--bg-card)] border border-red-500/40 px-3 shadow-xl flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-red-300 truncate">
                Cancel active workout?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setConfirmMinimizedCancel(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] font-medium"
                >
                  Keep
                </button>
                <button
                  onClick={() => {
                    clearWorkoutNotifications();
                    handleChangeDraft(null);
                    setConfirmMinimizedCancel(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-red-500 text-white font-semibold"
                >
                  Discard
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <Suspense fallback={null}>
        {activePtPlanToken && !demoMode && (
          <PtPlanPreviewModal
            token={activePtPlanToken}
            userId={userId}
            userEmail={userEmail}
            customExercises={customExercises}
            onRequireSignIn={() => {
              setShowOnboarding(false);
              setShowTrialAuthModal(true);
            }}
            onClaimSuccess={async (claimed) => {
              const ptConfig = prescriptionToPhysicalTherapyConfig(
                claimed.prescription,
                claimed.clinician
              );
              handleUpdateSettings({ physicalTherapy: ptConfig });

              const exerciseMap = buildExerciseMap(customExercises);
              const ptSchedule = buildPtScheduleFromPrescription({
                prescription: {
                  clinicianId: claimed.prescription.clinicianId,
                  programName: claimed.prescription.programName,
                  sessionsPerWeek: claimed.prescription.sessionsPerWeek,
                  durationWeeks: claimed.prescription.durationWeeks,
                  weekdays: claimed.prescription.weekdays,
                  startDate: claimed.prescription.startDate,
                  clinicianNotes: claimed.prescription.clinicianNotes,
                  exercises: claimed.prescription.exercises,
                },
                exerciseMap,
              });
              if (ptSchedule.length > 0) {
                handleBatchUpdatePlannedWorkouts(ptSchedule, []);
              }

              if (userId) {
                await loadAthleteCoachLinks(userId);
                await runSync(userId, false);
              }
              clearPendingPtPlanToken();
              setActivePtPlanToken(null);
              setRequestedTrainDayKey(PT_DAY_KEY);
              setTab('train');
              setStravaMessage(
                `Imported "${claimed.prescription.programName}" (${ptSchedule.length} scheduled PT sessions)!`
              );
            }}
            onClose={() => {
              clearPendingPtPlanToken();
              setActivePtPlanToken(null);
            }}
          />
        )}

        {showInstallPhoneModal && (
          <InstallPhoneModal
            canNativeInstall={Boolean(deferredInstallPrompt)}
            onTriggerNativeInstall={handleTriggerNativeInstall}
            onClose={() => setShowInstallPhoneModal(false)}
          />
        )}

        {showBillingModal && (
          <BillingModal
            userEmail={userEmail}
            entitlements={entitlements}
            access={entitlementAccess}
            billingConfig={billingConfig}
            tempoHqConnected={tempoHqStatus.connected}
            initialAction={billingModalAction}
            ptGateFeatureLabel={ptGateFeatureLabel}
            onStartPtFullAppTrial={handleStartPtFullAppTrial}
            onRefreshEntitlements={async () => {
              if (userId) {
                const next = await fetchUserEntitlements(userId);
                setEntitlements(next);
              }
            }}
            onOpenAccountSettings={() => setTab('settings')}
            onClose={() => {
              setShowBillingModal(false);
              setBillingModalAction(null);
              setPtGateFeatureLabel(null);
              pendingPtGateActionRef.current = null;
            }}
          />
        )}
      </Suspense>

      {nativeOAuthBounceHref && (
        <div className="fixed top-4 inset-x-4 z-[80] max-w-md mx-auto rounded-2xl border border-[var(--accent)]/50 bg-[var(--bg-card)] shadow-2xl p-4 flex items-center justify-between gap-3">
          <div className="text-xs text-[var(--text-primary)] font-semibold">
            Finish connecting inside the Foundry app
          </div>
          <a
            href={nativeOAuthBounceHref}
            className="shrink-0 h-9 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center justify-center"
          >
            Open App
          </a>
        </div>
      )}

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-md safe-bottom">
        <div
          className="max-w-xl mx-auto grid h-16"
          style={{
            gridTemplateColumns: `repeat(${desktopNavItems.length}, minmax(0, 1fr))`,
          }}
        >
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
