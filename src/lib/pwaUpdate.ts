import { registerSW } from 'virtual:pwa-register';
import { isNativePlatform } from './nativePlatform';

export interface PwaUpdaterControls {
  checkForUpdate: () => Promise<void>;
  applyUpdate: () => Promise<void>;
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

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      onUpdateAvailable();
    },
    onRegisteredSW(_swUrl, registration) {
      registrationRef = registration;
    },
  });

  const checkForUpdate = async () => {
    const now = Date.now();
    if (now - lastCheckedMs < 15_000) return;
    lastCheckedMs = now;
    try {
      if (registrationRef) {
        await registrationRef.update();
      } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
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
      await updateSW(true);
    },
  };
}
