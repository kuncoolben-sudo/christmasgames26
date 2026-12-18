import { createContext, useContext } from 'react';
import { DEFAULT_GAME_ID, type GameId } from '@reindeer/shared';
import type { IconName } from '../components/Icon';
import { textFor, type Translate } from '../i18n/game-text';

/** The small picture that goes with a game's name on the dashboard. */
export const GAME_ICON: Readonly<Record<GameId, IconName>> = {
  christmas: 'gift',
  new_year: 'clock',
};

/** The game the screen shows: its session's game, or game 1 where there is no session (the start page, the lab). */
export const GameContext = createContext<GameId>(DEFAULT_GAME_ID);

export function useGame(): GameId {
  return useContext(GameContext);
}

/** The words of the game the screen shows, for the messages that name its story (`GAME_SPECIFIC_KEYS`). */
export function useGameText(): Translate {
  return textFor(useGame());
}
