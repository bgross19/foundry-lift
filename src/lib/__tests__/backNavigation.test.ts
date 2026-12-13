import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  handleBackAction,
  hasPendingBackTarget,
  installBrowserBackListener,
  notifyBackStateChanged,
  registerBackHandler,
  resetBackNavigationForTests,
  setRootBackFallback,
  syncBackSentinel,
} from '../backNavigation';

interface MockWindow {
  history: {
    state: unknown;
    pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
  };
  location: { href: string };
  addEventListener: (event: string, cb: () => void) => void;
  removeEventListener: (event: string, cb: () => void) => void;
  dispatchPopState: () => void;
}

function createMockWindow(initialState: unknown = null): MockWindow {
  const listeners = new Set<() => void>();
  const mockWin: MockWindow = {
    history: {
      state: initialState,
      pushState: vi.fn((state: unknown) => {
        mockWin.history.state = state;
      }),
    },
    location: { href: 'https://app.foundrylift.com/' },
    addEventListener: vi.fn((event: string, cb: () => void) => {
      if (event === 'popstate') listeners.add(cb);
    }),
    removeEventListener: vi.fn((event: string, cb: () => void) => {
      if (event === 'popstate') listeners.delete(cb);
    }),
    dispatchPopState: () => {
      // Simulate the browser popping the guard entry before firing popstate
      mockWin.history.state = null;
      for (const cb of listeners) cb();
    },
  };
  return mockWin;
}

describe('backNavigation', () => {
  beforeEach(() => {
    resetBackNavigationForTests();
  });

  it('closes nested overlays in LIFO order before hitting root fallback', () => {
    const events: string[] = [];
    let tab: 'train' | 'history' = 'history';
    let fullscreen = true;

    setRootBackFallback({
      canGoBack: () => fullscreen || tab !== 'train',
      onBack: () => {
        if (fullscreen) {
          fullscreen = false;
          events.push('minimize_workout');
          return true;
        }
        if (tab !== 'train') {
          tab = 'train';
          events.push('return_to_train');
          return true;
        }
        return false;
      },
    });

    const unregisterOuter = registerBackHandler(() => events.push('close_outer'));
    const unregisterInner = registerBackHandler(() => events.push('close_inner'));

    expect(hasPendingBackTarget()).toBe(true);
    expect(handleBackAction()).toBe(true);
    expect(handleBackAction()).toBe(true);
    expect(handleBackAction()).toBe(true);
    expect(handleBackAction()).toBe(true);
    expect(hasPendingBackTarget()).toBe(false);
    expect(handleBackAction()).toBe(false);

    expect(events).toEqual([
      'close_inner',
      'close_outer',
      'minimize_workout',
      'return_to_train',
    ]);

    // Unregistering after pop should be idempotent and safe
    expect(() => {
      unregisterInner();
      unregisterOuter();
    }).not.toThrow();
  });

  it('arms sentinel without duplicates and re-arms on popstate only when more back layers remain', () => {
    const mockWin = createMockWindow();
    let tab: 'train' | 'settings' = 'train';
    let modalOpen = false;

    setRootBackFallback({
      canGoBack: () => tab !== 'train',
      onBack: () => {
        if (tab !== 'train') {
          tab = 'train';
          return true;
        }
        return false;
      },
    });

    const cleanup = installBrowserBackListener(mockWin as unknown as Window);

    // At home tab with no modals: no sentinel pushed
    expect(mockWin.history.pushState).not.toHaveBeenCalled();

    // Navigate to Settings tab -> arms one sentinel
    tab = 'settings';
    notifyBackStateChanged(mockWin);
    expect(mockWin.history.pushState).toHaveBeenCalledTimes(1);
    expect(mockWin.history.state).toEqual({ foundryBackGuard: true });

    // Open a modal while sentinel is already armed -> must not duplicate history entries
    modalOpen = true;
    registerBackHandler(() => {
      modalOpen = false;
    });
    syncBackSentinel(mockWin);
    expect(mockWin.history.pushState).toHaveBeenCalledTimes(1);

    // First swipe-back: closes modal, still on Settings tab -> re-arms sentinel
    mockWin.dispatchPopState();
    expect(modalOpen).toBe(false);
    expect(tab).toBe('settings');
    expect(mockWin.history.pushState).toHaveBeenCalledTimes(2);
    expect(mockWin.history.state).toEqual({ foundryBackGuard: true });

    // Second swipe-back: returns from Settings to Train -> no pending back targets -> no re-arm
    mockWin.dispatchPopState();
    expect(tab).toBe('train');
    expect(hasPendingBackTarget()).toBe(false);
    expect(mockWin.history.pushState).toHaveBeenCalledTimes(2);

    cleanup();
    expect(mockWin.removeEventListener).toHaveBeenCalledWith('popstate', expect.any(Function));
  });
});
