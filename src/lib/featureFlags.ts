/**
 * Feature flags for staged or shelved platform capabilities.
 * Set `COACHING_FEATURES_ENABLED = true` to re-enable Coach Workspace,
 * athlete invite codes, and coach banners across the app without losing any code.
 */
export const COACHING_FEATURES_ENABLED: boolean = false;

/**
 * Keeps Foundry 100% unlocked during Early Access & App Store / Play Store
 * onboarding until Apple IAP, Google Play Billing, and Stripe webhooks go live.
 */
export const BILLING_ENFORCEMENT_ENABLED: boolean = false;
