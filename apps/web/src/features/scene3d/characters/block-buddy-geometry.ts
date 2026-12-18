import type { BufferGeometry } from 'three';
import { details, mergeBlockOutline, mergeBlocks, mirrored, type Block } from '../core/blocks';

/**
 * A team's block character in game 2 (docs/GDD_NEW_YEAR.md §2): an original blocky figure with a big square head, a party
 * hat and a shirt in the team's colour. Procedural stand-in art like game 1's reindeer (docs/ARCHITECTURE.md §9).
 *
 * Faces +X and stands on y = 0, like the reindeer, so every scene that places a reindeer places one of these the same way.
 * The model is cut into the pieces that move on their own — body, head, two arms, two legs — and the team's colour is NOT
 * in their geometry: the shirt, the sleeves and the hat are separate pieces drawn with a material of that colour, so all
 * ten characters share the same geometry.
 */
export const BUDDY_COLORS = {
  skin: '#ffcf9e',
  hair: '#5b3a24',
  pants: '#2b3566',
  belt: '#1d2140',
  buckle: '#ffc61a',
  shoe: '#1d2140',
  sole: '#f4f4f8',
  white: '#ffffff',
  eye: '#1b1230',
  glint: '#ffffff',
  cheek: '#ff8fa3',
  mouth: '#9b2c3c',
  pom: '#ffd23f',
} as const;

/** Where the moving pieces hang, in the character's own space (x ahead, y up, z to its right). */
export const BUDDY_RIG = {
  /** The hips: the legs swing from here. */
  hipY: 0.56,
  hipZ: 0.14,
  /** The shoulders: the arms swing from here. */
  shoulderY: 1.08,
  shoulderZ: 0.4,
  /** The neck: the head turns around here. */
  neckY: 1.18,
  /** The tip of the party hat: the highest point of the model. */
  topY: 2.36,
  /** Where the team badge floats: just above the hat. */
  badgeY: 2.8,
} as const;

/** The outline is this wide (world units). */
export const BUDDY_OUTLINE = 0.03;

export interface BuddyPiece {
  /** The piece in its own colours. */
  solid: BufferGeometry;
  /** The parts in the team's colour (drawn with the team's material), if the piece has any. */
  team: BufferGeometry | null;
  /** The outline shell around both. */
  outline: BufferGeometry;
}

function piece(solid: Block[], team: Block[] = []): BuddyPiece {
  return {
    solid: mergeBlocks(solid),
    team: team.length > 0 ? mergeBlocks(team) : null,
    outline: mergeBlockOutline([...solid, ...team], BUDDY_OUTLINE),
  };
}

const { hipY } = BUDDY_RIG;

/** Hips, belt and the shirt (team colour), in the character's space. */
export function buildBuddyBody(): BuddyPiece {
  return piece(
    [
      { size: [0.44, 0.24, 0.58], color: BUDDY_COLORS.pants, position: [0, hipY + 0.06, 0] },
      { size: [0.46, 0.06, 0.6], color: BUDDY_COLORS.belt, position: [0, hipY + 0.2, 0] },
      { size: [0.05, 0.09, 0.13], color: BUDDY_COLORS.buckle, position: [0.235, hipY + 0.2, 0] },
    ],
    [{ size: [0.44, 0.4, 0.6], color: BUDDY_COLORS.white, position: [0, hipY + 0.43, 0] }],
  );
}

/**
 * The big square head with its face, hair and the party hat (team colour, white band, gold pom-pom), around the neck (the
 * origin), so turning the head is just rotating its group.
 */
export function buildBuddyHead(): BuddyPiece {
  const face = details(
    mirrored((side) => [
      // Eyes: tall dark blocks with a white glint, cheeks below them.
      { size: [0.04, 0.17, 0.1], color: BUDDY_COLORS.eye, position: [0.37, 0.36, 0.15 * side] },
      {
        size: [0.045, 0.06, 0.045],
        color: BUDDY_COLORS.glint,
        position: [0.375, 0.41, 0.15 * side + 0.02],
      },
      { size: [0.03, 0.06, 0.11], color: BUDDY_COLORS.cheek, position: [0.365, 0.23, 0.25 * side] },
      // The corners of the smile, a little higher than its middle.
      { size: [0.03, 0.05, 0.06], color: BUDDY_COLORS.mouth, position: [0.365, 0.2, 0.09 * side] },
    ]),
  );
  return piece(
    [
      { size: [0.72, 0.7, 0.72], color: BUDDY_COLORS.skin, position: [0, 0.37, 0] },
      // Hair: a cap on top, the back of the head and a fringe over the forehead.
      { size: [0.76, 0.14, 0.76], color: BUDDY_COLORS.hair, position: [-0.01, 0.69, 0] },
      { size: [0.16, 0.42, 0.76], color: BUDDY_COLORS.hair, position: [-0.31, 0.5, 0] },
      { size: [0.08, 0.1, 0.72], color: BUDDY_COLORS.hair, position: [0.35, 0.61, 0] },
      // Ears.
      ...mirrored((side) => [
        { size: [0.12, 0.17, 0.07], color: BUDDY_COLORS.skin, position: [0.02, 0.33, 0.39 * side] },
      ]),
      {
        size: [0.03, 0.04, 0.12],
        color: BUDDY_COLORS.mouth,
        position: [0.365, 0.175, 0],
        detail: true,
      },
      ...face,
      // The hat's white band and its pom-pom.
      { size: [0.3, 0.08, 0.3], color: BUDDY_COLORS.white, position: [-0.02, 0.89, 0] },
      { size: [0.14, 0.14, 0.14], color: BUDDY_COLORS.pom, position: [-0.04, 1.11, 0] },
    ],
    [
      { size: [0.42, 0.12, 0.42], color: BUDDY_COLORS.white, position: [-0.01, 0.79, 0] },
      { size: [0.21, 0.12, 0.21], color: BUDDY_COLORS.white, position: [-0.03, 0.99, 0] },
    ],
  );
}

/** An arm hanging from the shoulder (the origin): the sleeve in the team's colour, the forearm and the hand. */
export function buildBuddyArm(): BuddyPiece {
  return piece(
    [
      { size: [0.16, 0.24, 0.16], color: BUDDY_COLORS.skin, position: [0, -0.32, 0] },
      { size: [0.19, 0.14, 0.19], color: BUDDY_COLORS.skin, position: [0.01, -0.49, 0] },
    ],
    [{ size: [0.2, 0.24, 0.19], color: BUDDY_COLORS.white, position: [0, -0.09, 0] }],
  );
}

/** A leg hanging from the hip (the origin): the trouser leg and a chunky shoe. */
export function buildBuddyLeg(): BuddyPiece {
  return piece([
    { size: [0.23, 0.42, 0.23], color: BUDDY_COLORS.pants, position: [0, -0.21, 0] },
    { size: [0.33, 0.12, 0.26], color: BUDDY_COLORS.shoe, position: [0.05, -0.46, 0] },
    { size: [0.34, 0.03, 0.27], color: BUDDY_COLORS.sole, position: [0.05, -0.545, 0] },
  ]);
}
