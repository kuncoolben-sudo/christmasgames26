import { useCallback, useMemo, useRef } from 'react';
import { useToonKit } from '../../core/toon-kit';
import { BlockTown } from '../../scenery/BlockTown';
import {
  ClockFace,
  ClockTowerBody,
  type ClockFaceHandle,
  type ClockState,
} from '../../scenery/ClockTower';
import { TOWN_GROUND_Y } from '../../scenery/paving';
import { Sky } from '../../scenery/Sky';
import { useStageFrame } from '../stage/stage-time';
import { squareBlocks, TOWER, townBlocks, WORLD_RADIUS } from './town';

/** The block town of game 2's films, without its clock: the sky, the grass, the square and the houses round it. */
export function NewYearTown() {
  const kit = useToonKit();
  const paving = useMemo(() => squareBlocks(), []);
  const town = useMemo(() => townBlocks(), []);
  return (
    <group>
      <Sky moon={[-17, 17, -42]} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, TOWN_GROUND_Y, 0]}
        material={kit.toon('#3d6b55')}
      >
        <circleGeometry args={[WORLD_RADIUS + 10, 48]} />
      </mesh>
      <BlockTown blocks={paving} />
      <BlockTown blocks={town} />
    </group>
  );
}

/** The clock tower at the back of the square, its hands, glow and frost following the film. */
export function StoryClockTower({ track }: { track: (time: number) => ClockState }) {
  const face = useRef<ClockFaceHandle>(null);
  const apply = useCallback((time: number) => face.current?.set(track(time)), [track]);
  useStageFrame(apply);
  return (
    <group position={[...TOWER.position]} scale={TOWER.scale}>
      <ClockTowerBody />
      <ClockFace ref={face} />
    </group>
  );
}
