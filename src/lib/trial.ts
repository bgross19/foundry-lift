export const TRIAL_DURATION_DAYS = 7;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;

export type TrialMode =
  | 'demo'
  | 'authenticated'
  | 'local_only_no_cloud'
  | 'not_started'
  | 'active'
  | 'expired';

export interface TrialStatus {
  mode: TrialMode;
  isLocked: boolean;
  remainingMs: number;
  remainingDaysCeil: number;
  remainingHoursCeil: number;
}

export function computeTrialStatus(params: {
  userId: string | null;
  demoMode: boolean;
  isCloudConfigured: boolean;
  trialStartedAt: string | null;
  isNative?: boolean;
  nowMs?: number;
}): TrialStatus {
  const {
    userId,
    demoMode,
    isCloudConfigured,
    trialStartedAt,
    isNative = false,
    nowMs = Date.now(),
  } = params;

  if (demoMode) {
    return {
      mode: 'demo',
      isLocked: false,
      remainingMs: TRIAL_DURATION_MS,
      remainingDaysCeil: TRIAL_DURATION_DAYS,
      remainingHoursCeil: TRIAL_DURATION_DAYS * 24,
    };
  }

  if (userId) {
    return {
      mode: 'authenticated',
      isLocked: false,
      remainingMs: TRIAL_DURATION_MS,
      remainingDaysCeil: TRIAL_DURATION_DAYS,
      remainingHoursCeil: TRIAL_DURATION_DAYS * 24,
    };
  }

  if (!isCloudConfigured || isNative) {
    return {
      mode: 'local_only_no_cloud',
      isLocked: false,
      remainingMs: TRIAL_DURATION_MS,
      remainingDaysCeil: TRIAL_DURATION_DAYS,
      remainingHoursCeil: TRIAL_DURATION_DAYS * 24,
    };
  }

  const startMs = trialStartedAt ? new Date(trialStartedAt).getTime() : NaN;
  if (!trialStartedAt || !Number.isFinite(startMs)) {
    return {
      mode: 'not_started',
      isLocked: false,
      remainingMs: TRIAL_DURATION_MS,
      remainingDaysCeil: TRIAL_DURATION_DAYS,
      remainingHoursCeil: TRIAL_DURATION_DAYS * 24,
    };
  }

  const elapsedMs = Math.max(0, nowMs - startMs);
  const remainingMs = Math.max(0, TRIAL_DURATION_MS - elapsedMs);

  if (remainingMs <= 0) {
    return {
      mode: 'expired',
      isLocked: true,
      remainingMs: 0,
      remainingDaysCeil: 0,
      remainingHoursCeil: 0,
    };
  }

  return {
    mode: 'active',
    isLocked: false,
    remainingMs,
    remainingDaysCeil: Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))),
    remainingHoursCeil: Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000))),
  };
}

export function formatTrialCountdown(status: TrialStatus): string {
  if (status.mode !== 'active') return '';
  if (status.remainingHoursCeil > 24) {
    return `${status.remainingDaysCeil} day${status.remainingDaysCeil === 1 ? '' : 's'} left`;
  }
  if (status.remainingMs < 60 * 60 * 1000) {
    return '< 1 hour left';
  }
  return `${status.remainingHoursCeil} hour${status.remainingHoursCeil === 1 ? '' : 's'} left`;
}
