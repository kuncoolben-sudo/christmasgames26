import { useEffect, useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import { Cave, Mountain } from '../scenery/Mountain';
import { mountainFace, MOUNTAIN_SIDES } from '../scenery/mountain-face';
import { Pines, type PineSpot } from '../scenery/Pines';
import { buildPresentsPile } from '../scenery/presents';
import { seeded } from '../scenery/random';
import { Sky } from '../scenery/Sky';
import { Snowfall } from '../scenery/Snowfall';
import { GRINCH_SPOT } from './arena-layout';

/** The Grinch's mountain rises behind him; his cave is cut into its left side, at the foot. */
const MOUNTAIN = { x: 0, z: -13.5, baseY: -0.7, radius: 5.6, height: 8.2 } as const;
const CAVE = mountainFace(MOUNTAIN, MOUNTAIN_SIDES - 1, 0.35);

function forest(): PineSpot[] {
  const random = seeded(31);
  const spots: PineSpot[] = [];
  // Two groves, one on each side of the arena, in loose rows from the front to the back.
  for (const side of [-1, 1]) {
    for (let row = 0; row < 7; row += 1) {
      const z = 1.2 - row * 3.2;
      for (let i = 0; i < 3; i += 1) {
        spots.push({
          x: side * (9 + i * 3.1 + random() * 1.8),
          z: z + (random() - 0.5) * 2,
          scale: 0.9 + random() * 0.6 + row * 0.05,
        });
      }
    }
  }
  // A few small ones framing the front corners.
  spots.push({ x: -8.2, z: 3.2, scale: 0.7 }, { x: 8.4, z: 3.6, scale: 0.75 });
  return spots;
}

/**
 * Where the battle is fought: a ring of trampled snow, the Grinch's stage in front of his cave, the heap of stolen
 * presents, a forest on each side and the snow coming down.
 */
export function ArenaBackdrop({ animate }: { animate: boolean }) {
  const kit = useToonKit();
  const pines = useMemo(() => forest(), []);
  const presents = useMemo(() => buildPresentsPile(), []);
  useEffect(() => () => presents.dispose(), [presents]);
  return (
    <group>
      <Sky moon={[-13, 17, -34]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.62, 0]} material={kit.toon('#e6eefa')}>
        <circleGeometry args={[90, 40]} />
      </mesh>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[GRINCH_SPOT[0], -0.58, GRINCH_SPOT[2] + 2.6]}
        material={kit.toon('#cfe2f6')}
      >
        <circleGeometry args={[8.6, 48]} />
      </mesh>
      <mesh position={[GRINCH_SPOT[0], -0.28, GRINCH_SPOT[2]]} material={kit.toon('#dbe9f8')}>
        <cylinderGeometry args={[2.1, 2.4, 0.6, 24]} />
      </mesh>
      <mesh position={[GRINCH_SPOT[0], -0.28, GRINCH_SPOT[2]]} material={kit.outline(0.05)}>
        <cylinderGeometry args={[2.1, 2.4, 0.6, 24]} />
      </mesh>
      <Mountain {...MOUNTAIN} />
      <Cave position={CAVE.position} turn={CAVE.turn} lean={CAVE.lean} width={1.5} />
      <mesh
        geometry={presents}
        material={kit.vertex()}
        position={[-4.5, -0.25, GRINCH_SPOT[2] - 1.3]}
        scale={1.25}
      />
      <Pines spots={pines} />
      <Snowfall
        animate={animate}
        count={170}
        size={0.2}
        area={{ width: 30, depth: 24, centerZ: -4, top: 12, bottom: -0.5 }}
      />
    </group>
  );
}
