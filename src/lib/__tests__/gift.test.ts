import { beforeEach, describe, expect, it } from 'vitest';
import {
  captureGiftCodeFromUrl,
  clearPendingGiftCode,
  getPendingGiftCode,
  sanitizeGiftCode,
  setPendingGiftCode,
} from '../gift';

describe('Gift Account code sanitization & URL capture', () => {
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

  it('normalizes and validates GIFT-XXXX-XXXX and compact 8-character codes', () => {
    expect(sanitizeGiftCode('gift-ab12-cd34')).toBe('GIFT-AB12-CD34');
    expect(sanitizeGiftCode('  xy98zw76  ')).toBe('GIFT-XY98-ZW76');
    expect(sanitizeGiftCode('short')).toBeNull();
    expect(sanitizeGiftCode(null)).toBeNull();
  });

  it('captures ?gift= from URL into localStorage and cleans URL cleanly', () => {
    expect(getPendingGiftCode()).toBeNull();
    setPendingGiftCode('abcd1234');
    expect(getPendingGiftCode()).toBe('GIFT-ABCD-1234');
    clearPendingGiftCode();
    expect(getPendingGiftCode()).toBeNull();

    let replacedUrl: string | null = null;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: {
          search: '?gift=gift-qwer-ty23&tab=train',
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

    expect(captureGiftCodeFromUrl()).toBe('GIFT-QWER-TY23');
    expect(getPendingGiftCode()).toBe('GIFT-QWER-TY23');
    expect(replacedUrl).toBe('/?tab=train');
  });
});
