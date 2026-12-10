import { useSyncExternalStore } from 'react';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Imperative read for non-React code (GSAP calls, the 3D render loop). Always reads the *live* preference. */
export function prefersReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Live `prefers-reduced-motion`: re-renders when the user flips the OS setting mid-session. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
}

/**
 * A clock that re-renders its component every `intervalMs`. Returns epoch milliseconds *rounded down to the
 * interval*, so the snapshot is stable between ticks (a requirement of `useSyncExternalStore`) and render stays pure.
 */
export function useNowMs(intervalMs = 1000): number {
  const tick = useSyncExternalStore(
    (onChange) => {
      const id = setInterval(onChange, intervalMs);
      return () => clearInterval(id);
    },
    () => Math.floor(Date.now() / intervalMs),
    () => 0,
  );
  return tick * intervalMs;
}
