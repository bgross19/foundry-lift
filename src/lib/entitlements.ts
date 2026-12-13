import { MODEL_2_PRICING } from '../data/pricing';
import { BILLING_ENFORCEMENT_ENABLED } from './featureFlags';
import { getSupabaseClient } from './supabase';
import type { TrialStatus } from './trial';

export type EntitlementSource = 'apple' | 'google' | 'stripe' | 'promo';
export type SyncPassStatus = 'none' | 'active' | 'grace' | 'expired';

export interface UserEntitlements {
  appUnlocked: boolean;
  appUnlockVersion: string | null;
  appUnlockSource: EntitlementSource | null;
  appUnlockedAt: string | null;
  syncPassStatus: SyncPassStatus;
  syncPassSource: EntitlementSource | null;
  syncPassExpiresAt: string | null;
  tempohqDiscountEligible: boolean;
  tempohqAdjustmentClaimedAt: string | null;
  referralCode: string | null;
  referredByUserId: string | null;
  referralCreditEarnedCents: number;
  referralCreditPendingCents: number;
  referralRewardedCount: number;
  cachedAt: string | null;
}

export interface EntitlementAccess {
  canUseApp: boolean;
  canUseCloudSync: boolean;
  hasAppUnlock: boolean;
  hasActiveSyncPass: boolean;
  inOfflineGrace: boolean;
  billingEnforced: boolean;
  hasFreePtPatientAccess: boolean;
}

export const SYNC_PASS_OFFLINE_GRACE_MS =
  MODEL_2_PRICING.offlineGraceDays * 24 * 60 * 60 * 1000;

export const DEFAULT_ENTITLEMENTS: UserEntitlements = {
  appUnlocked: false,
  appUnlockVersion: null,
  appUnlockSource: null,
  appUnlockedAt: null,
  syncPassStatus: 'none',
  syncPassSource: null,
  syncPassExpiresAt: null,
  tempohqDiscountEligible: false,
  tempohqAdjustmentClaimedAt: null,
  referralCode: null,
  referredByUserId: null,
  referralCreditEarnedCents: 0,
  referralCreditPendingCents: 0,
  referralRewardedCount: 0,
  cachedAt: null,
};

const CACHE_KEY_PREFIX = 'foundry_entitlements_v1:';

function cacheKey(userId: string): string {
  return `${CACHE_KEY_PREFIX}${userId}`;
}

export function loadCachedEntitlements(userId: string): UserEntitlements | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserEntitlements>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...DEFAULT_ENTITLEMENTS,
      ...parsed,
      appUnlocked: Boolean(parsed.appUnlocked),
    };
  } catch {
    return null;
  }
}

export function saveCachedEntitlements(userId: string, ent: UserEntitlements): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(cacheKey(userId), JSON.stringify(ent));
  } catch {
    // Ignore storage quota or private browsing failures
  }
}

export function clearCachedEntitlements(userId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(cacheKey(userId));
  } catch {
    // Ignore storage failures
  }
}

/**
 * Resolves effective Model 2 permissions cleanly from cached/fetched entitlements
 * and current 7-day trial state. Offline gym/track sessions honor a 7-day grace window
 * on Sync Pass renewals and never lock out a purchased Lifetime App Unlock.
 */
export function resolveEntitlementAccess(params: {
  entitlements: UserEntitlements | null;
  trialStatus: TrialStatus;
  billingEnforced?: boolean;
  hasFreePtPatientLink?: boolean;
  nowMs?: number;
}): EntitlementAccess {
  const {
    entitlements,
    trialStatus,
    billingEnforced = BILLING_ENFORCEMENT_ENABLED,
    hasFreePtPatientLink = false,
    nowMs = Date.now(),
  } = params;

  const hasAppUnlock = Boolean(entitlements?.appUnlocked);
  const status = entitlements?.syncPassStatus ?? 'none';

  let hasActiveSyncPass = false;
  let inOfflineGrace = false;

  if (status === 'active' || status === 'grace') {
    const expiresAt = entitlements?.syncPassExpiresAt ?? null;
    if (!expiresAt) {
      hasActiveSyncPass = true;
      inOfflineGrace = status === 'grace';
    } else {
      const expiresMs = new Date(expiresAt).getTime();
      if (Number.isFinite(expiresMs)) {
        if (nowMs <= expiresMs) {
          hasActiveSyncPass = true;
          inOfflineGrace = status === 'grace';
        } else if (nowMs <= expiresMs + SYNC_PASS_OFFLINE_GRACE_MS) {
          hasActiveSyncPass = true;
          inOfflineGrace = true;
        }
      }
    }
  }

  const hasFreePtPatientAccess = Boolean(hasFreePtPatientLink);

  if (!billingEnforced) {
    return {
      canUseApp: !trialStatus.isLocked,
      canUseCloudSync: true,
      hasAppUnlock,
      hasActiveSyncPass,
      inOfflineGrace,
      billingEnforced: false,
      hasFreePtPatientAccess,
    };
  }

  const inTrialOrLocal =
    trialStatus.mode === 'demo' ||
    trialStatus.mode === 'local_only_no_cloud' ||
    trialStatus.mode === 'not_started' ||
    trialStatus.mode === 'active';

  const canUseApp = inTrialOrLocal || hasAppUnlock || hasFreePtPatientAccess;
  const canUseCloudSync =
    trialStatus.mode === 'active' || hasActiveSyncPass || hasFreePtPatientAccess;

  return {
    canUseApp,
    canUseCloudSync,
    hasAppUnlock,
    hasActiveSyncPass,
    inOfflineGrace,
    billingEnforced: true,
    hasFreePtPatientAccess,
  };
}

export async function fetchUserEntitlements(userId: string): Promise<UserEntitlements> {
  const cached = loadCachedEntitlements(userId);
  const sb = getSupabaseClient();
  if (!sb) {
    return cached ?? DEFAULT_ENTITLEMENTS;
  }

  try {
    let data: Record<string, unknown> | null = null;
    const primary = await sb
      .from('user_entitlements')
      .select(
        'app_unlocked,app_unlock_version,app_unlock_source,app_unlocked_at,sync_pass_status,sync_pass_source,sync_pass_expires_at,tempohq_discount_eligible,tempohq_adjustment_claimed_at,referral_code,referred_by_user_id,referral_credit_earned_cents,referral_credit_pending_cents,referral_rewarded_count'
      )
      .eq('user_id', userId)
      .maybeSingle();

    if (primary.error) {
      const fallback = await sb
        .from('user_entitlements')
        .select(
          'app_unlocked,app_unlock_version,app_unlock_source,app_unlocked_at,sync_pass_status,sync_pass_source,sync_pass_expires_at'
        )
        .eq('user_id', userId)
        .maybeSingle();
      if (fallback.error) {
        return cached ?? DEFAULT_ENTITLEMENTS;
      }
      data = (fallback.data as Record<string, unknown> | null) ?? null;
    } else {
      data = (primary.data as Record<string, unknown> | null) ?? null;
    }

    const row = data as {
      app_unlocked?: boolean;
      app_unlock_version?: string | null;
      app_unlock_source?: EntitlementSource | null;
      app_unlocked_at?: string | null;
      sync_pass_status?: SyncPassStatus;
      sync_pass_source?: EntitlementSource | null;
      sync_pass_expires_at?: string | null;
      tempohq_discount_eligible?: boolean;
      tempohq_adjustment_claimed_at?: string | null;
      referral_code?: string | null;
      referred_by_user_id?: string | null;
      referral_credit_earned_cents?: number | null;
      referral_credit_pending_cents?: number | null;
      referral_rewarded_count?: number | null;
    } | null;

    const resolved: UserEntitlements = {
      appUnlocked: Boolean(row?.app_unlocked),
      appUnlockVersion: row?.app_unlock_version ?? null,
      appUnlockSource: row?.app_unlock_source ?? null,
      appUnlockedAt: row?.app_unlocked_at ?? null,
      syncPassStatus: row?.sync_pass_status ?? 'none',
      syncPassSource: row?.sync_pass_source ?? null,
      syncPassExpiresAt: row?.sync_pass_expires_at ?? null,
      tempohqDiscountEligible: Boolean(row?.tempohq_discount_eligible),
      tempohqAdjustmentClaimedAt: row?.tempohq_adjustment_claimed_at ?? null,
      referralCode: row?.referral_code ?? null,
      referredByUserId: row?.referred_by_user_id ?? null,
      referralCreditEarnedCents: Number(row?.referral_credit_earned_cents ?? 0),
      referralCreditPendingCents: Number(row?.referral_credit_pending_cents ?? 0),
      referralRewardedCount: Number(row?.referral_rewarded_count ?? 0),
      cachedAt: new Date().toISOString(),
    };

    saveCachedEntitlements(userId, resolved);
    return resolved;
  } catch {
    return cached ?? DEFAULT_ENTITLEMENTS;
  }
}
