import { beforeEach, describe, expect, it } from 'vitest';
import { clearLocalUserData } from '../storage';

function makeMockStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

describe('storage clearLocalUserData sign-out hygiene', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: makeMockStorage(),
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: makeMockStorage(),
    });
  });

  it('wipes wearable statuses, entitlements, trial, pending deep-link tokens, and preview draft on sign-out', () => {
    localStorage.setItem('foundry_wearable_statuses_v1', '{"oura":{"connected":true}}');
    localStorage.setItem('foundry_entitlements_v1:user-a', '{"appUnlocked":true}');
    localStorage.setItem('foundry_entitlements_v1:user-b', '{"appUnlocked":false}');
    localStorage.setItem('foundry_trial_started_at_v1', '2026-12-20T00:00:00Z');
    localStorage.setItem('foundry_onboarded_v1', 'true');
    localStorage.setItem('foundry_notified_reminders_v1', '["rem-1"]');
    localStorage.setItem('foundry_pending_coach_invite_v1', 'COACH123');
    localStorage.setItem('foundry_pending_pt_plan_token_v1', 'pt_tok_123');
    localStorage.setItem('foundry_pending_gift_code_v1', 'GIFT-ABCD-1234');
    localStorage.setItem('foundry_pending_referral_code_v1', 'REF12345');
    localStorage.setItem('foundry_pending_tempohq_token_v1', 'tempo_123');
    localStorage.setItem('foundry_pending_onboarding_v1', '{"split":"ppl"}');
    sessionStorage.setItem('foundry_train_preview_draft_v1', '{"sig":"abc"}');

    // Non-account preference key should survive sign-out
    localStorage.setItem('foundry_last_seen_release_v1', '2.47.1');

    clearLocalUserData();

    expect(localStorage.getItem('foundry_wearable_statuses_v1')).toBeNull();
    expect(localStorage.getItem('foundry_entitlements_v1:user-a')).toBeNull();
    expect(localStorage.getItem('foundry_entitlements_v1:user-b')).toBeNull();
    expect(localStorage.getItem('foundry_trial_started_at_v1')).toBeNull();
    expect(localStorage.getItem('foundry_onboarded_v1')).toBeNull();
    expect(localStorage.getItem('foundry_notified_reminders_v1')).toBeNull();
    expect(localStorage.getItem('foundry_pending_coach_invite_v1')).toBeNull();
    expect(localStorage.getItem('foundry_pending_pt_plan_token_v1')).toBeNull();
    expect(localStorage.getItem('foundry_pending_gift_code_v1')).toBeNull();
    expect(localStorage.getItem('foundry_pending_referral_code_v1')).toBeNull();
    expect(localStorage.getItem('foundry_pending_tempohq_token_v1')).toBeNull();
    expect(localStorage.getItem('foundry_pending_onboarding_v1')).toBeNull();
    expect(sessionStorage.getItem('foundry_train_preview_draft_v1')).toBeNull();
    expect(localStorage.getItem('foundry_last_seen_release_v1')).toBe('2.47.1');
  });
});
