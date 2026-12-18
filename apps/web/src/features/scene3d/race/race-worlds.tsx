import type { ComponentType } from 'react';
import type { GameId } from '@reindeer/shared';
import { BlockBuddy } from '../characters/BlockBuddy';
import type { RacerComponent } from '../characters/racer';
import { Reindeer } from '../characters/Reindeer';
import { ChristmasFinish } from './ChristmasFinish';
import { RaceBackdrop } from './RaceBackdrop';
import { TowerFinish } from './TowerFinish';
import { TownBackdrop } from './TownBackdrop';
import { CHRISTMAS_TRACK, NEW_YEAR_TRACK, type TrackStyle } from './track-geometry';

/** What the finish of the track shows, from the published state of the battle. */
export interface FinishProps {
  /** The battle has been fought (the race after it): the boss is beaten or worn out. */
  battleOver: boolean;
  /** The boss's published HP. */
  hp: number;
  animate: boolean;
  still: boolean;
}

/** How a game dresses the race: the same ten lanes and the same run, in its own world. */
export interface RaceWorld {
  /** The night sky behind everything, and the fog that fades the far hills into it. */
  night: string;
  Backdrop: ComponentType<{ animate: boolean }>;
  trackStyle: TrackStyle;
  Finish: ComponentType<FinishProps>;
  Racer: RacerComponent;
  /**
   * How far the runners are turned towards the class while they run to the right (radians about y). A reindeer reads well
   * in profile; a block character shows its face only from the front, so it runs turned three-quarters to the camera.
   */
  runnerYaw: number;
}

export const RACE_WORLDS: Readonly<Record<GameId, RaceWorld>> = {
  christmas: {
    night: '#10264d',
    Backdrop: RaceBackdrop,
    trackStyle: CHRISTMAS_TRACK,
    Finish: ChristmasFinish,
    Racer: Reindeer,
    runnerYaw: 0,
  },
  new_year: {
    night: '#151a4d',
    Backdrop: TownBackdrop,
    trackStyle: NEW_YEAR_TRACK,
    Finish: TowerFinish,
    Racer: BlockBuddy,
    runnerYaw: -0.6,
  },
};
