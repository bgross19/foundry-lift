import { beforeEach, describe, expect, it } from 'vitest';
import {
  captureReferralCodeFromUrl,
  clearPendingReferralCode,
  formatReferralCreditSummary,
  getPendingReferralCode,
  REFERRAL_FRIEND_FREE_DAYS,
  REFERRAL_FRIEND_FREE_MONTHS,
  REFERRAL_MAX_CREDIT_CENTS,
  REFERRAL_MAX_REWARDED,
  REFERRAL_REWARD_CENTS,
  sanitizeReferralCode,
  setPendingReferralCode,
} from '../referral';

describe('Refer a Friend helpers & reward math', () => {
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

  it('enforces canonical referral reward constants (3 months friend perk, $7.50 credit, 5yr / 10 cap)', () => {
    expect(REFERRAL_REWARD_CENTS).toBe(750);
    expect(REFERRAL_MAX_REWARDED).toBe(10);
    expect(REFERRAL_MAX_CREDIT_CENTS).toBe(7500);
    expect(REFERRAL_FRIEND_FREE_MONTHS).toBe(3);
    expect(REFERRAL_FRIEND_FREE_DAYS).toBe(90);
  });

  it('sanitizes and validates referral codes cleanly', () => {
    expect(sanitizeReferralCode('  ab12cd34  ')).toBe('AB12CD34');
    expect(sanitizeReferralCode('friend_99-A')).toBe('FRIEND_99-A');
    expect(sanitizeReferralCode('ab')).toBeNull();
    expect(sanitizeReferralCode('bad!code@')).toBeNull();
    expect(sanitizeReferralCode(null)).toBeNull();
  });

  it('persists and clears pending referral codes in localStorage and captures ?ref= URLs', () => {
    expect(getPendingReferralCode()).toBeNull();
    expect(setPendingReferralCode('xy98zw76')).toBe('XY98ZW76');
    expect(getPendingReferralCode()).toBe('XY98ZW76');
    clearPendingReferralCode();
    expect(getPendingReferralCode()).toBeNull();

    let replacedUrl: string | null = null;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: {
          search: '?ref=runclub77&tab=train',
          pathname: '/',
          hash: '',
        },
        history: {
          replaceState: (_state: unknown, _title: string, url: string) => {
            replacedUrl = url;
          },
        },
      },
    });

    expect(captureReferralCodeFromUrl()).toBe('RUNCLUB77');
    expect(getPendingReferralCode()).toBe('RUNCLUB77');
    expect(replacedUrl).toBe('/?tab=train');
  });

  it('formats stacked annual credit progress cleanly up to the 5-year / 10-referral cap', () => {
    expect(formatReferralCreditSummary(0, 0)).toContain('up to 5 years free');
    expect(formatReferralCreditSummary(1, 750)).toBe('50% off 1 year of Annual Sync Pass earned');
    expect(formatReferralCreditSummary(2, 1500)).toBe('1 full year of Annual Sync Pass free');
    expect(formatReferralCreditSummary(3, 2250)).toBe('1.5 years of Annual Sync Pass free');
    expect(formatReferralCreditSummary(10, 7500)).toBe(
      '5 full years free earned (10/10 max cap reached)'
    );
    expect(formatReferralCreditSummary(12, 9999)).toBe(
      '5 full years free earned (10/10 max cap reached)'
    );
  });
});
