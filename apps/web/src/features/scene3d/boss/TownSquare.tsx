import { useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import { FROZEN_AT } from '../scenery/block-town';
import { BlockTown } from '../scenery/BlockTown';
import { ClockTower } from '../scenery/ClockTower';
import { Sky } from '../scenery/Sky';
import {
  poolBlocks,
  SQUARE_GROUND_Y,
  SQUARE_TOWER,
  squarePaving,
  squareTownBlocks,
} from './town-square';

/**
 * Game 2's arena: the town square on New Year's Eve. The teams stand on the paving; Gloomy rains into the pool in the
 * middle, in front of the clock he stopped at one minute to midnight; the town's lit windows crowd round. No fireworks in
 * the sky — he has swallowed them all (`animate` is unused: nothing here moves).
 */
export function TownSquare(_props: { animate: boolean }) {
  const kit = useToonKit();
  const paving = useMemo(() => squarePaving(), []);
  const pool = useMemo(() => poolBlocks(), []);
  const town = useMemo(() => squareTownBlocks(), []);
  return (
    <group>
      <Sky moon={[-13, 17, -34]} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, SQUARE_GROUND_Y, 0]}
        material={kit.toon('#3d6b55')}
      >
        <circleGeometry args={[90, 40]} />
      </mesh>
      <BlockTown blocks={paving} />
      <BlockTown blocks={pool} />
      <ClockTower position={SQUARE_TOWER.position} scale={SQUARE_TOWER.scale} minutes={FROZEN_AT} />
      <BlockTown blocks={town} />
    </group>
  );
}
