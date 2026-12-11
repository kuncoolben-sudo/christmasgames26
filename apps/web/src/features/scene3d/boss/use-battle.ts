import { useEffect, useState, useSyncExternalStore } from 'react';
import type { DisplayView } from '@reindeer/shared';
import { BattleDirector, type BattleSnapshot } from './BattleDirector';

export interface BattleState {
  director: BattleDirector;
  snapshot: BattleSnapshot;
  /** The strength the meter shows: the published one, except while a round plays out and it steps down blow by blow. */
  shownHp: number | null;
}

/** Runs one battle director for the life of the main screen and feeds it every view the screen receives. */
export function useBattle(view: DisplayView | null): BattleState {
  const [director] = useState(() => new BattleDirector());
  useEffect(() => () => director.dispose(), [director]);
  useEffect(() => {
    if (view) director.observe(view);
  }, [director, view]);
  const snapshot = useSyncExternalStore(director.subscribe, director.getSnapshot);
  const shownHp = view ? (snapshot.plan ? snapshot.displayedHp : view.boss.hp) : null;
  return { director, snapshot, shownHp };
}
