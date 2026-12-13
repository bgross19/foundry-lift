import { useEffect, useRef } from 'react';
import { registerBackHandler } from './backNavigation';

/**
 * Registers an open modal/popover on the LIFO back-navigation stack so mobile
 * swipe-back and Android hardware back close overlays from top to bottom first.
 */
export function useBackHandler(
  onClose: (() => void) | undefined,
  enabled = true
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!enabled) return;
    return registerBackHandler(() => {
      onCloseRef.current?.();
    });
  }, [enabled]);
}
