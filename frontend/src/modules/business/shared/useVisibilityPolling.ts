import { useEffect, useRef } from 'react';

export interface UseVisibilityPollingOptions {
  readonly enabled: boolean;
  readonly intervalMs: number;
  readonly maxTicks?: number;
  readonly onMaxTicksReached?: () => void;
}

/**
 * Visibility-aware non-overlapping poller for operational business workbenches.
 *
 * - Pauses timers while `document.hidden === true` and refreshes immediately when the tab becomes visible.
 * - Serializes requests via `setTimeout` after each tick completes so slow responses never stack.
 * - Cancels in-flight `AbortController` on disable or unmount.
 */
export function useVisibilityPolling(
  callback: (signal: AbortSignal) => Promise<void> | void,
  { enabled, intervalMs, maxTicks, onMaxTicksReached }: UseVisibilityPollingOptions,
): void {
  const callbackRef = useRef(callback);
  const maxReachedRef = useRef(onMaxTicksReached);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    maxReachedRef.current = onMaxTicksReached;
  }, [onMaxTicksReached]);

  useEffect(() => {
    if (!enabled || intervalMs <= 0) {
      return undefined;
    }

    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let activeController: AbortController | null = null;
    let inFlight = false;
    let tickCount = 0;

    const clearScheduled = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleNext = () => {
      clearScheduled();
      if (disposed) {
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      if (maxTicks !== undefined && tickCount >= maxTicks) {
        maxReachedRef.current?.();
        return;
      }
      timer = setTimeout(() => {
        void runTick();
      }, intervalMs);
    };

    const runTick = async () => {
      if (disposed || inFlight) {
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      if (maxTicks !== undefined && tickCount >= maxTicks) {
        maxReachedRef.current?.();
        return;
      }
      inFlight = true;
      tickCount += 1;
      const controller = new AbortController();
      activeController = controller;
      try {
        await callbackRef.current(controller.signal);
      } finally {
        if (activeController === controller) {
          activeController = null;
        }
        inFlight = false;
        if (!disposed) {
          scheduleNext();
        }
      }
    };

    const handleVisibilityChange = () => {
      if (disposed) {
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        clearScheduled();
        return;
      }
      clearScheduled();
      void runTick();
    };

    scheduleNext();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      disposed = true;
      clearScheduled();
      activeController?.abort();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [enabled, intervalMs, maxTicks]);
}
