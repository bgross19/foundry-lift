import { beforeEach, describe, expect, it } from 'vitest';
import {
  capturePractitionerPreviewFromUrl,
  COACHING_FEATURES_ENABLED,
  isCoachingFeaturesAvailable,
  isPtWorkspaceAvailable,
  PT_WORKSPACE_ENABLED,
} from '../featureFlags';
import {
  captureCoachInviteFromUrl,
  capturePtPlanTokenFromUrl,
  clearPendingCoachInviteCode,
  clearPendingPtPlanToken,
  getPendingCoachInviteCode,
  getPendingPtPlanToken,
  sanitizeCoachInviteCode,
  sanitizePtPlanToken,
} from '../ptPlanLink';

describe('ptPlanLink & practitioner preview flags', () => {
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

  it('validates PT share tokens and Coach invite codes strictly', () => {
    expect(sanitizePtPlanToken('short')).toBeNull();
    expect(sanitizePtPlanToken('bad token!')).toBeNull();
    expect(sanitizePtPlanToken('a1b2c3d4e5f6g7h8')).toBe('a1b2c3d4e5f6g7h8');

    expect(sanitizeCoachInviteCode(' fnd-ab12 ')).toBe('FND-AB12');
    expect(sanitizeCoachInviteCode('invalid code!')).toBeNull();
  });

  it('captures ?pt_plan= and ?coach_invite= from URL into storage and strips query params', () => {
    let replacedUrl = '';
    const token = '0123456789abcdef0123456789abcdef';
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: {
          pathname: '/',
          search: `?pt_plan=${token}&coach_invite=fnd-9x4k&tab=train`,
          hash: '',
        },
        history: {
          replaceState: (_s: unknown, _t: string, url: string) => {
            replacedUrl = url;
          },
        },
      },
    });

    expect(capturePtPlanTokenFromUrl()).toBe(token);
    expect(getPendingPtPlanToken()).toBe(token);
    expect(replacedUrl).toBe('/?coach_invite=fnd-9x4k&tab=train');

    // Update mock search after first strip
    (globalThis.window as { location: { search: string } }).location.search =
      '?coach_invite=fnd-9x4k&tab=train';
    expect(captureCoachInviteFromUrl()).toBe('FND-9X4K');
    expect(getPendingCoachInviteCode()).toBe('FND-9X4K');
    expect(replacedUrl).toBe('/?tab=train');

    clearPendingPtPlanToken();
    clearPendingCoachInviteCode();
    expect(getPendingPtPlanToken()).toBeNull();
    expect(getPendingCoachInviteCode()).toBeNull();
  });

  it('keeps public production Coach & PT flags false while supporting private ?preview_workspaces=1 toggle', () => {
    expect(COACHING_FEATURES_ENABLED).toBe(false);
    expect(PT_WORKSPACE_ENABLED).toBe(false);
    expect(isCoachingFeaturesAvailable()).toBe(false);
    expect(isPtWorkspaceAvailable()).toBe(false);

    let replacedUrl = '';
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: {
          pathname: '/',
          search: '?preview_workspaces=1',
          hash: '',
        },
        history: {
          replaceState: (_s: unknown, _t: string, url: string) => {
            replacedUrl = url;
          },
        },
      },
    });

    expect(capturePractitionerPreviewFromUrl()).toBe(true);
    expect(replacedUrl).toBe('/');
    expect(isCoachingFeaturesAvailable()).toBe(true);
    expect(isPtWorkspaceAvailable()).toBe(true);

    (globalThis.window as { location: { search: string } }).location.search =
      '?preview_workspaces=0';
    expect(capturePractitionerPreviewFromUrl()).toBe(false);
    expect(isCoachingFeaturesAvailable()).toBe(false);
    expect(isPtWorkspaceAvailable()).toBe(false);
  });
});
