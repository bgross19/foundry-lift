import { useEffect, useState } from 'react';
import { isNativePlatform } from './nativePlatform';

/**
 * Keeps the phone screen awake during active workouts.
 * Uses @capacitor-community/keep-awake in native builds and the Web Screen Wake Lock API in browsers,
 * automatically re-acquiring the web lock when returning from lock screen or another app.
 */
export function useWakeLock(enabled: boolean): { supported: boolean; active: boolean } {
  const native = isNativePlatform();
  const webSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const supported = native || webSupported;
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!supported || !enabled) {
      setActive(false);
      return;
    }

    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;

    if (native) {
      import('@capacitor-community/keep-awake')
        .then(async ({ KeepAwake }) => {
          if (cancelled) return;
          await KeepAwake.keepAwake();
          if (cancelled) {
            await KeepAwake.allowSleep().catch(() => {});
            return;
          }
          setActive(true);
        })
        .catch(() => {
          if (!cancelled) setActive(false);
        });

      return () => {
        cancelled = true;
        setActive(false);
        import('@capacitor-community/keep-awake')
          .then(({ KeepAwake }) => KeepAwake.allowSleep())
          .catch(() => {});
      };
    }

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        setActive(true);
        sentinel.addEventListener('release', () => {
          if (!cancelled) setActive(false);
        });
      } catch {
        if (!cancelled) setActive(false);
      }
    };

    acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        acquire();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel) {
        sentinel.release().catch(() => {});
      }
      setActive(false);
    };
  }, [native, supported, enabled]);

  return { supported, active };
}
