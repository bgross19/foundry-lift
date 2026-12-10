import { describe, expect, it, vi } from 'vitest';
import {
  computeSwipeOffset,
  DESKTOP_LINEUP_MEDIA_QUERY,
  formatLineupSwipeHint,
  resolveLineupSwipeConfig,
  shouldUseDesktopLineupButtons,
  SWIPE_MAX_PX,
} from '../lineupSwipe';

describe('lineupSwipe helpers', () => {
  it('defaults to swap on left swipe and remove on right swipe while respecting overrides', () => {
    expect(resolveLineupSwipeConfig(null)).toEqual({
      left: 'swap',
      right: 'remove',
    });

    expect(
      resolveLineupSwipeConfig({
        lineupSwipeLeftAction: 'pin',
        lineupSwipeRightAction: 'none',
      })
    ).toEqual({
      left: 'pin',
      right: 'none',
    });

    expect(
      resolveLineupSwipeConfig({
        lineupSwipeLeftAction: 'invalid' as unknown as 'swap',
        lineupSwipeRightAction: 'swap',
      })
    ).toEqual({
      left: 'swap',
      right: 'swap',
    });
  });

  it('computes armed state, damping, and safety blocks across swipe directions', () => {
    const defaultCfg = { left: 'swap' as const, right: 'remove' as const };

    const leftShort = computeSwipeOffset(-50, defaultCfg, true);
    expect(leftShort.direction).toBe('left');
    expect(leftShort.action).toBe('swap');
    expect(leftShort.isArmed).toBe(false);
    expect(leftShort.isBlocked).toBe(false);

    const leftArmed = computeSwipeOffset(-95, defaultCfg, true);
    expect(leftArmed.direction).toBe('left');
    expect(leftArmed.action).toBe('swap');
    expect(leftArmed.isArmed).toBe(true);
    expect(Math.abs(leftArmed.offsetX)).toBeLessThanOrEqual(SWIPE_MAX_PX);

    const rightArmed = computeSwipeOffset(110, defaultCfg, true);
    expect(rightArmed.direction).toBe('right');
    expect(rightArmed.action).toBe('remove');
    expect(rightArmed.isArmed).toBe(true);
    expect(rightArmed.isBlocked).toBe(false);

    const rightBlocked = computeSwipeOffset(120, defaultCfg, false);
    expect(rightBlocked.direction).toBe('right');
    expect(rightBlocked.action).toBe('remove');
    expect(rightBlocked.isBlocked).toBe(true);
    expect(rightBlocked.isArmed).toBe(false);
    expect(Math.abs(rightBlocked.offsetX)).toBeLessThanOrEqual(28);

    const disabledCfg = { left: 'none' as const, right: 'pin' as const };
    const leftDisabled = computeSwipeOffset(-100, disabledCfg, true);
    expect(leftDisabled.action).toBe('none');
    expect(leftDisabled.isBlocked).toBe(true);
    expect(leftDisabled.isArmed).toBe(false);
  });

  it('formats intuitive helper hints for customized swipe configurations', () => {
    expect(formatLineupSwipeHint({ left: 'swap', right: 'remove' }, true)).toBe(
      'Swipe ← Exchange · → Remove · Hold to reorder'
    );
    expect(formatLineupSwipeHint({ left: 'pin', right: 'none' }, true)).toBe(
      'Swipe ← Pin · Hold to reorder'
    );
    expect(formatLineupSwipeHint({ left: 'none', right: 'none' }, true)).toBe(
      'Hold & drag any lift (or grip handle) to reorder'
    );
    expect(formatLineupSwipeHint({ left: 'none', right: 'none' }, false)).toBe(
      'Enable swipe actions in Swipes to edit lifts'
    );
  });

  it('uses explicit Exchange and Delete buttons on desktop/fine-pointer web and touch swipes on mobile', () => {
    const originalWindow = globalThis.window;
    try {
      const matchDesktop = vi.fn((q: string) => ({
        matches: q === DESKTOP_LINEUP_MEDIA_QUERY,
      }));
      vi.stubGlobal('window', { matchMedia: matchDesktop });
      expect(shouldUseDesktopLineupButtons()).toBe(true);

      const matchMobile = vi.fn(() => ({ matches: false }));
      vi.stubGlobal('window', { matchMedia: matchMobile });
      expect(shouldUseDesktopLineupButtons()).toBe(false);
    } finally {
      if (originalWindow === undefined) {
        vi.unstubAllGlobals();
      } else {
        vi.stubGlobal('window', originalWindow);
      }
    }
  });
});
