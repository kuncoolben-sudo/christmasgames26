import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { mergeParts, type Part } from '../../core/geometry';

/**
 * The village, built from primitives (docs/ARCHITECTURE.md §9): little snow-capped houses with chimneys and wreaths, lamp
 * posts and snowmen. The glowing window panes are not part of the houses: they are separate, so the ending can switch
 * them on one by one.
 */

export interface HousePalette {
  wall: string;
  roof: string;
  door: string;
}

export const HOUSE_PALETTES: readonly HousePalette[] = [
  { wall: '#f6e3c4', roof: '#b3361f', door: '#2f6fe0' },
  { wall: '#ffd0d4', roof: '#2f6a8f', door: '#d3122f' },
  { wall: '#cfe6f8', roof: '#8d3fd1', door: '#f08a1c' },
  { wall: '#f8f0b0', roof: '#a1472f', door: '#1a8f46' },
];

export const HOUSE = {
  width: 3.4,
  depth: 2.8,
  wallHeight: 2.3,
  /** Roof apex height above the ground. */
  topY: 2.3 + 1.5,
  /** Where the two window panes sit on the front wall, relative to the house's centre. */
  panes: [
    { x: -1.0, y: 1.4, z: 1.44 },
    { x: 1.0, y: 1.4, z: 1.44 },
  ],
  paneSize: [0.66, 0.78] as const,
} as const;

const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);

/** A prism along x with its apex up: the shape of a gable roof or its snow. */
function gable(radius: number, length: number, rise: number, apexY: number): Part {
  // A 3-sided cylinder turned on its side is a triangular prism; flattening it sets the pitch.
  return {
    geometry: new CylinderGeometry(radius, radius, length, 3),
    color: '#ffffff',
    rotation: [-Math.PI / 2, 0, Math.PI / 2],
    scale: [1, 1, rise],
    position: [0, apexY - radius * rise, 0],
  };
}

/** One house, standing on y = 0, facing +z, centred on x/z = 0. */
export function buildHouse(palette: HousePalette): BufferGeometry {
  const { width, depth, wallHeight } = HOUSE;
  const apex = wallHeight + 1.44;
  const roof = gable(1.75, width + 0.5, 0.55, apex);
  const snow = gable(1.02, width + 0.62, 0.55, apex + 0.08);
  return mergeParts([
    {
      geometry: box(width, wallHeight, depth),
      color: palette.wall,
      position: [0, wallHeight / 2, 0],
    },
    { ...roof, color: palette.roof },
    { ...snow, color: '#ffffff' },
    // A snowdrift along the foot of the walls.
    {
      geometry: new SphereGeometry(1, 12, 8),
      color: '#ffffff',
      position: [0, 0.12, 0.1],
      scale: [width * 0.62, 0.3, depth * 0.62],
    },
    // The chimney and its cap of snow.
    { geometry: box(0.52, 1.2, 0.52), color: '#a1472f', position: [0.9, wallHeight + 1.05, -0.35] },
    {
      geometry: box(0.66, 0.14, 0.66),
      color: '#ffffff',
      position: [0.9, wallHeight + 1.69, -0.35],
    },
    // The door, with a gold knob and a green wreath tied with a red bow.
    { geometry: box(0.74, 1.3, 0.1), color: palette.door, position: [0, 0.65, depth / 2 + 0.02] },
    {
      geometry: new SphereGeometry(0.06, 6, 5),
      color: '#ffc61a',
      position: [0.24, 0.62, depth / 2 + 0.1],
    },
    {
      geometry: new TorusGeometry(0.2, 0.065, 6, 14),
      color: '#1a8f46',
      position: [0, 1.0, depth / 2 + 0.1],
    },
    {
      geometry: new SphereGeometry(0.075, 6, 5),
      color: '#d3122f',
      position: [0, 0.8, depth / 2 + 0.15],
    },
    // The two window frames; the glowing panes go inside them.
    ...HOUSE.panes.map((pane): Part => ({
      geometry: box(HOUSE.paneSize[0] + 0.2, HOUSE.paneSize[1] + 0.2, 0.08),
      color: '#ffffff',
      position: [pane.x, pane.y, depth / 2 + 0.02],
    })),
  ]);
}

/** A street lamp, standing on y = 0, about 3.4 high, with its lantern lit. */
export function buildLampPost(): BufferGeometry {
  return mergeParts([
    { geometry: new CylinderGeometry(0.09, 0.14, 3.0, 8), color: '#2a2f45', position: [0, 1.5, 0] },
    {
      geometry: new CylinderGeometry(0.22, 0.22, 0.12, 8),
      color: '#2a2f45',
      position: [0, 0.06, 0],
    },
    { geometry: new ConeGeometry(0.34, 0.28, 8), color: '#2a2f45', position: [0, 3.58, 0] },
    { geometry: new SphereGeometry(0.26, 10, 8), color: '#fff2b0', position: [0, 3.25, 0] },
    {
      geometry: new SphereGeometry(0.3, 10, 6),
      color: '#ffffff',
      position: [0, 0.02, 0],
      scale: [1.4, 0.25, 1.4],
    },
  ]);
}

/** A friendly snowman with a scarf, a hat and a carrot nose, about 2.6 high. */
export function buildSnowman(): BufferGeometry {
  return mergeParts([
    { geometry: new SphereGeometry(0.85, 14, 10), color: '#ffffff', position: [0, 0.78, 0] },
    { geometry: new SphereGeometry(0.62, 14, 10), color: '#ffffff', position: [0, 1.7, 0] },
    { geometry: new SphereGeometry(0.46, 14, 10), color: '#ffffff', position: [0, 2.42, 0] },
    {
      geometry: new ConeGeometry(0.07, 0.4, 6),
      color: '#ff8a1c',
      position: [0, 2.4, 0.62],
      rotation: [Math.PI / 2, 0, 0],
    },
    ...[-1, 1].map((side): Part => ({
      geometry: new SphereGeometry(0.055, 6, 5),
      color: '#1b1b24',
      position: [0.17 * side, 2.53, 0.4],
    })),
    ...[0, 1, 2].map((i): Part => ({
      geometry: new SphereGeometry(0.06, 6, 5),
      color: '#1b1b24',
      position: [0, 1.95 - i * 0.28, 0.58],
    })),
    {
      geometry: new CylinderGeometry(0.34, 0.34, 0.5, 10),
      color: '#1b1b24',
      position: [0, 2.95, 0],
    },
    {
      geometry: new CylinderGeometry(0.52, 0.52, 0.06, 12),
      color: '#1b1b24',
      position: [0, 2.72, 0],
    },
    {
      geometry: new TorusGeometry(0.46, 0.1, 6, 14),
      color: '#d3122f',
      position: [0, 2.08, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
  ]);
}

export interface HouseSpot {
  x: number;
  z: number;
  /** Turn about y (0 = the door faces the camera). */
  yaw: number;
  palette: number;
  scale: number;
}

/** The houses, round the square: further houses sit further back. */
export const HOUSE_SPOTS: readonly HouseSpot[] = [
  { x: -12.5, z: -3.5, yaw: 0.4, palette: 0, scale: 1 },
  { x: -7.2, z: -8.2, yaw: 0.12, palette: 1, scale: 1.05 },
  { x: -0.5, z: -11.4, yaw: 0, palette: 2, scale: 1.15 },
  { x: 6.3, z: -8.6, yaw: -0.14, palette: 3, scale: 1.05 },
  { x: 11.6, z: -3.2, yaw: -0.42, palette: 1, scale: 1 },
  { x: -17.5, z: -10, yaw: 0.3, palette: 3, scale: 1.1 },
  { x: 16.5, z: -10.5, yaw: -0.25, palette: 0, scale: 1.1 },
];

/** Lamp posts along the front of the square, and snowmen in the corners. */
export const LAMP_SPOTS: readonly (readonly [number, number])[] = [
  [-8.5, 3.2],
  [21.5, 4.5],
  [-3.4, -6.4],
  [4.2, -6.2],
];
export const SNOWMAN_SPOTS: readonly { x: number; z: number; yaw: number; scale: number }[] = [
  { x: -10.5, z: 1.4, yaw: 0.5, scale: 0.9 },
  { x: -5.5, z: 2, yaw: -0.4, scale: 1 },
];

export interface PanePlace {
  /** Which house the pane belongs to (the lights switch on house by house). */
  house: number;
  position: readonly [number, number, number];
  yaw: number;
}

/** Where every glowing pane is in the world, from the houses' own places. */
export function panePlaces(spots: readonly HouseSpot[] = HOUSE_SPOTS): PanePlace[] {
  return spots.flatMap((spot, house) =>
    HOUSE.panes.map((pane) => {
      const cos = Math.cos(spot.yaw);
      const sin = Math.sin(spot.yaw);
      const x = pane.x * spot.scale;
      const z = (pane.z + 0.045) * spot.scale;
      return {
        house,
        position: [
          spot.x + x * cos + z * sin,
          pane.y * spot.scale,
          spot.z - x * sin + z * cos,
        ] as const,
        yaw: spot.yaw,
      };
    }),
  );
}
