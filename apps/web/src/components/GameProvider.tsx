import type { ReactNode } from 'react';
import type { GameId } from '@reindeer/shared';
import { GameContext } from '../lib/game';

/** Tells everything below it which game the screen shows: its title, its activities and its characters follow. */
export function GameProvider({ game, children }: { game: GameId; children: ReactNode }) {
  return <GameContext value={game}>{children}</GameContext>;
}
