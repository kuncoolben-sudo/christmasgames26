import { useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import { Pines, type PineSpot } from '../scenery/Pines';
import { seeded } from '../scenery/random';
import { Snowfall } from '../scenery/Snowfall';
import { GROUND_Y, hillsideBox, slopeY } from './hillside';
import { LightString } from './LightString';

/** Pines in loose rows up the hillside — jittered, so the forest does not look like a grid. */
function forest(): PineSpot[] {
  const random = seeded(7);
  const spots: PineSpot[] = [];
  const rows = [-7.3, -9.4, -12, -15.2, -19, -23.5, -29];
  rows.forEach((z, row) => {
    const step = 2.6 + row * 0.55;
    for (let x = -34 + (row % 2) * step * 0.5; x < 34; x += step) {
      const jitterX = (random() - 0.5) * step * 0.7;
      const jitterZ = (random() - 0.5) * 1.6;
      const depth = z + jitterZ;
      spots.push({
        x: x + jitterX,
        z: depth,
        y: slopeY(depth) - 0.05,
        scale: 0.85 + row * 0.1 + random() * 0.35,
      });
    }
  });
  return spots;
}

/** The ground, the hillside behind the lanes with its forest, and the falling snow. */
export function RaceBackdrop({ animate }: { animate: boolean }) {
  const kit = useToonKit();
  const pines = useMemo(() => forest(), []);
  const slope = hillsideBox();
  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, GROUND_Y, 0]}
        material={kit.toon('#e6eefa')}
      >
        <circleGeometry args={[80, 40]} />
      </mesh>
      <mesh
        position={[...slope.position]}
        rotation={[slope.tilt, 0, 0]}
        material={kit.toon('#dfeaf9')}
      >
        <boxGeometry args={[...slope.size]} />
      </mesh>
      <LightString />
      <Pines spots={pines} />
      <Snowfall
        animate={animate}
        count={200}
        size={0.2}
        area={{ width: 44, depth: 30, centerZ: 0, top: 15, bottom: -0.5 }}
      />
    </group>
  );
}
