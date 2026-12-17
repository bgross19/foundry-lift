import { Capacitor } from '@capacitor/core';

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isExternalWebBillingAllowed(native = isNativePlatform()): boolean {
  return !native;
}

export function getNativePlatform(): 'ios' | 'android' | 'web' {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'ios' || p === 'android') return p;
    return 'web';
  } catch {
    return 'web';
  }
}

export async function openExternalAuthUrl(url: string): Promise<void> {
  if (!isNativePlatform()) {
    window.location.assign(url);
    return;
  }
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url, presentationStyle: 'popover' });
}

export async function closeExternalAuthBrowser(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const { Browser } = await import('@capacitor/browser');
    await Browser.close();
  } catch {
    // Browser overlay already dismissed
  }
}

export function registerNativeDeepLinkHandler(onUrl: (url: string) => void): () => void {
  if (!isNativePlatform()) return () => {};
  let removed = false;
  let handlePromise: Promise<{ remove: () => Promise<void> }> | null = null;

  import('@capacitor/app')
    .then(({ App }) => {
      if (removed) return;
      handlePromise = App.addListener('appUrlOpen', (event) => {
        if (event?.url) onUrl(event.url);
      });
    })
    .catch(() => {});

  return () => {
    removed = true;
    handlePromise?.then((h) => h.remove()).catch(() => {});
  };
}

export function registerNativeBackButtonHandler(onBack: () => boolean): () => void {
  if (!isNativePlatform()) return () => {};
  let removed = false;
  let handlePromise: Promise<{ remove: () => Promise<void> }> | null = null;

  import('@capacitor/app')
    .then(({ App }) => {
      if (removed) return;
      handlePromise = App.addListener('backButton', () => {
        const handled = onBack();
        if (!handled) {
          void App.exitApp();
        }
      });
    })
    .catch(() => {});

  return () => {
    removed = true;
    handlePromise?.then((h) => h.remove()).catch(() => {});
  };
}
