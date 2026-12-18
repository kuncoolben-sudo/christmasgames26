import { details, mergeBlockOutline, mergeBlocks, mirrored, type Block } from '../core/blocks';
import { BUDDY_OUTLINE, BUDDY_RIG, type BuddyPiece } from './block-buddy-geometry';

/**
 * Grandpa Tock, the keeper of the clock tower in game 2 (docs/GDD_NEW_YEAR.md §2): an original blocky old man with a tall
 * top hat, a white block beard and a pocket watch in his right hand. Procedural stand-in art (docs/ARCHITECTURE.md §9).
 *
 * He is built on the SAME skeleton as the teams' block characters (`BUDDY_RIG`: hips, shoulders, neck), so the same pose
 * numbers move him; the films scale him up a little, he is a grown-up. Faces +X and stands on y = 0, like them.
 */
export const TOCK_COLORS = {
  skin: '#ffd2a8',
  nose: '#f4a98a',
  beard: '#f7f7fb',
  hair: '#e9e9f2',
  brow: '#ffffff',
  eye: '#1b1230',
  glint: '#ffffff',
  cheek: '#ff9fb2',
  coat: '#2f4ea3',
  coatDark: '#233c80',
  vest: '#c0392b',
  button: '#ffc61a',
  trousers: '#5a5f73',
  shoe: '#4a2f22',
  sole: '#2a1d16',
  hat: '#33264d',
  hatBand: '#ffc61a',
  watch: '#ffc61a',
  watchFace: '#fffbe6',
  cuff: '#f7f7fb',
} as const;

/** His full height (the top of his hat) at scale 1, and how much bigger than a team's character the films draw him. */
export const TOCK_RIG = {
  topY: 2.68,
  scale: 1.12,
} as const;

function piece(blocks: Block[]): BuddyPiece {
  return {
    solid: mergeBlocks(blocks),
    team: null,
    outline: mergeBlockOutline(blocks, BUDDY_OUTLINE),
  };
}

const { hipY } = BUDDY_RIG;

/** Trousers, a long blue coat over a red waistcoat with gold buttons, and the watch chain. */
export function buildTockBody(): BuddyPiece {
  return piece([
    { size: [0.44, 0.24, 0.58], color: TOCK_COLORS.trousers, position: [0, hipY + 0.06, 0] },
    // The coat: its body, and its tails hanging a little lower at the back.
    { size: [0.46, 0.5, 0.62], color: TOCK_COLORS.coat, position: [-0.01, hipY + 0.42, 0] },
    { size: [0.2, 0.22, 0.6], color: TOCK_COLORS.coatDark, position: [-0.14, hipY + 0.08, 0] },
    // The waistcoat showing between the open fronts of the coat, with three gold buttons and the watch chain.
    {
      size: [0.04, 0.42, 0.26],
      color: TOCK_COLORS.vest,
      position: [0.235, hipY + 0.42, 0],
      detail: true,
    },
    ...details(
      [0.3, 0.42, 0.54].map((y): Block => ({
        size: [0.03, 0.06, 0.06],
        color: TOCK_COLORS.button,
        position: [0.26, hipY + y, 0],
      })),
    ),
    {
      size: [0.03, 0.03, 0.24],
      color: TOCK_COLORS.watch,
      position: [0.262, hipY + 0.47, 0.13],
      detail: true,
    },
  ]);
}

/**
 * The head around the neck (the origin): a kind face with white bushy eyebrows, a round nose, a big white block beard and
 * moustache, white hair round the back, and a tall top hat with a gold band.
 */
export function buildTockHead(): BuddyPiece {
  const face = details(
    mirrored((side) => [
      { size: [0.04, 0.12, 0.1], color: TOCK_COLORS.eye, position: [0.37, 0.4, 0.15 * side] },
      {
        size: [0.045, 0.045, 0.04],
        color: TOCK_COLORS.glint,
        position: [0.375, 0.43, 0.15 * side + 0.02],
      },
      { size: [0.03, 0.06, 0.1], color: TOCK_COLORS.cheek, position: [0.365, 0.3, 0.25 * side] },
    ]),
  );
  return piece([
    { size: [0.72, 0.7, 0.72], color: TOCK_COLORS.skin, position: [0, 0.37, 0] },
    // White hair round the back and the sides (the top is under the hat).
    { size: [0.16, 0.44, 0.76], color: TOCK_COLORS.hair, position: [-0.31, 0.44, 0] },
    ...mirrored((side) => [
      { size: [0.34, 0.2, 0.06], color: TOCK_COLORS.hair, position: [-0.1, 0.52, 0.38 * side] },
      { size: [0.12, 0.17, 0.07], color: TOCK_COLORS.skin, position: [0.02, 0.36, 0.39 * side] },
      // Bushy white eyebrows.
      { size: [0.06, 0.07, 0.2], color: TOCK_COLORS.brow, position: [0.38, 0.52, 0.15 * side] },
    ]),
    ...face,
    { size: [0.1, 0.13, 0.13], color: TOCK_COLORS.nose, position: [0.4, 0.31, 0] },
    // The moustache and the big beard, down to the chest.
    { size: [0.09, 0.08, 0.4], color: TOCK_COLORS.beard, position: [0.39, 0.22, 0] },
    { size: [0.2, 0.46, 0.66], color: TOCK_COLORS.beard, position: [0.3, 0.0, 0] },
    { size: [0.14, 0.16, 0.36], color: TOCK_COLORS.beard, position: [0.32, -0.28, 0] },
    // The top hat: brim, gold band, tall crown.
    { size: [0.92, 0.07, 0.92], color: TOCK_COLORS.hat, position: [-0.02, 0.76, 0] },
    { size: [0.62, 0.1, 0.62], color: TOCK_COLORS.hatBand, position: [-0.02, 0.85, 0] },
    { size: [0.6, 0.6, 0.6], color: TOCK_COLORS.hat, position: [-0.02, 1.2, 0] },
  ]);
}

function arm(withWatch: boolean): Block[] {
  const blocks: Block[] = [
    { size: [0.2, 0.42, 0.19], color: TOCK_COLORS.coat, position: [0, -0.2, 0] },
    { size: [0.21, 0.06, 0.2], color: TOCK_COLORS.cuff, position: [0, -0.43, 0] },
    { size: [0.17, 0.13, 0.17], color: TOCK_COLORS.skin, position: [0.01, -0.52, 0] },
  ];
  if (withWatch) {
    // The pocket watch, held in the hand: its face looks forward while the arm hangs, and up at him when he raises it.
    blocks.push(
      { size: [0.06, 0.22, 0.22], color: TOCK_COLORS.watch, position: [0.11, -0.56, 0] },
      {
        size: [0.02, 0.16, 0.16],
        color: TOCK_COLORS.watchFace,
        position: [0.145, -0.56, 0],
        detail: true,
      },
      {
        size: [0.03, 0.08, 0.02],
        color: TOCK_COLORS.eye,
        position: [0.16, -0.53, 0],
        detail: true,
      },
    );
  }
  return blocks;
}

/** The left arm (empty hand) and the right arm, holding his pocket watch. */
export function buildTockArm(): BuddyPiece {
  return piece(arm(false));
}
export function buildTockWatchArm(): BuddyPiece {
  return piece(arm(true));
}

/** A leg from the hip: the trouser leg and a polished shoe. */
export function buildTockLeg(): BuddyPiece {
  return piece([
    { size: [0.23, 0.42, 0.23], color: TOCK_COLORS.trousers, position: [0, -0.21, 0] },
    { size: [0.34, 0.12, 0.25], color: TOCK_COLORS.shoe, position: [0.05, -0.46, 0] },
    { size: [0.35, 0.03, 0.26], color: TOCK_COLORS.sole, position: [0.05, -0.545, 0] },
  ]);
}
