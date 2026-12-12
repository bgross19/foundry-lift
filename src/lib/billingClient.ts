import { getSupabaseClient } from './supabase';

export interface StripeBillingConfig {
  configured: boolean;
  foundingCouponConfigured: boolean;
  tempohqCouponConfigured: boolean;
  hasAnnualSyncPrice: boolean;
  hasMonthlySyncPrice: boolean;
}

export interface TempoHqAdjustmentEligibility {
  eligible: boolean;
  estimatedRefundCents: number;
  eligibleChargesCount: number;
  willDiscountActiveSubscription: boolean;
  alreadyClaimed: boolean;
}

export interface TempoHqAdjustmentClaimResult {
  claimed: boolean;
  refundedCents: number;
  refundIds: string[];
  subscriptionDiscounted: boolean;
}

export interface ReferralSummary {
  referralCode: string;
  shareUrl: string;
  rewardedCount: number;
  signedUpPendingCount: number;
  maxRewardedCount: number;
  creditEarnedCents: number;
  creditPendingCents: number;
  rewardPerReferralCents: number;
  maxCreditCents: number;
  isReferredFriend: boolean;
}

export interface ClaimReferralResult {
  claimed: boolean;
  alreadyReferred?: boolean;
  reason?: string;
  friendFreeSyncMonths?: number;
}

export interface GiftPurchaseSummary {
  id: string;
  giftCode: string;
  recipientName: string;
  recipientEmail: string;
  personalNote: string;
  status: 'paid' | 'redeemed' | string;
  amountCents: number;
  createdAt: string;
  redeemedAt: string | null;
  redeemUrl: string;
}

export interface RedeemGiftResult {
  redeemed: boolean;
  reason?: string;
  giftCode?: string;
  senderName?: string;
  recipientName?: string;
  personalNote?: string;
}

export const DEFAULT_STRIPE_BILLING_CONFIG: StripeBillingConfig = {
  configured: false,
  foundingCouponConfigured: false,
  tempohqCouponConfigured: false,
  hasAnnualSyncPrice: false,
  hasMonthlySyncPrice: false,
};

async function invokeStripeCheckout<T>(body: Record<string, unknown>): Promise<T> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');

  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Sign in under Settings -> Cloud Sync first so your purchase links to your account.');
  }

  const { data, error } = await sb.functions.invoke('stripe-checkout', {
    body,
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (error) {
    throw new Error(error.message || 'Stripe checkout request failed');
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String((data as { error: unknown }).error));
  }
  return data as T;
}

export async function fetchStripeBillingConfig(): Promise<StripeBillingConfig> {
  try {
    const res = await invokeStripeCheckout<Partial<StripeBillingConfig>>({
      action: 'get_config',
    });
    return {
      configured: Boolean(res.configured),
      foundingCouponConfigured: Boolean(res.foundingCouponConfigured),
      tempohqCouponConfigured: Boolean(res.tempohqCouponConfigured),
      hasAnnualSyncPrice: Boolean(res.hasAnnualSyncPrice),
      hasMonthlySyncPrice: Boolean(res.hasMonthlySyncPrice),
    };
  } catch {
    return { ...DEFAULT_STRIPE_BILLING_CONFIG };
  }
}

export type CheckoutProduct =
  | 'app_unlock'
  | 'app_unlock_with_sync_trial'
  | 'sync_pass_annual'
  | 'sync_pass_monthly';

export async function createStripeCheckoutUrl(params: {
  product: CheckoutProduct;
  applyFoundingPromo?: boolean;
  successUrl: string;
  cancelUrl: string;
}): Promise<string> {
  const res = await invokeStripeCheckout<{ url: string }>({
    action: 'create_checkout',
    ...params,
  });
  return res.url;
}

export async function createStripePortalUrl(
  returnUrl: string,
  flow?: 'default' | 'switch_annual'
): Promise<string> {
  const res = await invokeStripeCheckout<{ url: string }>({
    action: 'create_portal',
    returnUrl,
    ...(flow && flow !== 'default' ? { flow } : {}),
  });
  return res.url;
}

export async function checkTempoHqAdjustment(): Promise<TempoHqAdjustmentEligibility> {
  return invokeStripeCheckout<TempoHqAdjustmentEligibility>({
    action: 'check_tempohq_adjustment',
  });
}

export async function claimTempoHqAdjustment(): Promise<TempoHqAdjustmentClaimResult> {
  return invokeStripeCheckout<TempoHqAdjustmentClaimResult>({
    action: 'claim_tempohq_adjustment',
  });
}

export async function fetchReferralSummary(): Promise<ReferralSummary> {
  return invokeStripeCheckout<ReferralSummary>({
    action: 'get_referral_summary',
  });
}

export async function claimReferralCode(code: string): Promise<ClaimReferralResult> {
  return invokeStripeCheckout<ClaimReferralResult>({
    action: 'claim_referral',
    code,
  });
}

export async function createGiftCheckoutUrl(params: {
  recipientEmail?: string;
  recipientName?: string;
  senderName?: string;
  personalNote?: string;
  applyFoundingPromo?: boolean;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; giftCode: string }> {
  return invokeStripeCheckout<{ url: string; giftCode: string }>({
    action: 'create_gift_checkout',
    ...params,
  });
}

export async function fetchPurchasedGifts(): Promise<GiftPurchaseSummary[]> {
  const res = await invokeStripeCheckout<{ gifts?: GiftPurchaseSummary[] }>({
    action: 'list_gifts',
  });
  return Array.isArray(res?.gifts) ? res.gifts : [];
}

export async function redeemGiftCode(code: string): Promise<RedeemGiftResult> {
  return invokeStripeCheckout<RedeemGiftResult>({
    action: 'redeem_gift',
    code,
  });
}
