/**
 * Feature flags for staged or shelved platform capabilities.
 * Set `COACHING_FEATURES_ENABLED = true` / `PT_WORKSPACE_ENABLED = true`
 * once Coach & PT pricing is finalized, or enable locally on a single browser
 * via `?preview_workspaces=1` (disable with `?preview_workspaces=0`).
 */
export const COACHING_FEATURES_ENABLED: boolean = false;
export const PT_WORKSPACE_ENABLED: boolean = false;

export const PREVIEW_WORKSPACES_STORAGE_KEY = 'foundry_preview_workspaces_v1';

export function isPractitionerPreviewEnabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(PREVIEW_WORKSPACES_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPractitionerPreviewEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (enabled) {
      localStorage.setItem(PREVIEW_WORKSPACES_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(PREVIEW_WORKSPACES_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private browsing failures
  }
}

/**
 * Captures `?preview_workspaces=1` (enable) or `?preview_workspaces=0` (disable)
 * into localStorage and strips the query param cleanly from the URL.
 */
export function capturePractitionerPreviewFromUrl(): boolean {
  if (typeof window === 'undefined') return isPractitionerPreviewEnabled();
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('preview_workspaces');
  if (raw === '1' || raw === '0') {
    setPractitionerPreviewEnabled(raw === '1');
    params.delete('preview_workspaces');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }
  return isPractitionerPreviewEnabled();
}

export function isCoachingFeaturesAvailable(): boolean {
  return COACHING_FEATURES_ENABLED || isPractitionerPreviewEnabled();
}

export function isPtWorkspaceAvailable(): boolean {
  return PT_WORKSPACE_ENABLED || isPractitionerPreviewEnabled();
}

/**
 * Keeps Foundry 100% unlocked during Early Access & App Store / Play Store
 * onboarding until Apple IAP, Google Play Billing, and Stripe webhooks go live.
 */
export const BILLING_ENFORCEMENT_ENABLED: boolean = false;

/**
 * Single switch to offer the $19.99 Founding Members discount ($5 off $24.99)
 * using the `foundry_app_unlock_v2_founding` store SKU / `FOUNDING` promo code.
 * Set to `false` when the Founding Member window closes.
 */
export const FOUNDING_MEMBER_PROMO_ENABLED: boolean = true;

/**
 * Enables direct Garmin Connect API calls (`garmin-bridge` Edge Function).
 * Garmin Connect Developer Program access is approved and `garmin-bridge` /
 * `garmin-webhook` + `009_garmin_integration` are deployed on Supabase.
 */
export const GARMIN_BRIDGE_ENABLED: boolean = true;
