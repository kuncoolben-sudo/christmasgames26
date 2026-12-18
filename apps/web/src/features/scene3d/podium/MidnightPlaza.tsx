import { useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import { MIDNIGHT } from '../scenery/block-town';
import { BlockTown } from '../scenery/BlockTown';
import { ClockTower } from '../scenery/ClockTower';
import { TOWN_GROUND_Y } from '../scenery/paving';
import { Sky } from '../scenery/Sky';
import { PLAZA_TOWER, plazaPaving, plazaTownBlocks } from './midnight-plaza';
import { SkyFireworks } from './SkyFireworks';

/**
 * Game 2's podium backdrop: the town plaza just after midnight. The clock runs again and its face is lit at 00:00, the
 * town's windows glow, and the fireworks Gloomy swallowed burst over the roofs at last.
 */
export function MidnightPlaza({ animate }: { animate: boolean }) {
  const kit = useToonKit();
  const paving = useMemo(() => plazaPaving(), []);
  const town = useMemo(() => plazaTownBlocks(), []);
  return (
    <group>
      <Sky moon={[-13, 16, -34]} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, TOWN_GROUND_Y, 0]}
        material={kit.toon('#3d6b55')}
      >
        <circleGeometry args={[90, 40]} />
      </mesh>
      <BlockTown blocks={paving} />
      <ClockTower
        position={PLAZA_TOWER.position}
        scale={PLAZA_TOWER.scale}
        minutes={MIDNIGHT}
        lit
      />
      <BlockTown blocks={town} />
      <SkyFireworks animate={animate} />
    </group>
  );
}
