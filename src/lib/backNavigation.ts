export interface RootBackFallback {
  canGoBack: () => boolean;
  onBack: () => boolean;
}

export interface HistoryWin {
  history?: {
    state: unknown;
    pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
  };
  location?: { href: string };
}

interface BackEntry {
  id: number;
  onClose: () => void;
}

let nextHandlerId = 1;
const overlayStack: BackEntry[] = [];
let rootFallback: RootBackFallback | null = null;

function resolveWindow(win?: HistoryWin): HistoryWin | null {
  if (win) return win;
  if (typeof window === 'undefined') return null;
  return window;
}

function isBackGuardState(state: unknown): boolean {
  return Boolean(
    state &&
      typeof state === 'object' &&
      (state as Record<string, unknown>).foundryBackGuard === true
  );
}

/**
 * Returns true if any overlay/popover is open or the root fallback has a back
 * destination (e.g., fullscreen workout to minimize or non-home tab).
 */
export function hasPendingBackTarget(): boolean {
  return overlayStack.length > 0 || Boolean(rootFallback?.canGoBack());
}

/**
 * Ensures a single browser history sentinel entry is present whenever there is
 * a pending back target, preventing swipe-back from immediately exiting the app.
 */
export function syncBackSentinel(win?: HistoryWin): void {
  const target = resolveWindow(win);
  if (!target || typeof target.history?.pushState !== 'function') return;
  if (!hasPendingBackTarget()) return;
  if (isBackGuardState(target.history.state)) return;

  const baseState =
    target.history.state && typeof target.history.state === 'object'
      ? (target.history.state as Record<string, unknown>)
      : {};
  try {
    target.history.pushState(
      { ...baseState, foundryBackGuard: true },
      '',
      target.location?.href ?? ''
    );
  } catch {
    // Ignore restricted history environments
  }
}

/**
 * Registers a LIFO dismiss handler for an open modal or popover.
 * Returns an idempotent cleanup function.
 */
export function registerBackHandler(onClose: () => void): () => void {
  const id = nextHandlerId++;
  overlayStack.push({ id, onClose });
  syncBackSentinel();

  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const idx = overlayStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      overlayStack.splice(idx, 1);
    }
  };
}

/**
 * Registers the root navigation fallback (e.g. minimize fullscreen workout,
 * then navigate back to the primary Train tab).
 */
export function setRootBackFallback(fallback: RootBackFallback | null): () => void {
  rootFallback = fallback;
  syncBackSentinel();
  return () => {
    if (rootFallback === fallback) {
      rootFallback = null;
    }
  };
}

/**
 * Re-evaluates whether the browser history sentinel should be armed after
 * root navigation state (`tab` or `isWorkoutFullscreen`) changes.
 */
export function notifyBackStateChanged(win?: HistoryWin): void {
  syncBackSentinel(win);
}

/**
 * Executes one back step: closes the top-most open overlay first (LIFO),
 * or delegates to the root fallback. Returns true if back navigation was handled.
 */
export function handleBackAction(): boolean {
  const top = overlayStack.pop();
  if (top) {
    top.onClose();
    return true;
  }
  if (rootFallback) {
    return rootFallback.onBack();
  }
  return false;
}

/**
 * Listens for browser swipe-back / history back (`popstate`) events and routes
 * them through the Foundry back stack, re-arming the sentinel if more layers remain.
 */
export function installBrowserBackListener(win?: Window): () => void {
  const target = win ?? (typeof window !== 'undefined' ? window : null);
  if (!target || typeof target.addEventListener !== 'function') {
    return () => {};
  }

  const onPopState = () => {
    const handled = handleBackAction();
    if (handled && hasPendingBackTarget()) {
      syncBackSentinel(target);
    }
  };

  target.addEventListener('popstate', onPopState);
  syncBackSentinel(target);

  return () => {
    target.removeEventListener('popstate', onPopState);
  };
}

export function resetBackNavigationForTests(): void {
  overlayStack.length = 0;
  rootFallback = null;
  nextHandlerId = 1;
}
