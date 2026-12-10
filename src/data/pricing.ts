/**
 * Canonical Model 2 ("Buy Once, Optional Sync Pass") pricing configuration.
 * Keep store product IDs and display prices aligned across landing.html,
 * terms.html, support.html, docs, and client entitlement helpers.
 */
export const MODEL_2_PRICING = {
  trialDays: 3,
  appUnlockVersion: 'v2',
  appUnlockPriceUsd: 19.99,
  appUnlockDisplay: '$19.99',
  syncPassAnnualPriceUsd: 14.99,
  syncPassAnnualDisplay: '$14.99/yr',
  syncPassMonthlyPriceUsd: 1.99,
  syncPassMonthlyDisplay: '$1.99/mo',
  offlineGraceDays: 7,
  productIds: {
    appUnlock: 'foundry_app_unlock_v2',
    syncPassAnnual: 'foundry_sync_pass_annual',
    syncPassMonthly: 'foundry_sync_pass_monthly',
  },
} as const;
