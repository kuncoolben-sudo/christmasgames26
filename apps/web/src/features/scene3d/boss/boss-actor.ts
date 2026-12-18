import type { BattleDirector } from './BattleDirector';
import type { BattlePlan } from './battle';

/** What the arena tells its boss — the Grinch (game 1) or Gloomy (game 2). */
export interface BossActorProps {
  /** The round being played out, or `null` between rounds. */
  plan: BattlePlan | null;
  director: BattleDirector;
  /** Already beaten before this round (or the battle is over and he lost): down for good. */
  down: boolean;
  /** Gloating while he waits for the battle to begin. */
  gloat: boolean;
  /** The published strength: how much of him is left while no round is playing. */
  hp: number;
  animate: boolean;
  still: boolean;
}
