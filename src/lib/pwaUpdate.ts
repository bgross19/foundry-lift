import { registerSW } from 'virtual:pwa-register';
import { isNativePlatform } from './nativePlatform';

export interface PwaUpdaterControls {
  checkForUpdate: () => Promise<void>;
  applyUpdate: () => Promise<void>;
}

export interface PerformPwaReloadUpdateDeps {
  updateSW: (reloadPage?: boolean) => Promise<void>;
  getRegistration?: () =>
    | Promise<ServiceWorkerRegistration | undefined>
    | ServiceWorkerRegistration
    | undefined;
  serviceWorkerContainer?: Pick<
    ServiceWorkerContainer,
    'addEventListener' | 'removeEventListener'
  > | null;
  reload: () => void;
  fallbackTimeoutMs?: number;
}

/**
 * Forces a waiting service worker to activate (`SKIP_WAITING`), invokes `updateSW(true)`,
 * listens once for `controllerchange`, and falls back to `reload()` after a short timeout
 * so clicking "Refresh" never stalls silently when Workbox misses the `controlling` event.
 */
export async function performPwaReloadUpdate({
  updateSW,
  getRegistration,
  serviceWorkerContainer,
  reload,
  fallbackTimeoutMs = 800,
}: PerformPwaReloadUpdateDeps): Promise<void> {
  let reloaded = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

  const triggerReload = () => {
    if (reloaded) return;
    reloaded = true;
    if (fallbackTimer !== undefined) {
      clearTimeout(fallbackTimer);
      fallbackTimer = undefined;
    }
    serviceWorkerContainer?.removeEventListener('controllerchange', onControllerChange);
    reload();
  };

  function onControllerChange() {
    triggerReload();
  }

  serviceWorkerContainer?.addEventListener('controllerchange', onControllerChange, { once: true });
  fallbackTimer = setTimeout(triggerReload, fallbackTimeoutMs);

  try {
    const registration = await getRegistration?.();
    if (registration?.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  } catch {
    // Ignore errors probing registration or posting SKIP_WAITING
  }

  try {
    await updateSW(true);
  } catch {
    triggerReload();
  }
}

/**
 * Registers Foundry's service worker with prompt-based updates so users see an instant
 * refresh banner whenever a new deploy lands on GitHub Pages.
 */
export function initPwaUpdater(onUpdateAvailable: () => void): PwaUpdaterControls {
  if (isNativePlatform()) {
    return {
      checkForUpdate: async () => {},
      applyUpdate: async () => {},
    };
  }
  let registrationRef: ServiceWorkerRegistration | undefined;
  let lastCheckedMs = 0;
  let didReload = false;

  const reloadOnce = () => {
    if (didReload) return;
    didReload = true;
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const getRegistration = async (): Promise<ServiceWorkerRegistration | undefined> => {
    if (registrationRef) return registrationRef;
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) registrationRef = reg;
      return reg;
    }
    return undefined;
  };

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      onUpdateAvailable();
    },
    onRegisteredSW(_swUrl, registration) {
      registrationRef = registration;
      if (registration?.waiting) {
        onUpdateAvailable();
      }
    },
  });

  const checkForUpdate = async () => {
    const now = Date.now();
    if (now - lastCheckedMs < 15_000) return;
    lastCheckedMs = now;
    try {
      const reg = await getRegistration();
      await reg?.update();
      if (reg?.waiting) {
        onUpdateAvailable();
      }
    } catch {
      // Ignore offline update-check errors
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    });
  }

  return {
    checkForUpdate,
    applyUpdate: async () => {
      await performPwaReloadUpdate({
        updateSW,
        getRegistration,
        serviceWorkerContainer:
          typeof navigator !== 'undefined' && 'serviceWorker' in navigator
            ? navigator.serviceWorker
            : null,
        reload: reloadOnce,
      });
    },
  };
}
