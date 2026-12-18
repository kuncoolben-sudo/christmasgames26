import { RAINBOW_COLORS } from '../../characters/gloomy-pose';
import type { Block } from '../../core/blocks';
import type { Vec3 } from '../../../cinematics/track';

/**
 * The rainbow that rises over the square when Gloomy smiles (game 2's ending): seven bands of blocks on a half circle
 * behind the clock tower, red outside. Each block knows how far along the arc it is, so the rainbow can grow from its left
 * foot, over the top, to its right foot.
 */
export const ARC = {
  centre: [0, 0, -9.5] as Vec3,
  /** The outside of the red band. */
  radius: 10.8,
  band: 0.5,
  /** Blocks along each band. */
  steps: 46,
} as const;

export interface ArcBlock {
  position: Vec3;
  /** Turn about z so the block lies along the arc. */
  turn: number;
  color: string;
  /** 0 (the left foot) … 1 (the right foot). */
  along: number;
}

export function rainbowBlocks(): ArcBlock[] {
  const blocks: ArcBlock[] = [];
  RAINBOW_COLORS.forEach((color, band) => {
    const radius = ARC.radius - ARC.band * (band + 0.5);
    for (let step = 0; step <= ARC.steps; step += 1) {
      const along = step / ARC.steps;
      const angle = Math.PI * (1 - along);
      blocks.push({
        position: [
          ARC.centre[0] + Math.cos(angle) * radius,
          ARC.centre[1] + Math.sin(angle) * radius,
          ARC.centre[2],
        ],
        turn: angle - Math.PI / 2,
        color,
        along,
      });
    }
  });
  return blocks;
}

/** The highest point of the rainbow. */
export const ARC_TOP: Vec3 = [ARC.centre[0], ARC.centre[1] + ARC.radius, ARC.centre[2]];

/** How big a block of the rainbow is when `reveal` (0 … 1) of the arc has grown: whole behind the tip, growing at it. */
export function arcBlockScale(block: ArcBlock, reveal: number): number {
  const lead = 0.06;
  const u = (reveal * (1 + lead) - block.along) / lead;
  return Math.min(1, Math.max(0, u));
}

/** The party hat Grandpa Tock gives Gloomy: three stacked blocks and a pom-pom, standing on y = 0. */
export function partyHatBlocks(): Block[] {
  return [
    { size: [0.64, 0.22, 0.64], color: '#ff5fa2', position: [0, 0.11, 0] },
    { size: [0.46, 0.22, 0.46], color: '#ffd23f', position: [0, 0.33, 0] },
    { size: [0.28, 0.22, 0.28], color: '#4fd8ff', position: [0, 0.55, 0] },
    { size: [0.18, 0.18, 0.18], color: '#ffffff', position: [0, 0.75, 0] },
  ];
}
