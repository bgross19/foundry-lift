import { GYM_PROFILE_PRESETS, SPLITS } from '../data/splits';
import type {
  GymProfileId,
  SplitId,
  StartingWeightBaselines,
  Units,
  UserSettings,
} from '../types/workout';
import {
  closeExternalAuthBrowser,
  isExternalOAuthState,
  isNativePlatform,
  openExternalAuthUrl,
} from './nativePlatform';
import { getSupabaseClient } from './supabase';

export const PENDING_ONBOARDING_KEY = 'foundry_pending_onboarding_v1';
export const PENDING_ONBOARDING_TTL_MS = 30 * 60 * 1000;
export const NATIVE_OAUTH_CALLBACK_URL = 'com.foundrylift.app://auth-callback';

export interface PendingOnboardingState {
  gymProfile: Exclude<GymProfileId, 'custom'>;
  splitId: SplitId;
  startingWeights: StartingWeightBaselines | null;
  units: Units;
  runnerEnabled: boolean;
  createdAt: number;
}

export function savePendingOnboarding(
  state: Omit<PendingOnboardingState, 'createdAt'>
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const payload: PendingOnboardingState = {
      ...state,
      createdAt: Date.now(),
    };
    localStorage.setItem(PENDING_ONBOARDING_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function consumePendingOnboarding(
  nowMs = Date.now()
): PendingOnboardingState | null {
  if (typeof localStorage === 'undefined') return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PENDING_ONBOARDING_KEY);
    localStorage.removeItem(PENDING_ONBOARDING_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingOnboardingState>;
    if (
      !parsed ||
      typeof parsed.createdAt !== 'number' ||
      nowMs - parsed.createdAt > PENDING_ONBOARDING_TTL_MS ||
      !parsed.gymProfile ||
      !parsed.splitId ||
      !parsed.units ||
      typeof parsed.runnerEnabled !== 'boolean'
    ) {
      return null;
    }
    return parsed as PendingOnboardingState;
  } catch {
    return null;
  }
}

export function applyPendingOnboardingToSettings(
  base: UserSettings,
  pending: PendingOnboardingState
): UserSettings {
  const unitsChanged = pending.units !== base.units;
  return {
    ...base,
    activeGymProfile: pending.gymProfile,
    equipment: { ...GYM_PROFILE_PRESETS[pending.gymProfile].equipment },
    activeSplit: pending.splitId,
    liftsPerWorkout: SPLITS[pending.splitId].defaultLifts,
    units: pending.units,
    runnerFeaturesEnabled: pending.runnerEnabled,
    barbellWeight: unitsChanged
      ? pending.units === 'kg'
        ? 20
        : 45
      : base.barbellWeight,
    maxDumbbellWeight: unitsChanged
      ? pending.units === 'kg'
        ? 36
        : 80
      : base.maxDumbbellWeight,
    startingWeights: pending.startingWeights,
    updatedAt: new Date().toISOString(),
  };
}

export function getGoogleOAuthRedirectUrl(
  native = isNativePlatform(),
  loc?: { origin: string; pathname: string }
): string {
  if (native) return NATIVE_OAUTH_CALLBACK_URL;
  const resolved =
    loc ??
    (typeof window !== 'undefined'
      ? window.location
      : { origin: 'https://app.foundrylift.com', pathname: '/' });
  return `${resolved.origin}${resolved.pathname}`;
}

export async function signInWithGoogle(
  pendingOnboarding?: Omit<PendingOnboardingState, 'createdAt'>
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    throw new Error('Cloud authentication is unavailable right now.');
  }
  if (pendingOnboarding) {
    savePendingOnboarding(pendingOnboarding);
  }
  const native = isNativePlatform();
  const redirectTo = getGoogleOAuthRedirectUrl(native);
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: native,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });
  if (error) throw error;
  if (native && data?.url) {
    await openExternalAuthUrl(data.url);
  }
}

export async function handleNativeOAuthCallbackUrl(
  incomingUrl: string
): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(incomingUrl);
  } catch {
    return false;
  }

  const state = parsed.searchParams.get('state');
  if (isExternalOAuthState(state)) {
    return false;
  }

  const sb = getSupabaseClient();
  if (!sb) return false;

  const tokenHash = parsed.searchParams.get('token_hash');
  const otpType = parsed.searchParams.get('type');
  if (tokenHash && otpType) {
    await sb.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType as 'recovery' | 'magiclink' | 'signup' | 'email_change' | 'email',
    });
    void closeExternalAuthBrowser();
    return true;
  }

  const code = parsed.searchParams.get('code');
  if (code) {
    await sb.auth.exchangeCodeForSession(code);
    void closeExternalAuthBrowser();
    return true;
  }

  if (parsed.hash) {
    const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    if (accessToken && refreshToken) {
      await sb.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      void closeExternalAuthBrowser();
      return true;
    }
  }

  return false;
}
