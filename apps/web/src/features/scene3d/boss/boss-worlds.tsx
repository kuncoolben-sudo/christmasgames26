import type { ComponentType } from 'react';
import type { GameId } from '@reindeer/shared';
import { BlockBuddy } from '../characters/BlockBuddy';
import type { RacerComponent } from '../characters/racer';
import { Reindeer } from '../characters/Reindeer';
import type { Vec3 } from '../core/geometry';
import { ArenaBackdrop } from './ArenaBackdrop';
import { GLOOMY_TARGET, GLOOMY_TOP, GRINCH_CHEST, GRINCH_TOP } from './arena-layout';
import type { BossActorProps } from './boss-actor';
import { GloomyActor } from './GloomyActor';
import { GrinchActor } from './GrinchActor';
import type { ProjectileLook } from './Projectiles';
import { TownSquare } from './TownSquare';

/**
 * How a game dresses the boss battle: the same arc of ten teams, the same timeline of throws and the same shared strength
 * meter (all decided by the server), in its own world with its own boss.
 */
export interface BossWorld {
  /** The night sky behind everything, and the fog that fades the far hills into it. */
  night: string;
  Backdrop: ComponentType<{ animate: boolean }>;
  Boss: ComponentType<BossActorProps>;
  Racer: RacerComponent;
  look: ProjectileLook;
  /** Where every throw lands. */
  target: Vec3;
  /** Where the damage numbers float up from. */
  top: Vec3;
}

export const BOSS_WORLDS: Readonly<Record<GameId, BossWorld>> = {
  christmas: {
    night: '#0f2346',
    Backdrop: ArenaBackdrop,
    Boss: GrinchActor,
    Racer: Reindeer,
    look: 'bauble',
    target: GRINCH_CHEST,
    top: GRINCH_TOP,
  },
  new_year: {
    night: '#151a4d',
    Backdrop: TownSquare,
    Boss: GloomyActor,
    Racer: BlockBuddy,
    look: 'firework',
    target: GLOOMY_TARGET,
    top: GLOOMY_TOP,
  },
};
