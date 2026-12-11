import { useEffect, useMemo, type ReactNode } from 'react';
import { useToonKit } from '../core/toon-kit';
import { buildPresentsPile } from '../scenery/presents';
import { Cave, Mountain } from '../scenery/Mountain';

/** Where the Grinch stands, on the snow in front of his cave: `children` (the Grinch) are placed here. */
const LAIR_GRINCH_SPOT = [12.9, -0.12, 1.6] as const;

const MOUNTAIN = { x: 14.3, z: -2.6, baseY: -0.7, radius: 3.5, height: 6.6 } as const;
const CAVE = { position: [12.55, 0.45, -0.15], turn: -0.45 } as const;
const PRESENTS_SPOT = [11.0, -0.15, 1.2] as const;

/**
 * The Grinch's lair at the end of the track: a craggy, snow-capped mountain with a dark cave glowing green, and the heap
 * of stolen presents in front of it. The Grinch himself comes in as `children` so the race screen can pose him (cheeky
 * while the race runs, beaten or worn out after the battle).
 */
export function Lair({ children }: { children?: ReactNode }) {
  const kit = useToonKit();
  const presents = useMemo(() => buildPresentsPile(), []);
  useEffect(() => () => presents.dispose(), [presents]);
  return (
    <group>
      <Mountain {...MOUNTAIN} />
      <Cave position={CAVE.position} turn={CAVE.turn} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[12.2, -0.1, 1.0]}
        scale={[2.8, 1.6, 1]}
        material={kit.flat('#8cf06a', 0.2)}
      >
        <circleGeometry args={[1, 28]} />
      </mesh>
      <mesh geometry={presents} material={kit.vertex()} position={[...PRESENTS_SPOT]} scale={1.1} />
      <group position={[...LAIR_GRINCH_SPOT]}>{children}</group>
    </group>
  );
}
