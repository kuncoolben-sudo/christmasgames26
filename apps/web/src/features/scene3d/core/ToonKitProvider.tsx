import { useEffect, useState, type ReactNode } from 'react';
import { ToonKit, ToonKitContext } from './toon-kit';

/** Gives the scene below it one `ToonKit` and throws it away with the scene. */
export function ToonKitProvider({ children }: { children: ReactNode }) {
  const [kit] = useState(() => new ToonKit());
  useEffect(() => () => kit.dispose(), [kit]);
  return <ToonKitContext value={kit}>{children}</ToonKitContext>;
}
