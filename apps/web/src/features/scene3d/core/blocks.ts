import { BoxGeometry, type BufferGeometry } from 'three';
import { mergeParts, type Vec3 } from './geometry';

/**
 * Blocky models (game 2, docs/GDD_NEW_YEAR.md §6): everything in the New Year town is made of boxes. A model is a list of
 * blocks; `mergeBlocks` turns it into ONE vertex-coloured geometry (one draw call), and `mergeBlockOutline` into the shell
 * that draws its cartoon outline.
 */
export interface Block {
  /** Width (x), height (y) and depth (z) in world units. */
  size: Vec3;
  /** CSS colour, painted into the block's vertices. */
  color: string;
  /** Where the middle of the block is. */
  position?: Vec3;
  /** Euler angles (XYZ order) in radians. */
  rotation?: Vec3;
  /** A small detail painted on a bigger block (an eye, a window): it gets no outline of its own. */
  detail?: boolean;
}

function boxes(blocks: readonly Block[], grow: number) {
  return blocks.map((block) => ({
    geometry: new BoxGeometry(
      block.size[0] + grow * 2,
      block.size[1] + grow * 2,
      block.size[2] + grow * 2,
    ),
    color: block.color,
    position: block.position,
    rotation: block.rotation,
  }));
}

/** The blocks as one merged geometry painted with their colours. */
export function mergeBlocks(blocks: readonly Block[]): BufferGeometry {
  return mergeParts(boxes(blocks, 0));
}

/**
 * The outline shell of a blocky model: every block grown by `width` on each side, merged. Drawn inside out with no offset
 * (`ToonKit.outline(0)`), it shows a line `width` wide around the silhouette.
 *
 * The usual outline pushes each vertex out along its normal, which tears a box apart at its edges (a box's faces do not
 * share vertices), so blocks get a grown copy of themselves instead.
 */
export function mergeBlockOutline(blocks: readonly Block[], width: number): BufferGeometry {
  return mergeParts(
    boxes(
      blocks.filter((block) => !block.detail),
      width,
    ),
  );
}

/** The same blocks marked as details (no outline). */
export function details(blocks: readonly Block[]): Block[] {
  return blocks.map((block) => ({ ...block, detail: true }));
}

/** A block moved by `offset`: for building a model out of pieces placed in their own frame. */
export function shifted(block: Block, offset: Vec3): Block {
  const [x, y, z] = block.position ?? [0, 0, 0];
  return { ...block, position: [x + offset[0], y + offset[1], z + offset[2]] };
}

/** The same blocks on both sides of the model: `make(side)` with side −1 and +1 (z is the side axis). */
export function mirrored(make: (side: -1 | 1) => Block[]): Block[] {
  return [...make(-1), ...make(1)];
}
