import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  CreditCard,
  Gift,
  HeartPulse,
  LockOpen,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { getActiveAppUnlockOffer, getSyncPassPricing } from '../data/pricing';
import {
  checkTempoHqAdjustment,
  claimTempoHqAdjustment,
  createGiftCheckoutUrl,
  createStripeCheckoutUrl,
  createStripePortalUrl,
  fetchPurchasedGifts,
  redeemGiftCode,
  type CheckoutProduct,
  type GiftPurchaseSummary,
  type StripeBillingConfig,
  type TempoHqAdjustmentEligibility,
} from '../lib/billingClient';
import type { EntitlementAccess, UserEntitlements } from '../lib/entitlements';
import { isExternalWebBillingAllowed } from '../lib/nativePlatform';
import { useBackHandler } from '../lib/useBackHandler';
import { ReferralCard } from './ReferralCard';

interface Props {
  userEmail: string | null;
  entitlements: UserEntitlements;
  access: EntitlementAccess;
  billingConfig: StripeBillingConfig;
  tempoHqConnected?: boolean;
  initialAction?: 'switch-annual' | 'gift' | 'pt-upgrade' | null;
  ptGateFeatureLabel?: string | null;
  onStartPtFullAppTrial?: () => void;
  onRefreshEntitlements?: () => Promise<void> | void;
  onOpenAccountSettings: () => void;
  onClose: () => void;
}

export function BillingModal({
  userEmail,
  entitlements,
  access,
  billingConfig,
  tempoHqConnected = false,
  initialAction = null,
  ptGateFeatureLabel = null,
  onStartPtFullAppTrial,
  onRefreshEntitlements,
  onOpenAccountSettings,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [syncCycle, setSyncCycle] = useState<'annual' | 'monthly'>('annual');
  const [includeFreeSyncMonth, setIncludeFreeSyncMonth] = useState(false);
  const [busyProduct, setBusyProduct] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [adjustmentInfo, setAdjustmentInfo] = useState<TempoHqAdjustmentEligibility | null>(
    null
  );
  const [adjustmentResultMsg, setAdjustmentResultMsg] = useState<string | null>(null);

  // Gift purchase & redemption state
  const [giftExpanded, setGiftExpanded] = useState(initialAction === 'gift');
  const [giftRecipientEmail, setGiftRecipientEmail] = useState('');
  const [giftRecipientName, setGiftRecipientName] = useState('');
  const [giftSenderName, setGiftSenderName] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [purchasedGifts, setPurchasedGifts] = useState<GiftPurchaseSummary[]>([]);
  const [copiedGiftId, setCopiedGiftId] = useState<string | null>(null);
  const [redeemInput, setRedeemInput] = useState('');
  const [redeemSuccessMsg, setRedeemSuccessMsg] = useState<string | null>(null);
  const allowWebBilling = isExternalWebBillingAllowed();

  useEffect(() => {
    if (
      !allowWebBilling ||
      !userEmail ||
      !billingConfig.configured ||
      entitlements.tempohqAdjustmentClaimedAt ||
      (!entitlements.tempohqDiscountEligible && !tempoHqConnected)
    ) {
      setAdjustmentInfo(null);
      return;
    }
    let cancelled = false;
    void checkTempoHqAdjustment()
      .then((res) => {
        if (!cancelled) setAdjustmentInfo(res);
      })
      .catch(() => {
        if (!cancelled) setAdjustmentInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    allowWebBilling,
    userEmail,
    billingConfig.configured,
    entitlements.tempohqDiscountEligible,
    entitlements.tempohqAdjustmentClaimedAt,
    tempoHqConnected,
  ]);

  useEffect(() => {
    if (!allowWebBilling || !userEmail) {
      setPurchasedGifts([]);
      return;
    }
    let cancelled = false;
    void fetchPurchasedGifts()
      .then((gifts) => {
        if (!cancelled) setPurchasedGifts(gifts);
      })
      .catch(() => {
        if (!cancelled) setPurchasedGifts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [userEmail]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isTempoHqRunner = Boolean(entitlements.tempohqDiscountEligible || tempoHqConnected);
  const isReferredFriend = Boolean(entitlements.referredByUserId);
  const unlockOffer = getActiveAppUnlockOffer({
    tempohqDiscountEligible: isTempoHqRunner,
  });
  const giftOffer = getActiveAppUnlockOffer({
    tempohqDiscountEligible: false,
  });
  const syncPricing = getSyncPassPricing(isTempoHqRunner);

  const handleClaimAdjustment = async () => {
    setErrorMsg(null);
    setBusyProduct('adjustment');
    try {
      const res = await claimTempoHqAdjustment();
      const parts: string[] = [];
      if (res.refundedCents > 0) {
        parts.push(`$${(res.refundedCents / 100).toFixed(2)} refund issued to your card`);
      }
      if (res.subscriptionDiscounted) {
        parts.push('50% TempoHQ discount attached to future Sync Pass renewals');
      }
      setAdjustmentResultMsg(
        parts.length > 0 ? parts.join(' & ') + '.' : 'TempoHQ 50% adjustment applied!'
      );
      setAdjustmentInfo(null);
      if (onRefreshEntitlements) {
        await onRefreshEntitlements();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to apply TempoHQ 50% adjustment'
      );
    } finally {
      setBusyProduct(null);
    }
  };

  const handleCheckout = async (product: CheckoutProduct) => {
    setErrorMsg(null);
    if (!userEmail) {
      onClose();
      onOpenAccountSettings();
      return;
    }
    setBusyProduct(product);
    try {
      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const checkoutUrl = await createStripeCheckoutUrl({
        product,
        applyFoundingPromo:
          (product === 'app_unlock' || product === 'app_unlock_with_sync_trial') &&
          unlockOffer.isFoundingMemberPromo,
        successUrl: `${baseUrl}?billing=success`,
        cancelUrl: `${baseUrl}?billing=cancel`,
      });
      window.location.assign(checkoutUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to launch Stripe Checkout'
      );
      setBusyProduct(null);
    }
  };

  const handleManagePortal = async (flow: 'default' | 'switch_annual' = 'default') => {
    setErrorMsg(null);
    setBusyProduct(flow === 'switch_annual' ? 'switch_annual' : 'portal');
    try {
      const returnUrl = `${window.location.origin}${window.location.pathname}`;
      const portalUrl = await createStripePortalUrl(returnUrl, flow);
      window.location.assign(portalUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to open Stripe billing portal'
      );
      setBusyProduct(null);
    }
  };

  const handleGiftCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!userEmail) {
      onClose();
      onOpenAccountSettings();
      return;
    }
    setBusyProduct('gift');
    try {
      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const res = await createGiftCheckoutUrl({
        recipientEmail: giftRecipientEmail.trim() || undefined,
        recipientName: giftRecipientName.trim() || undefined,
        senderName: giftSenderName.trim() || undefined,
        personalNote: giftNote.trim() || undefined,
        applyFoundingPromo: giftOffer.isFoundingMemberPromo,
        successUrl: `${baseUrl}?billing=gift_success`,
        cancelUrl: `${baseUrl}?billing=cancel`,
      });
      window.location.assign(res.url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start gift checkout'
      );
      setBusyProduct(null);
    }
  };

  const handleRedeemGift = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRedeemSuccessMsg(null);
    if (!userEmail) {
      onClose();
      onOpenAccountSettings();
      return;
    }
    const trimmed = redeemInput.trim();
    if (!trimmed) {
      setErrorMsg('Enter a gift code (e.g. GIFT-ABCD-1234).');
      return;
    }
    setBusyProduct('redeem');
    try {
      const res = await redeemGiftCode(trimmed);
      if (res.redeemed) {
        setRedeemInput('');
        setRedeemSuccessMsg(
          res.senderName
            ? `Gift from ${res.senderName} claimed! Lifetime App Unlock is now active.`
            : 'Gift claimed! Lifetime App Unlock is now active on your account.'
        );
        if (onRefreshEntitlements) await onRefreshEntitlements();
      } else if (res.reason === 'already_unlocked') {
        setErrorMsg(
          'Your account already has Lifetime App Unlock — share this gift link with someone else!'
        );
      } else if (res.reason === 'already_redeemed') {
        setErrorMsg('That gift code has already been redeemed.');
      } else if (res.reason === 'pending_payment') {
        setErrorMsg('That gift payment is still confirming — check back in a moment.');
      } else {
        setErrorMsg('That gift code could not be found. Double-check the characters and try again.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to redeem gift code.');
    } finally {
      setBusyProduct(null);
    }
  };

  const handleCopyGiftLink = async (gift: GiftPurchaseSummary) => {
    try {
      await navigator.clipboard.writeText(gift.redeemUrl);
      setCopiedGiftId(gift.id);
      setTimeout(() => setCopiedGiftId(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  if (!allowWebBilling) {
    return (
      <div
        data-no-ptr="true"
        role="dialog"
        aria-modal="true"
        aria-label="Foundry Account & Access"
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold uppercase">
                Full Offline &amp; Sync Access
              </span>
              <h2 className="text-lg font-extrabold leading-tight mt-1.5">
                Foundry Account &amp; Access
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                Strength, mobility, running, cycling, and physical therapy logs work 100% offline
                on this device.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-8 w-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[var(--emerald)] shrink-0" />
                  <span>Foundry Training Studio</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  All offline workout logging, timers, form guides, and analytics are active.
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold shrink-0">
                Active
              </span>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Cloud className="h-4 w-4 text-[var(--blue)] shrink-0" />
                  <span>Cloud &amp; Device Sync</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  {userEmail
                    ? `Signed in as ${userEmail}. Existing account access syncs automatically.`
                    : 'Sign in under Account Settings to back up workouts and sync existing account access across devices.'}
                </p>
              </div>
              {!userEmail && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccountSettings();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold shrink-0"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>

          {access.hasFreePtPatientAccess &&
            !entitlements.appUnlocked &&
            access.canStartPtFullAppTrial && (
              <div className="rounded-2xl border border-[var(--emerald)]/40 bg-[var(--emerald-soft)]/70 p-3.5 space-y-2 text-xs">
                <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <HeartPulse className="h-4 w-4 text-[var(--emerald)] shrink-0" />
                  <span>Physical Therapy Plan Active — 7-Day Full-App Trial Available</span>
                </div>
                <button
                  type="button"
                  onClick={() => onStartPtFullAppTrial?.()}
                  className="px-3.5 py-2 rounded-xl bg-[var(--emerald)] text-white text-xs font-bold shadow-xs hover:brightness-110 transition"
                >
                  Start 7-Day Full-App Trial
                </button>
              </div>
            )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label="Foundry Plans & Web Billing"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold uppercase">
                Model 2 · Buy Once, Optional Sync Pass
              </span>
              {access.hasFreePtPatientAccess && !entitlements.appUnlocked ? (
                <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold uppercase">
                  PT Plan Free
                </span>
              ) : (
                !access.billingEnforced && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold uppercase">
                    Early Access Free
                  </span>
                )
              )}
            </div>
            <h2 className="text-lg font-extrabold leading-tight mt-1.5">
              Foundry Plans &amp; Direct Web Checkout
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Purchase directly on the web with Apple Pay, Google Pay, or card — unlocks every
              device signed into your account with zero App Store markup.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {access.hasFreePtPatientAccess && !entitlements.appUnlocked && (
          <div className="rounded-2xl border border-[var(--emerald)]/40 bg-[var(--emerald-soft)]/70 px-4 py-3.5 space-y-2">
            {access.canStartPtFullAppTrial ? (
              <>
                <div className="flex items-start gap-2">
                  <HeartPulse className="h-4 w-4 text-[var(--emerald)] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-xs font-extrabold text-[var(--text-primary)]">
                      Your PT Plan Is Always Free — Try All of Foundry Free for 7 Days
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {ptGateFeatureLabel
                        ? `You clicked "${ptGateFeatureLabel}". Your assigned Physical Therapy workouts stay free while linked to your PT. Start your 7-day full-app trial anytime to unlock Strength, Mobility, and Running features.`
                        : 'Your assigned Physical Therapy workouts and therapist tracking stay 100% free. Ready to train Strength, Mobility, or Running? Start your 7-day full-app trial anytime.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onStartPtFullAppTrial?.()}
                    className="px-3.5 py-2 rounded-xl bg-[var(--emerald)] text-white text-xs font-bold shadow-xs hover:brightness-110 transition"
                  >
                    Start My 7-Day Free Trial (No Card Required)
                  </button>
                  <span className="text-[10px] text-[var(--text-secondary)]">
                    Or unlock Foundry permanently below.
                  </span>
                </div>
              </>
            ) : access.ptFullAppTrial.mode === 'active' ? (
              <div className="flex items-start gap-2">
                <Sparkles className="h-4 w-4 text-[var(--emerald)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-xs font-extrabold text-[var(--text-primary)]">
                    7-Day Full-App Trial Active · {access.ptFullAppTrial.remainingDaysCeil}{' '}
                    {access.ptFullAppTrial.remainingDaysCeil === 1 ? 'day' : 'days'} left
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Enjoy full Strength, Mobility, and Running training now. Your assigned Physical
                    Therapy workouts remain free forever even after the trial ends.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <HeartPulse className="h-4 w-4 text-[var(--emerald)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-xs font-extrabold text-[var(--text-primary)]">
                    Your 7-Day Full-App Trial Ended — PT Workouts Stay Free
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {ptGateFeatureLabel
                      ? `Unlock Foundry forever below to keep using "${ptGateFeatureLabel}", Strength, Mobility, and Running.`
                      : 'Your Physical Therapy workouts stay free while linked to your PT. Unlock Foundry forever below for Strength, Mobility, and Running.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {!userEmail && (
          <div className="rounded-xl bg-[var(--amber-soft)] border border-[var(--amber)]/35 px-3 py-2.5 text-xs flex items-center justify-between gap-2">
            <span>
              Sign in or create a free account first so your purchase attaches to your laptop &amp;
              phone.
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAccountSettings();
              }}
              className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold shrink-0"
            >
              Sign In
            </button>
          </div>
        )}

        {isReferredFriend && !entitlements.appUnlocked && (
          <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/35 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--emerald)] flex items-center gap-1.5">
              <Gift className="h-3.5 w-3.5 shrink-0" />
              Friend Invite Active — Unlock Foundry and get 3 Months of Sync Pass FREE!
            </span>
          </div>
        )}

        {isTempoHqRunner && (
          <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/35 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--emerald)] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              TempoHQ Runner Portal Verified — 50% Off App Unlock &amp; Sync Pass Forever
            </span>
          </div>
        )}

        {initialAction === 'switch-annual' &&
          access.hasActiveSyncPass &&
          billingConfig.configured && (
            <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-3.5 py-3 text-xs space-y-2">
              <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                Switch to Annual Sync Pass ({syncPricing.annualDisplay}) &amp; Save 37%
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Your remaining free trial days stay intact — switch now and pay{' '}
                {syncPricing.annualDisplay} instead of {syncPricing.monthlyDisplay} starting when
                your free month ends.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyProduct !== null}
                  onClick={() => void handleManagePortal('switch_annual')}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold disabled:opacity-50"
                >
                  {busyProduct === 'switch_annual'
                    ? 'Opening Upgrade Confirmation...'
                    : `Switch to Annual (${syncPricing.annualDisplay})`}
                </button>
                <button
                  type="button"
                  disabled={busyProduct !== null}
                  onClick={() => void handleManagePortal('default')}
                  className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[11px] font-semibold disabled:opacity-50"
                >
                  {busyProduct === 'portal'
                    ? 'Opening Portal...'
                    : 'Manage / Cancel in Billing Portal'}
                </button>
              </div>
            </div>
          )}

        {adjustmentInfo?.eligible && (
          <div className="rounded-xl bg-[var(--amber-soft)] border border-[var(--amber)]/40 px-3.5 py-3 text-xs space-y-2">
            <div className="font-bold text-[var(--text-primary)]">
              Paid full price before linking TempoHQ? Claim your 50% adjustment!
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {adjustmentInfo.estimatedRefundCents > 0
                ? `Eligible for a $${(adjustmentInfo.estimatedRefundCents / 100).toFixed(2)} automatic refund`
                : ''}
              {adjustmentInfo.estimatedRefundCents > 0 && adjustmentInfo.willDiscountActiveSubscription
                ? ' plus '
                : ''}
              {adjustmentInfo.willDiscountActiveSubscription
                ? '50% off all future Sync Pass renewals'
                : ''}
              .
            </p>
            <button
              type="button"
              disabled={busyProduct !== null}
              onClick={() => void handleClaimAdjustment()}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold disabled:opacity-50"
            >
              {busyProduct === 'adjustment'
                ? 'Applying 50% Adjustment...'
                : 'Claim 50% TempoHQ Adjustment'}
            </button>
          </div>
        )}

        {adjustmentResultMsg && (
          <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/35 px-3.5 py-2.5 text-xs font-semibold text-[var(--emerald)]">
            {adjustmentResultMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          {/* Card 1: Lifetime App Unlock */}
          <div className="rounded-2xl border-2 border-[var(--accent)] bg-[var(--bg-surface)]/55 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm flex items-center gap-1.5">
                  <LockOpen className="h-4 w-4 text-[var(--accent)]" />
                  Unlock Foundry Forever
                </span>
                {entitlements.appUnlocked && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold">
                    Unlocked ✓
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-extrabold">{unlockOffer.display}</span>
                {(unlockOffer.isFoundingMemberPromo || unlockOffer.isTempoHqDiscount) && (
                  <span className="text-xs text-[var(--text-muted)] line-through">
                    {unlockOffer.regularDisplay}
                  </span>
                )}
                <span className="text-[11px] text-[var(--text-muted)]">one-time · Foundry v2</span>
              </div>

              {(unlockOffer.isFoundingMemberPromo || unlockOffer.isTempoHqDiscount) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold">
                  <Sparkles className="h-3 w-3" />
                  {unlockOffer.isTempoHqDiscount
                    ? `TempoHQ Runner 50% Off — Save $${unlockOffer.savingsUsd.toFixed(2)}`
                    : `Founding Members Launch Rate — Save $${unlockOffer.savingsUsd}`}
                </span>
              )}

              <ul className="space-y-1.5 text-[11px] text-[var(--text-secondary)] pt-1">
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0 mt-0.5" />
                  Own every strength, mobility &amp; run feature offline forever
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0 mt-0.5" />
                  Desktop Training Studio + Phone PWA install included
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--emerald)] shrink-0 mt-0.5" />
                  5K–Marathon plans, 100+ form illustrations &amp; .FIT/JSON/CSV export
                </li>
              </ul>
            </div>

            {!entitlements.appUnlocked &&
              billingConfig.configured &&
              billingConfig.hasMonthlySyncPrice && (
                <label className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5 flex items-start gap-2.5 cursor-pointer select-none hover:border-[var(--blue)]/60 transition-colors">
                  <input
                    type="checkbox"
                    checked={includeFreeSyncMonth}
                    onChange={(e) => setIncludeFreeSyncMonth(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[var(--blue)] shrink-0"
                  />
                  <span className="space-y-0.5">
                    <span className="block text-[11px] font-bold text-[var(--text-primary)]">
                      {isReferredFriend
                        ? 'Add Cloud & Watch Sync Pass — 3 Months FREE (Friend Invite)'
                        : 'Add Cloud & Watch Sync Pass — 1st Month FREE'}
                    </span>
                    <span className="block text-[10px] leading-snug text-[var(--text-secondary)]">
                      $0.00 today, then {syncPricing.monthlyDisplay} after{' '}
                      {isReferredFriend ? '90' : '30'} days. We&apos;ll email you 3 days before your
                      first charge with an option to switch to {syncPricing.annualDisplay} (save
                      37%) or cancel in 1 click.
                    </span>
                  </span>
                </label>
              )}

            {entitlements.appUnlocked ? (
              <div className="h-10 rounded-xl bg-[var(--emerald-soft)] text-[var(--emerald)] font-bold flex items-center justify-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                Lifetime Unlock Active
              </div>
            ) : billingConfig.configured ? (
              <button
                type="button"
                disabled={busyProduct !== null}
                onClick={() =>
                  void handleCheckout(
                    includeFreeSyncMonth ? 'app_unlock_with_sync_trial' : 'app_unlock'
                  )
                }
                className="w-full min-h-10 px-3 py-2 rounded-xl bg-[var(--accent)] text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 text-center"
              >
                <CreditCard className="h-4 w-4 shrink-0" />
                <span>
                  {busyProduct === 'app_unlock' || busyProduct === 'app_unlock_with_sync_trial'
                    ? 'Opening Stripe Checkout...'
                    : includeFreeSyncMonth
                    ? isReferredFriend
                      ? `Unlock + 3 Months Sync Free (${unlockOffer.display} today)`
                      : `Unlock + 1st Month Sync Free (${unlockOffer.display} today)`
                    : `Unlock Forever (${unlockOffer.display})`}
                </span>
              </button>
            ) : (
              <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 text-[11px] text-[var(--text-secondary)] text-center">
                Early Access is 100% free right now — Stripe Checkout activates soon.
              </div>
            )}
          </div>

          {/* Card 2: Optional Cloud & Watch Sync Pass */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm flex items-center gap-1.5">
                  <Cloud className="h-4 w-4 text-[var(--blue)]" />
                  Cloud &amp; Watch Sync Pass
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[var(--blue-soft)] text-[var(--blue)] text-[10px] font-bold">
                  {access.hasActiveSyncPass ? 'Active ✓' : 'Optional'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-2xl font-extrabold">
                    {syncCycle === 'annual'
                      ? syncPricing.annualAmountDisplay
                      : syncPricing.monthlyAmountDisplay}
                  </span>
                  {syncPricing.isTempoHqDiscount && (
                    <span className="text-xs text-[var(--text-muted)] line-through">
                      {syncCycle === 'annual'
                        ? syncPricing.regularAnnualAmountDisplay
                        : syncPricing.regularMonthlyAmountDisplay}
                    </span>
                  )}
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {syncCycle === 'annual' ? '/ year' : '/ month'}
                  </span>
                </div>
                <div className="flex rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setSyncCycle('annual')}
                    className={`px-2 py-1 rounded-md ${
                      syncCycle === 'annual'
                        ? 'bg-[var(--blue)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Annual
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncCycle('monthly')}
                    className={`px-2 py-1 rounded-md ${
                      syncCycle === 'monthly'
                        ? 'bg-[var(--blue)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Monthly
                  </button>
                </div>
              </div>

              <ul className="space-y-1.5 text-[11px] text-[var(--text-secondary)] pt-1">
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--blue)] shrink-0 mt-0.5" />
                  Encrypted Supabase multi-device sync + rolling cloud backup snapshots
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--blue)] shrink-0 mt-0.5" />
                  Strava auto-sync (with rich summaries), TempoHQ, Intervals.icu &amp; Garmin Connect
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--blue)] shrink-0 mt-0.5" />
                  Weekly Progress Digest, Monthly/Annual Foundry Wrapped &amp; workout email reminders
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--blue)] shrink-0 mt-0.5" />
                  Live .ics calendar feed + Personal REST API &amp; MCP Server (bring your own AI)
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--blue)] shrink-0 mt-0.5" />
                  Cancel anytime &amp; keep your purchased offline app forever
                </li>
              </ul>
            </div>

            {access.hasActiveSyncPass && billingConfig.configured ? (
              <button
                type="button"
                disabled={busyProduct !== null}
                onClick={() => void handleManagePortal()}
                className="w-full h-10 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {busyProduct === 'portal'
                  ? 'Opening Billing Portal...'
                  : 'Manage Sync Pass / Billing'}
              </button>
            ) : billingConfig.configured ? (
              <button
                type="button"
                disabled={busyProduct !== null}
                onClick={() =>
                  void handleCheckout(
                    syncCycle === 'annual' ? 'sync_pass_annual' : 'sync_pass_monthly'
                  )
                }
                className="w-full h-10 rounded-xl bg-[var(--blue)] text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <CreditCard className="h-4 w-4" />
                {busyProduct?.startsWith('sync_pass')
                  ? 'Opening Stripe Checkout...'
                  : `Add Sync Pass (${
                      syncCycle === 'annual'
                        ? syncPricing.annualDisplay
                        : syncPricing.monthlyDisplay
                    })`}
              </button>
            ) : (
              <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 text-[11px] text-[var(--text-secondary)] text-center">
                Included free during Early Access — cancel anytime once billing turns on.
              </div>
            )}
          </div>
        </div>

        {userEmail && <ReferralCard userEmail={userEmail} compact />}

        {/* Gift Foundry to a Friend */}
        {billingConfig.configured && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3.5 space-y-3 text-xs">
            <button
              type="button"
              onClick={() => setGiftExpanded((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-2">
                <span className="h-7 w-7 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <Gift className="h-4 w-4" />
                </span>
                <div>
                  <div className="font-bold text-sm text-[var(--text-primary)] leading-tight">
                    Gift Foundry to a Friend ({giftOffer.display} one-time)
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Give Lifetime Foundry App Unlock — no subscription or renewal charges
                  </div>
                </div>
              </div>
              {giftExpanded ? (
                <ChevronUp className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
              )}
            </button>

            {giftExpanded && (
              <form onSubmit={handleGiftCheckout} className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="email"
                    value={giftRecipientEmail}
                    onChange={(e) => setGiftRecipientEmail(e.target.value)}
                    placeholder="Recipient email (optional)"
                    aria-label="Gift recipient email"
                    className="h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <input
                    type="text"
                    value={giftRecipientName}
                    onChange={(e) => setGiftRecipientName(e.target.value)}
                    placeholder="Recipient name (optional)"
                    aria-label="Gift recipient name"
                    className="h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <input
                  type="text"
                  value={giftSenderName}
                  onChange={(e) => setGiftSenderName(e.target.value)}
                  placeholder="Your name on gift card (optional)"
                  aria-label="Sender name"
                  className="w-full h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <textarea
                  rows={2}
                  value={giftNote}
                  onChange={(e) => setGiftNote(e.target.value)}
                  maxLength={280}
                  placeholder="Personal note (optional — e.g. Happy Birthday! Let's hit this spring half marathon together.)"
                  aria-label="Gift personal note"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] resize-none focus:outline-none focus:border-[var(--accent)]"
                />
                <div className="text-[10px] text-[var(--text-muted)]">
                  Leave recipient email blank to receive a shareable claim link you can text or print.
                </div>
                <button
                  type="submit"
                  disabled={busyProduct !== null}
                  className="w-full h-10 rounded-xl bg-[var(--accent)] text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Gift className="h-4 w-4" />
                  {busyProduct === 'gift'
                    ? 'Opening Stripe Gift Checkout...'
                    : `Buy Gift Unlock (${giftOffer.display} one-time)`}
                </button>
              </form>
            )}

            {purchasedGifts.length > 0 && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                  Gifts You&apos;ve Purchased
                </div>
                {purchasedGifts.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-[11px] text-[var(--text-primary)]">
                        {g.giftCode}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        For {g.recipientName || g.recipientEmail || 'Friend'} &middot;{' '}
                        <span
                          className={
                            g.status === 'redeemed'
                              ? 'text-[var(--emerald)] font-semibold'
                              : 'text-[var(--amber)] font-semibold'
                          }
                        >
                          {g.status === 'redeemed' ? 'Claimed ✓' : 'Ready to Claim'}
                        </span>
                      </div>
                    </div>
                    {g.status === 'paid' && (
                      <button
                        type="button"
                        onClick={() => void handleCopyGiftLink(g)}
                        className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px] font-bold flex items-center gap-1 text-[var(--text-primary)]"
                      >
                        {copiedGiftId === g.id ? (
                          <Check className="h-3 w-3 text-[var(--emerald)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedGiftId === g.id ? 'Copied!' : 'Copy Link'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Redeem a Gift Code */}
        {!entitlements.appUnlocked && (
          <form
            onSubmit={handleRedeemGift}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 px-3.5 py-3 text-xs space-y-2"
          >
            <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Gift className="h-3.5 w-3.5 text-[var(--accent)]" />
              Have a Gift Code?
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={redeemInput}
                onChange={(e) => setRedeemInput(e.target.value)}
                placeholder="GIFT-XXXX-XXXX"
                aria-label="Enter gift code"
                className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] font-mono text-xs uppercase text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={busyProduct !== null || !redeemInput.trim()}
                className="h-9 px-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--accent)] font-bold text-[11px] disabled:opacity-50"
              >
                {busyProduct === 'redeem' ? 'Claiming...' : 'Claim Gift'}
              </button>
            </div>
            {redeemSuccessMsg && (
              <div className="text-[11px] font-semibold text-[var(--emerald)]">
                {redeemSuccessMsg}
              </div>
            )}
          </form>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-3 py-2 text-xs text-red-400">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
