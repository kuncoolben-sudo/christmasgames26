import type { ComponentType } from 'react';
import type { GameId } from '@reindeer/shared';
import { BlockBuddy } from '../characters/BlockBuddy';
import type { RacerComponent } from '../characters/racer';
import { Reindeer } from '../characters/Reindeer';
import { MidnightPlaza } from './MidnightPlaza';
import { PodiumBackdrop } from './PodiumBackdrop';

/** How a game dresses the podium: the same steps, places and ranking (from the server), in its own world. */
export interface PodiumWorld {
  /** The night sky behind everything, and the fog that fades the far hills into it. */
  night: string;
  Backdrop: ComponentType<{ animate: boolean }>;
  Racer: RacerComponent;
  /** How round the steps' edges are: game 1's soft blocks, game 2's hard ones. */
  stepRounding: number;
}

export const PODIUM_WORLDS: Readonly<Record<GameId, PodiumWorld>> = {
  christmas: { night: '#10264d', Backdrop: PodiumBackdrop, Racer: Reindeer, stepRounding: 0.16 },
  new_year: { night: '#151a4d', Backdrop: MidnightPlaza, Racer: BlockBuddy, stepRounding: 0.05 },
};
