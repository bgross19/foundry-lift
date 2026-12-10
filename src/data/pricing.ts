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
  syncPassAnnualPriceUsd: 14.99,
  syncPassAnnualDisplay: '$14.99/yr',
  syncPassMonthlyPriceUsd: 1.99,
  syncPassMonthlyDisplay: '$1.99/mo',
  offlineGraceDays: 7,
  productIds: {
    appUnlock: 'foundry_app_unlock_v2',
    appUnlockFounding: 'foundry_app_unlock_v2_founding',
    syncPassAnnual: 'foundry_sync_pass_annual',
    syncPassMonthly: 'foundry_sync_pass_monthly',
  },
} as const;

export interface ActiveAppUnlockOffer {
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

export function getActiveAppUnlockOffer(
  promoEnabled: boolean = FOUNDING_MEMBER_PROMO_ENABLED
): ActiveAppUnlockOffer {
  if (promoEnabled) {
    return {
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
