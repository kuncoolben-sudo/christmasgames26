import type { BufferGeometry } from 'three';
import { mergeBlocks, mirrored, type Block } from '../core/blocks';
import type { Vec3 } from '../core/geometry';
import { seeded } from '../scenery/random';

/**
 * Gloomy, the villain and boss of game 2 (docs/GDD_NEW_YEAR.md §2): a grumpy rain cloud made of grey blocks. Every right
 * answer knocks blocks off him, so his size shows his strength; what is left at the end is his small core, with his face.
 * Procedural stand-in art (docs/ARCHITECTURE.md §9).
 *
 * In his own space the middle of the cloud is the origin and he faces +z (the class), like the Grinch.
 */
export const GLOOMY_COLORS = {
  greys: ['#aab4c8', '#9aa5bb', '#8b96ad', '#b9c2d4'],
  eye: '#1b1230',
  glint: '#ffffff',
  brow: '#39415a',
  mouth: '#2a2f45',
  tongue: '#e0566b',
  cheek: '#ff9fb2',
  tear: '#7fd0ff',
  drop: '#8fd3ff',
} as const;

/** Where he floats and how big he is. */
export const GLOOMY_RIG = {
  /** Height of the middle of the cloud above the ground. */
  floatY: 2.6,
  /** The top of the highest puff, from the middle of the cloud. */
  top: 1.45,
  /** The bottom of the cloud, from its middle: the rain falls from here. */
  bottom: -0.85,
  /** The face sits on this plane, in front of the cloud's front blocks. */
  faceZ: 0.72,
  /** Half the width of the whole cloud. */
  halfWidth: 2.0,
} as const;

/** One block of the cloud. */
export interface CloudBlock {
  position: Vec3;
  /** Edge length. */
  size: number;
  color: string;
  /** Part of the core he keeps when his strength is gone (the face sits on it). */
  core: boolean;
}

const CELL = 0.42;

interface Puff {
  center: Vec3;
  radii: Vec3;
}

/** The cloud's shape: a wide body and three puffs on top. */
const PUFFS: readonly Puff[] = [
  { center: [0, 0, 0], radii: [1.8, 0.78, 0.9] },
  { center: [-0.8, 0.5, 0], radii: [0.8, 0.75, 0.78] },
  { center: [0.35, 0.72, 0], radii: [0.88, 0.8, 0.8] },
  { center: [1.2, 0.36, 0], radii: [0.62, 0.6, 0.66] },
];

const inside = (point: Vec3, puff: Puff) =>
  ((point[0] - puff.center[0]) / puff.radii[0]) ** 2 +
    ((point[1] - puff.center[1]) / puff.radii[1]) ** 2 +
    ((point[2] - puff.center[2]) / puff.radii[2]) ** 2 <=
  1;

/** The core he keeps: the blocks behind his face. */
const CORE: Puff = { center: [0, 0.02, 0.1], radii: [0.95, 0.62, 1.2] };

/**
 * The cloud's blocks, in the order they are knocked off: the outermost first (with a little randomness, so he does not
 * peel like an onion), the core last. Always the same cloud.
 */
export function cloudBlocks(): CloudBlock[] {
  const random = seeded(4242);
  const blocks: (CloudBlock & { rank: number })[] = [];
  for (let ix = -5; ix <= 5; ix += 1) {
    for (let iy = -2; iy <= 4; iy += 1) {
      // Three layers deep: a deeper cloud would stick out around his face like a box.
      for (let iz = -1; iz <= 1; iz += 1) {
        const cell: Vec3 = [ix * CELL, iy * CELL, iz * CELL];
        if (!PUFFS.some((puff) => inside(cell, puff))) continue;
        const core = inside(cell, CORE);
        const jitter: Vec3 = [
          (random() - 0.5) * 0.06,
          (random() - 0.5) * 0.06,
          (random() - 0.5) * 0.06,
        ];
        const distance = Math.hypot(cell[0] / 1.8, (cell[1] - 0.2) / 1.1, cell[2] / 0.9);
        blocks.push({
          position: [cell[0] + jitter[0], cell[1] + jitter[1], cell[2] + jitter[2]],
          size: CELL * (1.04 + random() * 0.16),
          color:
            GLOOMY_COLORS.greys[Math.floor(random() * GLOOMY_COLORS.greys.length)] ?? '#9aa5bb',
          core,
          rank: core ? 100 + distance : -distance + random() * 0.45,
        });
      }
    }
  }
  return blocks
    .sort((a, b) => a.rank - b.rank)
    .map(({ position, size, color, core }) => ({ position, size, color, core }));
}

/** What his face can show. */
export const GLOOMY_MOODS = ['grumpy', 'gulp', 'hit', 'dizzy', 'sad', 'happy'] as const;
export type GloomyMood = (typeof GLOOMY_MOODS)[number];

const Z = GLOOMY_RIG.faceZ;
const THIN = 0.05;

/** A flat feature on the face: a block lying on the face plane, turned by `turn` in that plane. */
const feature = (
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  turn = 0,
): Block => ({
  size: [width, height, THIN],
  color,
  position: [x, y, Z],
  rotation: [0, 0, turn],
});

/** Round-ish open eyes with a glint. */
const openEyes = (): Block[] =>
  mirrored((side) => [
    feature(0.34 * side, 0.12, 0.16, 0.24, GLOOMY_COLORS.eye),
    {
      ...feature(0.34 * side + 0.035, 0.18, 0.06, 0.07, GLOOMY_COLORS.glint),
      position: [0.34 * side + 0.035, 0.18, Z + 0.02],
    },
  ]);

/** A mouth bent down at the corners (`bend` < 0) or up (`bend` > 0). */
const mouth = (bend: number, width = 0.36): Block[] => [
  feature(0, -0.3, width * 0.55, 0.08, GLOOMY_COLORS.mouth),
  ...mirrored((side) => [
    feature(
      width * 0.42 * side,
      -0.3 + bend,
      width * 0.32,
      0.08,
      GLOOMY_COLORS.mouth,
      side * bend * 2.2,
    ),
  ]),
];

/** "> <": eyes squeezed shut. */
const squeezed = (): Block[] =>
  mirrored((side) => [
    feature(0.34 * side, 0.16, 0.2, 0.06, GLOOMY_COLORS.eye, side * 0.5),
    feature(0.34 * side, 0.07, 0.2, 0.06, GLOOMY_COLORS.eye, -side * 0.5),
  ]);

/** "x x": seeing stars. */
const crosses = (): Block[] =>
  mirrored((side) => [
    feature(0.34 * side, 0.12, 0.24, 0.06, GLOOMY_COLORS.eye, Math.PI / 4),
    feature(0.34 * side, 0.12, 0.24, 0.06, GLOOMY_COLORS.eye, -Math.PI / 4),
  ]);

const FACES: Record<GloomyMood, () => Block[]> = {
  // Brows down towards the middle, a frown.
  grumpy: () => [
    ...openEyes(),
    ...mirrored((side) => [feature(0.32 * side, 0.36, 0.3, 0.07, GLOOMY_COLORS.brow, side * 0.38)]),
    ...mouth(-0.06),
  ],
  // Cheeks puffed, mouth a big round O: swallowing the fireworks.
  gulp: () => [
    ...openEyes(),
    ...mirrored((side) => [
      feature(0.32 * side, 0.38, 0.26, 0.07, GLOOMY_COLORS.brow, -side * 0.12),
    ]),
    feature(0, -0.3, 0.3, 0.26, GLOOMY_COLORS.mouth),
    { ...feature(0, -0.36, 0.18, 0.08, GLOOMY_COLORS.tongue), position: [0, -0.36, Z + 0.02] },
  ],
  hit: () => [...squeezed(), feature(0, -0.3, 0.2, 0.16, GLOOMY_COLORS.mouth)],
  dizzy: () => [...crosses(), ...mouth(-0.04, 0.3)],
  // Brows up in the middle, a frown and a tear.
  sad: () => [
    ...openEyes(),
    ...mirrored((side) => [
      feature(0.32 * side, 0.38, 0.26, 0.07, GLOOMY_COLORS.brow, -side * 0.3),
    ]),
    ...mouth(-0.06, 0.3),
    feature(0.42, -0.06, 0.08, 0.14, GLOOMY_COLORS.tear),
  ],
  // A big smile and rosy cheeks: friends at last.
  happy: () => [
    ...openEyes(),
    ...mirrored((side) => [feature(0.32 * side, 0.4, 0.26, 0.06, GLOOMY_COLORS.brow)]),
    ...mouth(0.07, 0.42),
    ...mirrored((side) => [feature(0.6 * side, -0.14, 0.18, 0.1, GLOOMY_COLORS.cheek)]),
  ],
};

/** One merged geometry per mood: the face shows the one he feels. */
export function buildGloomyFace(mood: GloomyMood): BufferGeometry {
  return mergeBlocks(FACES[mood]());
}
