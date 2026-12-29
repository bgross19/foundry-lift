import { beforeEach, describe, expect, it } from 'vitest';
import {
  getActiveAppUnlockOffer,
  getSyncPassPricing,
  MODEL_2_PRICING,
} from '../../data/pricing';
import type { CheckoutProduct } from '../billingClient';
import {
  clearCachedEntitlements,
  DEFAULT_ENTITLEMENTS,
  isPtOnlyPlannedWorkout,
  isPtOnlyWorkout,
  loadCachedEntitlements,
  resolveEntitlementAccess,
  saveCachedEntitlements,
  type UserEntitlements,
} from '../entitlements';
import { isExternalWebBillingAllowed } from '../nativePlatform';
import type { TrialStatus } from '../trial';

const DAY_MS = 24 * 60 * 60 * 1000;

function makeTrial(mode: TrialStatus['mode']): TrialStatus {
  return {
    mode,
    isLocked: mode === 'expired',
    remainingMs: mode === 'expired' ? 0 : 2 * DAY_MS,
    remainingDaysCeil: mode === 'expired' ? 0 : 2,
    remainingHoursCeil: mode === 'expired' ? 0 : 48,
  };
}

describe('Model 2 entitlements ("Buy Once, Optional Sync Pass")', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
  });

  it('keeps canonical Model 2 product IDs and prices consistent', () => {
    expect(MODEL_2_PRICING.trialDays).toBe(7);
    expect(MODEL_2_PRICING.appUnlockPriceUsd).toBe(24.99);
    expect(MODEL_2_PRICING.foundingMemberPriceUsd).toBe(19.99);
    expect(MODEL_2_PRICING.foundingMemberDiscountUsd).toBe(5);
    expect(MODEL_2_PRICING.syncPassAnnualPriceUsd).toBe(14.99);
    expect(MODEL_2_PRICING.syncPassMonthlyPriceUsd).toBe(1.99);
    expect(MODEL_2_PRICING.productIds.appUnlock).toBe('foundry_app_unlock_v2');
    expect(MODEL_2_PRICING.productIds.appUnlockFounding).toBe(
      'foundry_app_unlock_v2_founding'
    );
    expect(MODEL_2_PRICING.productIds.syncPassAnnual).toBe('foundry_sync_pass_annual');
  });

  it('switches cleanly between Founding Member ($19.99) and standard ($24.99) unlock offer', () => {
    const promo = getActiveAppUnlockOffer(true);
    expect(promo.isFoundingMemberPromo).toBe(true);
    expect(promo.display).toBe('$19.99');
    expect(promo.regularDisplay).toBe('$24.99');
    expect(promo.savingsUsd).toBe(5);
    expect(promo.productId).toBe('foundry_app_unlock_v2_founding');
    expect(promo.promoCode).toBe('FOUNDING');

    const standard = getActiveAppUnlockOffer(false);
    expect(standard.isFoundingMemberPromo).toBe(false);
    expect(standard.display).toBe('$24.99');
    expect(standard.savingsUsd).toBe(0);
    expect(standard.productId).toBe('foundry_app_unlock_v2');
    expect(standard.promoCode).toBeNull();
  });

  it('allows full access during Early Access when billingEnforced is false', () => {
    const activeAccess = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('authenticated'),
      billingEnforced: false,
    });
    expect(activeAccess.canUseApp).toBe(true);
    expect(activeAccess.canUseCloudSync).toBe(true);
    expect(activeAccess.billingEnforced).toBe(false);

    const lockedTrial = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('expired'),
      billingEnforced: false,
    });
    expect(lockedTrial.canUseApp).toBe(false);
  });

  it('allows both app and cloud sync during active 7-day trial when enforced', () => {
    const access = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('active'),
      billingEnforced: true,
    });
    expect(access.canUseApp).toBe(true);
    expect(access.canUseCloudSync).toBe(true);
  });

  it('locks app and cloud sync when trial expires and user has no unlock', () => {
    const access = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('expired'),
      billingEnforced: true,
    });
    expect(access.canUseApp).toBe(false);
    expect(access.canUseCloudSync).toBe(false);
  });

  it('keeps purchased Foundry v2 app unlocked permanently even when Sync Pass is none or expired', () => {
    const unlockedNoSync: UserEntitlements = {
      ...DEFAULT_ENTITLEMENTS,
      appUnlocked: true,
      appUnlockVersion: 'v2',
      appUnlockSource: 'apple',
      syncPassStatus: 'none',
    };
    const accessNone = resolveEntitlementAccess({
      entitlements: unlockedNoSync,
      trialStatus: makeTrial('expired'),
      billingEnforced: true,
    });
    expect(accessNone.canUseApp).toBe(true);
    expect(accessNone.canUseCloudSync).toBe(false);
    expect(accessNone.hasAppUnlock).toBe(true);

    const accessExpiredSync = resolveEntitlementAccess({
      entitlements: {
        ...unlockedNoSync,
        syncPassStatus: 'expired',
        syncPassExpiresAt: '2026-12-01T00:00:00.000Z',
      },
      trialStatus: makeTrial('expired'),
      billingEnforced: true,
      nowMs: Date.parse('2026-12-10T00:00:00.000Z'),
    });
    expect(accessExpiredSync.canUseApp).toBe(true);
    expect(accessExpiredSync.canUseCloudSync).toBe(false);
  });

  it('honors active Sync Pass and 7-day offline grace window cleanly', () => {
    const baseMs = Date.parse('2026-12-10T00:00:00.000Z');
    const ent: UserEntitlements = {
      ...DEFAULT_ENTITLEMENTS,
      appUnlocked: true,
      appUnlockVersion: 'v2',
      appUnlockSource: 'stripe',
      syncPassStatus: 'active',
      syncPassSource: 'stripe',
      syncPassExpiresAt: new Date(baseMs + 5 * DAY_MS).toISOString(),
    };

    const active = resolveEntitlementAccess({
      entitlements: ent,
      trialStatus: makeTrial('authenticated'),
      billingEnforced: true,
      nowMs: baseMs,
    });
    expect(active.canUseApp).toBe(true);
    expect(active.canUseCloudSync).toBe(true);
    expect(active.hasActiveSyncPass).toBe(true);
    expect(active.inOfflineGrace).toBe(false);

    // 3 days past expiration -> inside 7-day offline grace window
    const inGrace = resolveEntitlementAccess({
      entitlements: ent,
      trialStatus: makeTrial('authenticated'),
      billingEnforced: true,
      nowMs: baseMs + 8 * DAY_MS,
    });
    expect(inGrace.canUseApp).toBe(true);
    expect(inGrace.canUseCloudSync).toBe(true);
    expect(inGrace.inOfflineGrace).toBe(true);

    // 8 days past expiration -> outside 7-day offline grace window, but app stays unlocked!
    const pastGrace = resolveEntitlementAccess({
      entitlements: ent,
      trialStatus: makeTrial('authenticated'),
      billingEnforced: true,
      nowMs: baseMs + 13 * DAY_MS,
    });
    expect(pastGrace.canUseApp).toBe(true);
    expect(pastGrace.canUseCloudSync).toBe(false);
    expect(pastGrace.inOfflineGrace).toBe(false);
  });

  it('persists, reads, and clears cached entitlements safely in localStorage', () => {
    const sample: UserEntitlements = {
      ...DEFAULT_ENTITLEMENTS,
      appUnlocked: true,
      appUnlockVersion: 'v2',
      appUnlockSource: 'google',
      syncPassStatus: 'active',
      cachedAt: '2026-12-10T12:00:00.000Z',
    };

    saveCachedEntitlements('user-123', sample);
    expect(loadCachedEntitlements('user-123')).toEqual(sample);

    clearCachedEntitlements('user-123');
    expect(loadCachedEntitlements('user-123')).toBeNull();
  });

  it('computes regular and TempoHQ Sync Pass annual vs monthly savings and supports bundle checkout', () => {
    const regular = getSyncPassPricing(false);
    expect(regular.monthlyPriceUsd).toBe(1.99);
    expect(regular.annualPriceUsd).toBe(14.99);
    expect(Math.round((regular.monthlyPriceUsd * 12 - regular.annualPriceUsd) * 100)).toBe(889);

    const tempohq = getSyncPassPricing(true);
    expect(tempohq.monthlyPriceUsd).toBe(1.0);
    expect(tempohq.annualPriceUsd).toBe(7.5);
    expect(Math.round((tempohq.monthlyPriceUsd * 12 - tempohq.annualPriceUsd) * 100)).toBe(450);

    const products: CheckoutProduct[] = [
      'app_unlock',
      'app_unlock_with_sync_trial',
      'sync_pass_annual',
      'sync_pass_monthly',
    ];
    expect(products).toContain('app_unlock_with_sync_trial');
  });

  it('scopes linked PT patients to free PT + sync until they start the 7-day full-app trial or unlock', () => {
    const baseMs = Date.parse('2026-12-13T12:00:00.000Z');

    for (const billingEnforced of [true, false]) {
      const beforeTrial = resolveEntitlementAccess({
        entitlements: DEFAULT_ENTITLEMENTS,
        trialStatus: makeTrial('authenticated'),
        billingEnforced,
        hasFreePtPatientLink: true,
        ptFullAppTrialStartedAt: null,
        nowMs: baseMs,
      });

      expect(beforeTrial.hasFreePtPatientAccess).toBe(true);
      expect(beforeTrial.canUsePtWorkouts).toBe(true);
      expect(beforeTrial.canUseCloudSync).toBe(true);
      expect(beforeTrial.canUseApp).toBe(false);
      expect(beforeTrial.isPtOnlyMode).toBe(true);
      expect(beforeTrial.canStartPtFullAppTrial).toBe(true);
      expect(beforeTrial.ptFullAppTrial.mode).toBe('not_started');
    }

    const trialStartedAt = new Date(baseMs).toISOString();
    const duringTrial = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('authenticated'),
      billingEnforced: true,
      hasFreePtPatientLink: true,
      ptFullAppTrialStartedAt: trialStartedAt,
      nowMs: baseMs + 2 * DAY_MS,
    });
    expect(duringTrial.canUseApp).toBe(true);
    expect(duringTrial.canUsePtWorkouts).toBe(true);
    expect(duringTrial.isPtOnlyMode).toBe(false);
    expect(duringTrial.canStartPtFullAppTrial).toBe(false);
    expect(duringTrial.ptFullAppTrial.mode).toBe('active');
    expect(duringTrial.ptFullAppTrial.remainingDaysCeil).toBe(5);

    const afterTrial = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('authenticated'),
      billingEnforced: true,
      hasFreePtPatientLink: true,
      ptFullAppTrialStartedAt: trialStartedAt,
      nowMs: baseMs + 8 * DAY_MS,
    });
    expect(afterTrial.canUsePtWorkouts).toBe(true);
    expect(afterTrial.canUseCloudSync).toBe(true);
    expect(afterTrial.canUseApp).toBe(false);
    expect(afterTrial.isPtOnlyMode).toBe(true);
    expect(afterTrial.canStartPtFullAppTrial).toBe(false);
    expect(afterTrial.ptFullAppTrial.mode).toBe('expired');

    const purchased = resolveEntitlementAccess({
      entitlements: {
        ...DEFAULT_ENTITLEMENTS,
        appUnlocked: true,
        appUnlockVersion: 'v2',
        appUnlockSource: 'stripe',
      },
      trialStatus: makeTrial('authenticated'),
      billingEnforced: true,
      hasFreePtPatientLink: true,
      ptFullAppTrialStartedAt: trialStartedAt,
      nowMs: baseMs + 8 * DAY_MS,
    });
    expect(purchased.canUseApp).toBe(true);
    expect(purchased.canUsePtWorkouts).toBe(true);
    expect(purchased.isPtOnlyMode).toBe(false);
    expect(purchased.canStartPtFullAppTrial).toBe(false);
  });

  it('distinguishes PT-only sessions and planned sessions from Strength, Mobility, and Run sessions', () => {
    expect(isPtOnlyWorkout({ dayKey: 'physical_therapy' })).toBe(true);
    expect(isPtOnlyWorkout({ dayKey: 'mobility' })).toBe(false);
    expect(isPtOnlyWorkout({ dayKey: 'push' })).toBe(false);

    expect(
      isPtOnlyPlannedWorkout({ sport: 'physical_therapy', strengthDayKey: 'physical_therapy' })
    ).toBe(true);
    expect(isPtOnlyPlannedWorkout({ sport: 'strength', strengthDayKey: 'physical_therapy' })).toBe(
      true
    );
    expect(isPtOnlyPlannedWorkout({ sport: 'mobility', strengthDayKey: 'mobility' })).toBe(false);
    expect(isPtOnlyPlannedWorkout({ sport: 'run' })).toBe(false);
  });

  it('disables external web Stripe billing on native iOS/Android platforms while keeping web enabled', () => {
    expect(isExternalWebBillingAllowed(true)).toBe(false);
    expect(isExternalWebBillingAllowed(false)).toBe(true);
  });

  it('grants 7-day trial access to signed-in users via userCreatedAt when billing is enforced', () => {
    const nowMs = Date.parse('2026-12-28T12:00:00.000Z');
    const day2Access = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('authenticated'),
      billingEnforced: true,
      userCreatedAt: new Date(nowMs - 2 * DAY_MS).toISOString(),
      nowMs,
    });
    expect(day2Access.canUseApp).toBe(true);
    expect(day2Access.canUseCloudSync).toBe(true);

    const day9Access = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('authenticated'),
      billingEnforced: true,
      userCreatedAt: new Date(nowMs - 9 * DAY_MS).toISOString(),
      nowMs,
    });
    expect(day9Access.canUseApp).toBe(false);
    expect(day9Access.canUseCloudSync).toBe(false);

    const nativeOffline = resolveEntitlementAccess({
      entitlements: DEFAULT_ENTITLEMENTS,
      trialStatus: makeTrial('local_only_no_cloud'),
      billingEnforced: true,
      isNative: true,
      nowMs,
    });
    expect(nativeOffline.canUseApp).toBe(true);
    expect(nativeOffline.canUseCloudSync).toBe(false);
  });
});
