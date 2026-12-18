import type { ReactNode, Ref } from 'react';
import type { ReindeerHandle } from './Reindeer';

/**
 * A team's runner: game 1's reindeer or game 2's block character. Both are placed and posed the same way — a root to put
 * in the scene and the pose numbers of `pose.ts` — so the race, the arena, the podium and the films take either.
 */
export type RacerHandle = ReindeerHandle;

export interface RacerProps {
  /** The team's colour. */
  color: string;
  emoji: string;
  /** Show the team's round emoji sign above the head. */
  badge?: boolean;
  ref?: Ref<RacerHandle>;
}

export type RacerComponent = (props: RacerProps) => ReactNode;
