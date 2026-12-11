import { useState } from 'react';

/**
 * Returns the same object for as long as its `key` stays the same, even when the caller builds a new, equal object on
 * every render. A 3D scene uses it to ignore view updates that change nothing it draws, so a new message from the server
 * (an answer ticked, a name edited) does not restart an animation.
 */
export function useStableByKey<T>(value: T, key: string): T {
  const [kept, setKept] = useState({ key, value });
  if (kept.key === key) return kept.value;
  // The key changed: keep the new value for the next renders (React re-renders at once, before anything is drawn).
  setKept({ key, value });
  return value;
}
