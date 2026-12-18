import { useMemo } from 'react';
import type { Block } from '../core/blocks';
import { useToonKit } from '../core/toon-kit';
import {
  houseBlocks,
  lampBlocks,
  townRows,
  treeBlocks,
  type TreeSpot,
} from '../scenery/block-town';
import { BlockTown } from '../scenery/BlockTown';
import { seeded } from '../scenery/random';
import { Sky } from '../scenery/Sky';
import { GROUND_Y, hillsideBox, slopeY } from './hillside';
import { LightString } from './LightString';
import { LANE_SPACING, laneZ, TRACK_FINISH_X, TRACK_START_X } from './track-layout';

/** The town climbs the hillside in rows; each row's depth (z). The nearest row stays left of the clock tower. */
const ROWS = [
  { z: -8.2, from: -34, to: 9.5, scale: 0.9 },
  { z: -11.4, from: -36, to: 34, scale: 1 },
  { z: -15, from: -38, to: 36, scale: 1.1 },
  { z: -19.4, from: -40, to: 38, scale: 1.2 },
  { z: -25, from: -44, to: 42, scale: 1.35 },
] as const;

/** The block town on the hillside behind the track, block trees between the houses, lamp posts along the front. */
function townBlocks(): Block[] {
  const houses = townRows(
    2026,
    ROWS.map((row) => ({ ...row, y: slopeY(row.z), footing: 1.6 * row.scale })),
  ).map((spot) => ({ ...spot, y: slopeY(spot.z) }));
  const random = seeded(17);
  const trees: TreeSpot[] = [];
  for (const row of ROWS) {
    for (let x = row.from; x < row.to; x += 4.2 + random() * 3) {
      const z = row.z + 1.6 + random() * 0.6;
      trees.push({
        x,
        z,
        y: slopeY(z) - 0.1,
        scale: 0.75 + random() * 0.4,
        shade: Math.floor(random() * 3),
      });
    }
  }
  // Lamp posts along the top of the wall behind the highest lane, where they hide no runner.
  const back = laneZ(0) - LANE_SPACING * 0.5 - 0.45;
  const lamps: Block[] = [];
  for (let x = TRACK_START_X - 2.2; x <= TRACK_FINISH_X + 1; x += 4.4) {
    lamps.push(...lampBlocks(x, back, slopeY(back) - 0.05, 1.9));
  }
  return [...houses.flatMap(houseBlocks), ...trees.flatMap(treeBlocks), ...lamps];
}

/**
 * Game 2's race backdrop: a night on New Year's Eve. The block town climbs the hillside behind the ten lanes, its windows
 * lit; a string of party lights runs along the top of the wall, and the stars are out. No snow, no fireworks: Gloomy has
 * swallowed them all (they come back at the end).
 */
export function TownBackdrop() {
  const kit = useToonKit();
  const blocks = useMemo(() => townBlocks(), []);
  const slope = hillsideBox();
  return (
    <group>
      <Sky moon={[-15, 15, -34]} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, GROUND_Y, 0]}
        material={kit.toon('#3d6b55')}
      >
        <circleGeometry args={[80, 40]} />
      </mesh>
      <mesh
        position={[...slope.position]}
        rotation={[slope.tilt, 0, 0]}
        material={kit.toon('#467a5e')}
      >
        <boxGeometry args={[...slope.size]} />
      </mesh>
      <LightString />
      <BlockTown blocks={blocks} />
    </group>
  );
}
