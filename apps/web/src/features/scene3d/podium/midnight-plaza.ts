import type { Block } from '../core/blocks';
import type { Vec3 } from '../core/geometry';
import {
  houseBlocks,
  lampBlocks,
  townRows,
  treeBlocks,
  type HouseSpot,
  type TreeSpot,
} from '../scenery/block-town';
import { pavingBlocks, TOWN_GROUND_Y, type PavedArea } from '../scenery/paving';
import { seeded } from '../scenery/random';
import { BURST_POINTS, burstSpark, type Burst, type SparkState } from '../story/props/sparks';

/**
 * Game 2's podium (docs/GDD_NEW_YEAR.md §5): the town plaza just after midnight, as plain data — the paving the steps stand
 * on, the town behind, the clock tower lit at 00:00, and a loop of fireworks over the roofs (Gloomy has let them go).
 */

/** The paved plaza: its top is level with the foot of the steps and the teams beside them (y = 0). */
export const PLAZA: PavedArea = { minX: -22, maxX: 22, minZ: -8.5, maxZ: 20, top: 0 };
/**
 * The clock tower stands behind the plaza on the left, where the picture is clear (the ranking list covers the right):
 * a tower of `CLOCK_TOWER`'s size, scaled.
 */
export const PLAZA_TOWER: { position: Vec3; scale: number } = {
  position: [-11, TOWN_GROUND_Y, -12],
  scale: 0.72,
};

/** The plaza's paving. */
export function plazaPaving(): Block[] {
  return pavingBlocks(PLAZA);
}

function clearOfTower(spot: HouseSpot): boolean {
  const [w, , d] = spot.size;
  const [x, , z] = PLAZA_TOWER.position;
  const reach = 2.4;
  return (
    spot.x + w / 2 < x - reach ||
    spot.x - w / 2 > x + reach ||
    spot.z + d / 2 < z - reach ||
    spot.z - d / 2 > z + reach
  );
}

/** The houses behind the plaza (all facing the class), block trees in front of them and lamp posts along its back edge. */
export function plazaTownBlocks(): Block[] {
  const ground = TOWN_GROUND_Y;
  const houses = townRows(2028, [
    { z: PLAZA.minZ - 3.2, y: ground, from: -40, to: 40 },
    { z: PLAZA.minZ - 8, y: ground, from: -44, to: 44, scale: 1.15 },
    { z: PLAZA.minZ - 14, y: ground, from: -50, to: 50, scale: 1.35 },
  ]).filter(clearOfTower);

  const random = seeded(29);
  const trees: TreeSpot[] = [];
  for (let x = -30; x <= 30; x += 5.5 + random() * 2.5) {
    if (Math.abs(x - PLAZA_TOWER.position[0]) < 3) continue;
    trees.push({
      x,
      z: PLAZA.minZ - 1.1 + (random() - 0.5) * 0.4,
      y: ground,
      scale: 0.85 + random() * 0.3,
      shade: Math.floor(random() * 3),
    });
  }

  const lamps: Block[] = [];
  for (const x of [-16, -6, 6, 16]) lamps.push(...lampBlocks(x, PLAZA.minZ + 0.5, PLAZA.top, 2.6));
  return [...houses.flatMap(houseBlocks), ...trees.flatMap(treeBlocks), ...lamps];
}

/** The fireworks over the town go round in a loop this long. */
export const SKY_LOOP_SECONDS = 7;
const SKY_COLORS = ['#ffd23f', '#ff5fa2', '#4fd8ff', '#b18cff', '#6bff9e', '#fff6d8', '#ff8a3d'];

/** The bursts of one loop, spread over the sky behind the plaza, one after another. */
export function skyBursts(count = 8): Burst[] {
  const random = seeded(2027);
  return Array.from({ length: count }, (_, index) => ({
    x: (random() - 0.5) * 28 - 4,
    y: 6.5 + random() * 2,
    z: -17 - random() * 4,
    start: (SKY_LOOP_SECONDS * index) / count + random() * 0.3,
    color: SKY_COLORS[index % SKY_COLORS.length] ?? '#ffd23f',
    seed: 400 + index,
  }));
}

/**
 * Spark `index` of the sky at `time` — any time, the loop repeats — written into `out`; returns its colour. A burst that
 * starts near the end of the loop is still falling at the start of the next one.
 */
export function skySpark(
  bursts: readonly Burst[],
  index: number,
  time: number,
  out: SparkState,
): string {
  const burst = bursts[Math.floor(index / BURST_POINTS)];
  out.light = 0;
  if (!burst) return '#000000';
  const t = ((time % SKY_LOOP_SECONDS) + SKY_LOOP_SECONDS) % SKY_LOOP_SECONDS;
  const spark = index % BURST_POINTS;
  burstSpark(burst, spark, t, out);
  if (out.light <= 0) burstSpark(burst, spark, t + SKY_LOOP_SECONDS, out);
  return burst.color;
}
