import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CreditCard,
  LockOpen,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { getActiveAppUnlockOffer, MODEL_2_PRICING } from '../data/pricing';
import {
  createStripeCheckoutUrl,
  createStripePortalUrl,
  type StripeBillingConfig,
} from '../lib/billingClient';
import type { EntitlementAccess, UserEntitlements } from '../lib/entitlements';

interface Props {
  userEmail: string | null;
  entitlements: UserEntitlements;
  access: EntitlementAccess;
  billingConfig: StripeBillingConfig;
  onOpenAccountSettings: () => void;
  onClose: () => void;
}

export function BillingModal({
  userEmail,
  entitlements,
  access,
  billingConfig,
  onOpenAccountSettings,
  onClose,
}: Props) {
  const [syncCycle, setSyncCycle] = useState<'annual' | 'monthly'>('annual');
  const [busyProduct, setBusyProduct] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const unlockOffer = getActiveAppUnlockOffer();

  const handleCheckout = async (
    product: 'app_unlock' | 'sync_pass_annual' | 'sync_pass_monthly'
  ) => {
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
          product === 'app_unlock' && unlockOffer.isFoundingMemberPromo,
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

  const handleManagePortal = async () => {
    setErrorMsg(null);
    setBusyProduct('portal');
    try {
      const returnUrl = `${window.location.origin}${window.location.pathname}`;
      const portalUrl = await createStripePortalUrl(returnUrl);
      window.location.assign(portalUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to open Stripe billing portal'
      );
      setBusyProduct(null);
    }
  };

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
              {!access.billingEnforced && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold uppercase">
                  Early Access Free
                </span>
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
                {unlockOffer.isFoundingMemberPromo && (
                  <span className="text-xs text-[var(--text-muted)] line-through">
                    {unlockOffer.regularDisplay}
                  </span>
                )}
                <span className="text-[11px] text-[var(--text-muted)]">one-time · Foundry v2</span>
              </div>

              {unlockOffer.isFoundingMemberPromo && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-[10px] font-bold">
                  <Sparkles className="h-3 w-3" />
                  Founding Members Launch Rate — Save ${unlockOffer.savingsUsd}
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

            {entitlements.appUnlocked ? (
              <div className="h-10 rounded-xl bg-[var(--emerald-soft)] text-[var(--emerald)] font-bold flex items-center justify-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                Lifetime Unlock Active
              </div>
            ) : billingConfig.configured ? (
              <button
                type="button"
                disabled={busyProduct !== null}
                onClick={() => void handleCheckout('app_unlock')}
                className="w-full h-10 rounded-xl bg-[var(--accent)] text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <CreditCard className="h-4 w-4" />
                {busyProduct === 'app_unlock'
                  ? 'Opening Stripe Checkout...'
                  : `Unlock Forever (${unlockOffer.display})`}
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
                    {syncCycle === 'annual' ? '$14.99' : '$1.99'}
                  </span>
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
                  Encrypted Supabase multi-device sync (Desktop &harr; Phone PWA)
                </li>
                <li className="flex items-start gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--blue)] shrink-0 mt-0.5" />
                  Live Strava auto-sync + Intervals.icu &amp; Garmin Connect watch sync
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
                        ? MODEL_2_PRICING.syncPassAnnualDisplay
                        : MODEL_2_PRICING.syncPassMonthlyDisplay
                    })`}
              </button>
            ) : (
              <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 text-[11px] text-[var(--text-secondary)] text-center">
                Included free during Early Access — cancel anytime once billing turns on.
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-3 py-2 text-xs text-red-400">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
