export const REFERRAL_REWARD_CENTS = 750;
export const REFERRAL_MAX_REWARDED = 10;
export const REFERRAL_MAX_CREDIT_CENTS = 7500;
export const REFERRAL_FRIEND_FREE_MONTHS = 3;
export const REFERRAL_FRIEND_FREE_DAYS = 90;

const PENDING_REFERRAL_STORAGE_KEY = 'foundry_pending_referral_code_v1';

export function sanitizeReferralCode(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{4,24}$/.test(cleaned)) return null;
  return cleaned;
}

export function getPendingReferralCode(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return sanitizeReferralCode(localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function setPendingReferralCode(code: string): string | null {
  const sanitized = sanitizeReferralCode(code);
  if (!sanitized) return null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, sanitized);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
  return sanitized;
}

export function clearPendingReferralCode(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

/**
 * Captures `?ref=CODE` from the current URL into localStorage and strips `ref`
 * from the browser address bar without triggering a reload.
 */
export function captureReferralCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('ref');
  const code = sanitizeReferralCode(raw);
  if (!code) return getPendingReferralCode();

  setPendingReferralCode(code);
  params.delete('ref');
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', nextUrl);
  return code;
}

export function formatReferralCreditSummary(
  rewardedCount: number,
  creditEarnedCents: number
): string {
  const clampedCount = Math.max(0, Math.min(REFERRAL_MAX_REWARDED, Math.floor(rewardedCount)));
  const clampedCents = Math.max(0, Math.min(REFERRAL_MAX_CREDIT_CENTS, Math.round(creditEarnedCents)));
  if (clampedCount <= 0 || clampedCents <= 0) {
    return 'Invite friends — earn $7.50 per paid unlock (up to 5 years free)';
  }
  if (clampedCount >= REFERRAL_MAX_REWARDED) {
    return '5 full years free earned (10/10 max cap reached)';
  }
  const years = clampedCount * 0.5;
  if (clampedCount === 1) {
    return '50% off 1 year of Annual Sync Pass earned';
  }
  if (Number.isInteger(years)) {
    return `${years} full ${years === 1 ? 'year' : 'years'} of Annual Sync Pass free`;
  }
  return `${years} years of Annual Sync Pass free`;
}
