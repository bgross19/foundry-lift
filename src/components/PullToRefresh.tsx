import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, Check, RefreshCw } from 'lucide-react';

interface Props {
  onRefresh: () => Promise<void>;
  disabled?: boolean;
  children: ReactNode;
}

type PullState = 'idle' | 'pulling' | 'ready' | 'refreshing' | 'done';

const TRIGGER_THRESHOLD_PX = 64;
const MAX_PULL_PX = 92;

export function PullToRefresh({ onRefresh, disabled = false, children }: Props) {
  const [pullPx, setPullPx] = useState(0);
  const [state, setState] = useState<PullState>('idle');

  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const activePullRef = useRef(false);
  const vibratedRef = useRef(false);
  const readyRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const shouldIgnoreTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    if (target.closest('[data-no-ptr="true"]')) return true;
    const tag = target.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select';
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (disabled || state === 'refreshing') return;
    if (window.scrollY > 2) return;
    if (e.touches.length !== 1) return;
    if (shouldIgnoreTarget(e.target)) return;

    startYRef.current = e.touches[0].clientY;
    startXRef.current = e.touches[0].clientX;
    activePullRef.current = false;
    vibratedRef.current = false;
    readyRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (disabled || state === 'refreshing') return;
    if (startYRef.current === null || startXRef.current === null) return;
    if (shouldIgnoreTarget(e.target)) {
      startYRef.current = null;
      startXRef.current = null;
      activePullRef.current = false;
      readyRef.current = false;
      setPullPx(0);
      setState('idle');
      return;
    }
    if (window.scrollY > 2 && !activePullRef.current) {
      startYRef.current = null;
      return;
    }

    const dy = e.touches[0].clientY - startYRef.current;
    const dx = Math.abs(e.touches[0].clientX - startXRef.current);

    if (!activePullRef.current) {
      if (dy <= 6) return;
      if (dx > dy) {
        // Horizontal swipe (e.g. horizontal chip bar)
        startYRef.current = null;
        return;
      }
      activePullRef.current = true;
    }

    if (dy <= 0) {
      readyRef.current = false;
      setPullPx(0);
      setState('idle');
      return;
    }

    const damped = Math.min(MAX_PULL_PX, Math.round(dy * 0.45));
    setPullPx(damped);

    if (damped >= TRIGGER_THRESHOLD_PX) {
      readyRef.current = true;
      setState('ready');
      if (!vibratedRef.current && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        vibratedRef.current = true;
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore vibration permissions
        }
      }
    } else {
      readyRef.current = false;
      setState('pulling');
    }
  };

  const handleTouchEnd = async () => {
    startYRef.current = null;
    startXRef.current = null;

    if (!activePullRef.current) return;
    activePullRef.current = false;

    const shouldTrigger = readyRef.current;
    readyRef.current = false;

    if (shouldTrigger) {
      setState('refreshing');
      setPullPx(52);
      try {
        await onRefresh();
      } finally {
        setState('done');
        setPullPx(40);
        if (resetTimerRef.current !== null) {
          window.clearTimeout(resetTimerRef.current);
        }
        resetTimerRef.current = window.setTimeout(() => {
          setPullPx(0);
          setState('idle');
          resetTimerRef.current = null;
        }, 650);
      }
    } else {
      setPullPx(0);
      setState('idle');
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className="relative"
    >
      {/* Pull Indicator */}
      <div
        className="overflow-hidden flex items-center justify-center transition-[height,opacity] duration-150 ease-out"
        style={{
          height: `${pullPx}px`,
          opacity: pullPx > 4 ? 1 : 0,
        }}
        aria-live="polite"
      >
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] shadow-sm">
          {state === 'refreshing' ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 text-[var(--accent)] animate-spin" />
              <span>Refreshing...</span>
            </>
          ) : state === 'done' ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--emerald)]" />
              <span className="text-[var(--emerald)]">Up to date</span>
            </>
          ) : state === 'ready' ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="text-[var(--text-primary)]">Release to refresh</span>
            </>
          ) : (
            <>
              <ArrowDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>Pull to refresh</span>
            </>
          )}
        </div>
      </div>

      {children}
    </div>
  );
}
