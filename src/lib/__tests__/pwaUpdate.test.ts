import { afterEach, describe, expect, it, vi } from 'vitest';
import { performPwaReloadUpdate } from '../pwaUpdate';

function createMockSwContainer() {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  return {
    addEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
      if (!listener) return;
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
      if (!listener) return;
      listeners.get(type)?.delete(listener);
    },
    dispatch(type: string) {
      for (const listener of [...(listeners.get(type) ?? [])]) {
        if (typeof listener === 'function') {
          listener(new Event(type));
        } else {
          listener.handleEvent(new Event(type));
        }
      }
    },
  };
}

describe('performPwaReloadUpdate', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('posts SKIP_WAITING to the waiting registration and invokes updateSW(true)', async () => {
    vi.useFakeTimers();
    const postMessage = vi.fn();
    const updateSW = vi.fn().mockResolvedValue(undefined);
    const reload = vi.fn();
    const swContainer = createMockSwContainer();

    await performPwaReloadUpdate({
      updateSW,
      getRegistration: async () =>
        ({ waiting: { postMessage } }) as unknown as ServiceWorkerRegistration,
      serviceWorkerContainer: swContainer,
      reload,
      fallbackTimeoutMs: 800,
    });

    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(updateSW).toHaveBeenCalledWith(true);

    swContainer.dispatch('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('falls back to reload after timeout if controllerchange never fires', async () => {
    vi.useFakeTimers();
    const updateSW = vi.fn().mockResolvedValue(undefined);
    const reload = vi.fn();
    const swContainer = createMockSwContainer();

    await performPwaReloadUpdate({
      updateSW,
      getRegistration: async () => undefined,
      serviceWorkerContainer: swContainer,
      reload,
      fallbackTimeoutMs: 800,
    });

    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(800);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads immediately without double-reloading if updateSW rejects', async () => {
    vi.useFakeTimers();
    const updateSW = vi.fn().mockRejectedValue(new Error('Workbox update failed'));
    const reload = vi.fn();

    await performPwaReloadUpdate({
      updateSW,
      getRegistration: async () => undefined,
      serviceWorkerContainer: null,
      reload,
      fallbackTimeoutMs: 800,
    });

    expect(reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
