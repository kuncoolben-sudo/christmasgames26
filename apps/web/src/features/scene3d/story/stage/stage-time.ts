import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

/** Gives the seconds of film to draw right now. A function, not a number: the picture reads it every frame without React. */
export type StageTime = () => number;

export const StageTimeContext = createContext<StageTime>(() => 0);

/** The film's clock, for the actors of the stage below. */
export function useStageTime(): StageTime {
  return useContext(StageTimeContext);
}

/**
 * Runs `apply(time)` once when the actor appears (so a still picture, or a paused one, shows the right moment at once) and
 * again for every frame drawn. `apply` must not change from one render to the next (make it with `useCallback`, or keep it
 * outside the component): the frame loop would otherwise run a stale one.
 */
export function useStageFrame(apply: (time: number) => void): void {
  const now = useStageTime();
  const invalidate = useThree((state) => state.invalidate);
  const latest = useRef(apply);
  useLayoutEffect(() => {
    latest.current = apply;
    apply(now());
    invalidate();
  }, [apply, now, invalidate]);
  useFrame(() => latest.current(now()));
}
