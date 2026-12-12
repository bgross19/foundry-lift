import { FOUNDING_MEMBER_PROMO_ENABLED } from '../lib/featureFlags';

/**
 * Canonical Model 2 ("Buy Once, Optional Sync Pass") pricing configuration.
 * Keep store product IDs and display prices aligned across landing.html,
 * terms.html, support.html, docs, and client entitlement helpers.
 */
export const MODEL_2_PRICING = {
  trialDays: 7,
  appUnlockVersion: 'v2',
  appUnlockPriceUsd: 24.99,
  appUnlockDisplay: '$24.99',
  foundingMemberPriceUsd: 19.99,
  foundingMemberDisplay: '$19.99',
  foundingMemberDiscountUsd: 5,
  foundingMemberPromoCode: 'FOUNDING',
  tempohqAppUnlockPriceUsd: 12.5,
  tempohqAppUnlockDisplay: '$12.50',
  syncPassAnnualPriceUsd: 14.99,
  syncPassAnnualDisplay: '$14.99/yr',
  tempohqSyncPassAnnualPriceUsd: 7.5,
  tempohqSyncPassAnnualDisplay: '$7.50/yr',
  syncPassMonthlyPriceUsd: 1.99,
  syncPassMonthlyDisplay: '$1.99/mo',
  tempohqSyncPassMonthlyPriceUsd: 1.0,
  tempohqSyncPassMonthlyDisplay: '$1.00/mo',
  offlineGraceDays: 7,
  productIds: {
    appUnlock: 'foundry_app_unlock_v2',
    appUnlockFounding: 'foundry_app_unlock_v2_founding',
    syncPassAnnual: 'foundry_sync_pass_annual',
    syncPassMonthly: 'foundry_sync_pass_monthly',
  },
} as const;

export interface ActiveAppUnlockOffer {
  isTempoHqDiscount: boolean;
  isFoundingMemberPromo: boolean;
  priceUsd: number;
  display: string;
  regularPriceUsd: number;
  regularDisplay: string;
  savingsUsd: number;
  productId: string;
  promoCode: string | null;
  badgeLabel: string;
}

export interface SyncPassPricing {
  isTempoHqDiscount: boolean;
  annualPriceUsd: number;
  annualAmountDisplay: string;
  annualDisplay: string;
  regularAnnualAmountDisplay: string;
  monthlyPriceUsd: number;
  monthlyAmountDisplay: string;
  monthlyDisplay: string;
  regularMonthlyAmountDisplay: string;
}

export function getActiveAppUnlockOffer(
  promoOrOptions:
    | boolean
    | { promoEnabled?: boolean; tempohqDiscountEligible?: boolean } = FOUNDING_MEMBER_PROMO_ENABLED
): ActiveAppUnlockOffer {
  const opts =
    typeof promoOrOptions === 'boolean'
      ? { promoEnabled: promoOrOptions, tempohqDiscountEligible: false }
      : {
          promoEnabled: promoOrOptions.promoEnabled ?? FOUNDING_MEMBER_PROMO_ENABLED,
          tempohqDiscountEligible: Boolean(promoOrOptions.tempohqDiscountEligible),
        };

  if (opts.tempohqDiscountEligible) {
    return {
      isTempoHqDiscount: true,
      isFoundingMemberPromo: false,
      priceUsd: MODEL_2_PRICING.tempohqAppUnlockPriceUsd,
      display: MODEL_2_PRICING.tempohqAppUnlockDisplay,
      regularPriceUsd: MODEL_2_PRICING.appUnlockPriceUsd,
      regularDisplay: MODEL_2_PRICING.appUnlockDisplay,
      savingsUsd: Number(
        (MODEL_2_PRICING.appUnlockPriceUsd - MODEL_2_PRICING.tempohqAppUnlockPriceUsd).toFixed(2)
      ),
      productId: MODEL_2_PRICING.productIds.appUnlock,
      promoCode: null,
      badgeLabel: 'TempoHQ Runner · 50% Off',
    };
  }

  if (opts.promoEnabled) {
    return {
      isTempoHqDiscount: false,
      isFoundingMemberPromo: true,
      priceUsd: MODEL_2_PRICING.foundingMemberPriceUsd,
      display: MODEL_2_PRICING.foundingMemberDisplay,
      regularPriceUsd: MODEL_2_PRICING.appUnlockPriceUsd,
      regularDisplay: MODEL_2_PRICING.appUnlockDisplay,
      savingsUsd: MODEL_2_PRICING.foundingMemberDiscountUsd,
      productId: MODEL_2_PRICING.productIds.appUnlockFounding,
      promoCode: MODEL_2_PRICING.foundingMemberPromoCode,
      badgeLabel: 'Founding Members · $5 Off',
    };
  }

  return {
    isTempoHqDiscount: false,
    isFoundingMemberPromo: false,
    priceUsd: MODEL_2_PRICING.appUnlockPriceUsd,
    display: MODEL_2_PRICING.appUnlockDisplay,
    regularPriceUsd: MODEL_2_PRICING.appUnlockPriceUsd,
    regularDisplay: MODEL_2_PRICING.appUnlockDisplay,
    savingsUsd: 0,
    productId: MODEL_2_PRICING.productIds.appUnlock,
    promoCode: null,
    badgeLabel: 'Own Forever · No Subscription',
  };
}

export function getSyncPassPricing(
  tempohqDiscountEligible = false
): SyncPassPricing {
  if (tempohqDiscountEligible) {
    return {
      isTempoHqDiscount: true,
      annualPriceUsd: MODEL_2_PRICING.tempohqSyncPassAnnualPriceUsd,
      annualAmountDisplay: '$7.50',
      annualDisplay: MODEL_2_PRICING.tempohqSyncPassAnnualDisplay,
      regularAnnualAmountDisplay: '$14.99',
      monthlyPriceUsd: MODEL_2_PRICING.tempohqSyncPassMonthlyPriceUsd,
      monthlyAmountDisplay: '$1.00',
      monthlyDisplay: MODEL_2_PRICING.tempohqSyncPassMonthlyDisplay,
      regularMonthlyAmountDisplay: '$1.99',
    };
  }

  return {
    isTempoHqDiscount: false,
    annualPriceUsd: MODEL_2_PRICING.syncPassAnnualPriceUsd,
    annualAmountDisplay: '$14.99',
    annualDisplay: MODEL_2_PRICING.syncPassAnnualDisplay,
    regularAnnualAmountDisplay: '$14.99',
    monthlyPriceUsd: MODEL_2_PRICING.syncPassMonthlyPriceUsd,
    monthlyAmountDisplay: '$1.99',
    monthlyDisplay: MODEL_2_PRICING.syncPassMonthlyDisplay,
    regularMonthlyAmountDisplay: '$1.99',
  };
}
