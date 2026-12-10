import { useEffect } from 'react';

/**
 * Keeps the screen from going dark while the scanner is in use (a dark screen would pause the camera). Where the
 * browser has no Screen Wake Lock (older iPhones) this quietly does nothing.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async (): Promise<void> => {
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void lock.release().catch(() => undefined);
          return;
        }
        sentinel = lock;
      } catch {
        // Refused (low battery, a policy): the phone will dim as usual.
      }
    };
    // The lock is dropped whenever the page is hidden; take it again when the page is back.
    const onVisible = (): void => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released))
        void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}
