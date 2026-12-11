import { useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import { Pines, type PineSpot } from '../scenery/Pines';
import { seeded } from '../scenery/random';
import { Snowfall } from '../scenery/Snowfall';
import { LightString } from './LightString';
import { LANE_SPACING, laneY, laneZ } from './track-layout';

/** The snowy hillside rises behind the highest lane at this angle. */
const SLOPE = (27 * Math.PI) / 180;
const SLOPE_START = { y: laneY(0), z: laneZ(0) - LANE_SPACING / 2 - 0.05 } as const;
const SLOPE_LENGTH = 70;
/** Thick enough that the face of the hillside reaches the ground in front of it: a wall behind the top lane. */
const SLOPE_THICKNESS = 10;
const GROUND_Y = -0.62;

/** Height of the hillside at a depth `z` (behind the track `z` is smaller). */
function slopeY(z: number): number {
  return SLOPE_START.y + Math.max(0, SLOPE_START.z - z) * Math.tan(SLOPE);
}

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
  const slope = {
    position: [
      0,
      SLOPE_START.y +
        (Math.sin(SLOPE) * SLOPE_LENGTH) / 2 -
        (Math.cos(SLOPE) * SLOPE_THICKNESS) / 2,
      SLOPE_START.z -
        (Math.cos(SLOPE) * SLOPE_LENGTH) / 2 -
        (Math.sin(SLOPE) * SLOPE_THICKNESS) / 2,
    ] as const,
  };
  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, GROUND_Y, 0]}
        material={kit.toon('#e6eefa')}
      >
        <circleGeometry args={[80, 40]} />
      </mesh>
      <mesh position={[...slope.position]} rotation={[SLOPE, 0, 0]} material={kit.toon('#dfeaf9')}>
        <boxGeometry args={[110, SLOPE_THICKNESS, SLOPE_LENGTH]} />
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
