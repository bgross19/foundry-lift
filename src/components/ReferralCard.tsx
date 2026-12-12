import { useEffect, useState } from 'react';
import { Check, Copy, Gift, Share2, Sparkles } from 'lucide-react';
import { fetchReferralSummary, type ReferralSummary } from '../lib/billingClient';
import {
  formatReferralCreditSummary,
  REFERRAL_MAX_CREDIT_CENTS,
  REFERRAL_MAX_REWARDED,
  REFERRAL_REWARD_CENTS,
} from '../lib/referral';

interface Props {
  userEmail: string | null;
  compact?: boolean;
  onReferralLoaded?: (summary: ReferralSummary) => void;
}

export function ReferralCard({ userEmail, compact = false, onReferralLoaded }: Props) {
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!userEmail) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    void fetchReferralSummary()
      .then((res) => {
        if (!cancelled) {
          setSummary(res);
          onReferralLoaded?.(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to load referral link right now.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userEmail, onReferralLoaded]);

  if (!userEmail) return null;

  const rewardedCount = summary?.rewardedCount ?? 0;
  const maxRewarded = summary?.maxRewardedCount ?? REFERRAL_MAX_REWARDED;
  const earnedCents = summary?.creditEarnedCents ?? 0;
  const pendingCents = summary?.creditPendingCents ?? 0;
  const signedUpPending = summary?.signedUpPendingCount ?? 0;
  const pct = Math.min(100, Math.round((rewardedCount / maxRewarded) * 100));
  const rewardPerFriendDisplay = `$${(
    (summary?.rewardPerReferralCents ?? REFERRAL_REWARD_CENTS) / 100
  ).toFixed(2)}`;
  const maxCreditDisplay = `$${(
    (summary?.maxCreditCents ?? REFERRAL_MAX_CREDIT_CENTS) / 100
  ).toFixed(0)}`;
  const shareUrl = summary?.shareUrl ?? '';

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in some non-secure contexts
    }
  };

  const handleShare = async () => {
    if (!shareUrl || typeof navigator === 'undefined' || !navigator.share) {
      void handleCopy();
      return;
    }
    try {
      await navigator.share({
        title: 'Train with me on Foundry Lift',
        text: 'Try Foundry Lift free for 7 days — if you unlock the app, you get 3 months of Cloud & Watch Sync Pass FREE:',
        url: shareUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
      } text-xs`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-7 w-7 rounded-lg bg-[var(--emerald-soft)] text-[var(--emerald)] flex items-center justify-center shrink-0">
            <Gift className="h-4 w-4" />
          </span>
          <div>
            <div className="font-bold text-sm text-[var(--text-primary)] leading-tight">
              Refer a Friend · Stack up to 5 Years Free
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Friends get <strong>3 months Sync Pass FREE</strong> · You earn{' '}
              <strong>{rewardPerFriendDisplay}</strong> per paid unlock
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold">
          <Sparkles className="h-3 w-3" />
          Up to {maxCreditDisplay} Credit
        </span>
      </div>

      {loading && !summary ? (
        <div className="text-[11px] text-[var(--text-muted)] py-1">
          Loading your personal invite link...
        </div>
      ) : errorMsg ? (
        <div className="text-[11px] text-red-400">{errorMsg}</div>
      ) : summary ? (
        <>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex-1 min-w-0 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] px-3 py-2 font-mono text-[11px] text-[var(--text-primary)] truncate select-all">
              {shareUrl}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white font-bold flex items-center justify-center gap-1.5 text-[11px]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied!' : 'Copy Link'}
              </button>
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] font-bold flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-primary)]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5 pt-0.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[var(--text-primary)]">
                {rewardedCount} / {maxRewarded} friends unlocked &middot;{' '}
                <span className="text-[var(--emerald)] font-bold">
                  ${(earnedCents / 100).toFixed(2)} earned
                </span>
              </span>
              <span className="text-[var(--text-muted)]">
                {formatReferralCreditSummary(rewardedCount, earnedCents)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--bg-card)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--emerald)] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            {(signedUpPending > 0 || pendingCents > 0) && (
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-[var(--text-muted)]">
                {signedUpPending > 0 && (
                  <span>
                    {signedUpPending} invited friend{signedUpPending === 1 ? '' : 's'} currently
                    in 7-day trial (credits when they unlock Foundry).
                  </span>
                )}
                {pendingCents > 0 && (
                  <span>
                    ${(pendingCents / 100).toFixed(2)} banked — applies automatically on your
                    first Sync Pass charge.
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
