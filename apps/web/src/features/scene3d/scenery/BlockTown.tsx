import { useEffect, useMemo } from 'react';
import { mergeBlockOutline, mergeBlocks, type Block } from '../core/blocks';
import { useToonKit } from '../core/toon-kit';

/** The outline width of the town's blocks: a little wider than the characters', the town is further away. */
const OUTLINE = 0.045;

/**
 * Any number of blocks (houses, trees, lamp posts, a whole town) as TWO meshes: the blocks in their colours, merged, and
 * their outline. `blocks` should keep its identity between renders (make it with `useMemo`): a new list rebuilds the town.
 */
export function BlockTown({
  blocks,
  outline = OUTLINE,
}: {
  blocks: readonly Block[];
  outline?: number;
}) {
  const kit = useToonKit();
  const solid = useMemo(() => (blocks.length > 0 ? mergeBlocks(blocks) : null), [blocks]);
  const shell = useMemo(
    () => (blocks.length > 0 && outline > 0 ? mergeBlockOutline(blocks, outline) : null),
    [blocks, outline],
  );
  useEffect(
    () => () => {
      solid?.dispose();
      shell?.dispose();
    },
    [solid, shell],
  );
  if (!solid) return null;
  return (
    <group>
      <mesh geometry={solid} material={kit.vertex()} />
      {shell ? <mesh geometry={shell} material={kit.outline(0)} /> : null}
    </group>
  );
}
