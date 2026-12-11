import { useEffect, useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import { Pines, type PineSpot } from '../scenery/Pines';
import { buildPresentsPile } from '../scenery/presents';
import { seeded } from '../scenery/random';
import { Sky } from '../scenery/Sky';
import { Snowfall } from '../scenery/Snowfall';
import { XmasTree } from '../scenery/XmasTree';

/** Where the big tree stands, behind the middle step. */
const TREE_SPOT = [0, 0, -8] as const;

function forest(): PineSpot[] {
  const random = seeded(77);
  const spots: PineSpot[] = [];
  for (const side of [-1, 1]) {
    for (let row = 0; row < 6; row += 1) {
      for (let i = 0; i < 3; i += 1) {
        spots.push({
          x: side * (11.5 + i * 3.2 + random() * 1.6),
          z: -3 - row * 3.4 + (random() - 0.5) * 2,
          scale: 0.9 + random() * 0.6 + row * 0.06,
        });
      }
    }
  }
  // A row of big ones across the back, so the horizon is never bare.
  for (let i = -4; i <= 4; i += 1) {
    spots.push({
      x: i * 4.4 + (random() - 0.5) * 1.4,
      z: -20 + random() * 2,
      scale: 1.5 + random() * 0.5,
    });
  }
  return spots;
}

/**
 * Where Christmas has been put right: snow in the moonlight, the big tree decorated, the presents back under it, a
 * forest around, the snow coming down.
 */
export function PodiumBackdrop({ animate }: { animate: boolean }) {
  const kit = useToonKit();
  const pines = useMemo(() => forest(), []);
  const presents = useMemo(() => buildPresentsPile(), []);
  useEffect(() => () => presents.dispose(), [presents]);
  return (
    <group>
      <Sky moon={[-13, 16, -34]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, 0]} material={kit.toon('#e6eefa')}>
        <circleGeometry args={[90, 40]} />
      </mesh>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.03, -1.5]}
        scale={[1.5, 1, 1]}
        material={kit.toon('#cfe2f6')}
      >
        <circleGeometry args={[8.5, 48]} />
      </mesh>
      <XmasTree position={TREE_SPOT} scale={0.82} />
      <mesh geometry={presents} material={kit.vertex()} position={[4.6, 0, -7.2]} scale={1.15} />
      <mesh
        geometry={presents}
        material={kit.vertex()}
        position={[-4.9, 0, -7.9]}
        scale={0.95}
        rotation={[0, 0.8, 0]}
      />
      <Pines spots={pines} />
      <Snowfall
        animate={animate}
        count={150}
        size={0.2}
        area={{ width: 34, depth: 24, centerZ: -4, top: 12, bottom: 0 }}
      />
    </group>
  );
}
