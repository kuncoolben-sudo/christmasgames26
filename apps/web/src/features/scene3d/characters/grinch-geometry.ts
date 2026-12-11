import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { mergeParts, type Part } from '../core/geometry';

/**
 * The Grinch, built from primitives (docs/ARCHITECTURE.md §9: procedural stand-in art until the modelled assets of Phase
 * 5). An ORIGINAL design in the spirit of the story — a lanky, mossy-green grump with narrow yellow eyes, a crooked grin
 * and Santa's stolen hat on his head — not a copy of any film model. Faces +z, stands on y = 0, about 4.2 units tall with
 * the hat; the pieces that move on their own (body, head, two arms) are separate geometries.
 */

export const GRINCH_COLORS = {
  fur: '#74b53a',
  furDark: '#4e8a28',
  belly: '#c3df72',
  eye: '#ffe34d',
  pupil: '#1a0f24',
  brow: '#2f5a1a',
  mouth: '#3b0f22',
  tooth: '#fff8e6',
  hat: '#d3122f',
  fluff: '#ffffff',
} as const;

/** Where the moving pieces hang, in the Grinch's own space. */
export const GRINCH_RIG = {
  headY: 2.75,
  shoulderX: 0.86,
  shoulderY: 2.15,
  /** Height of the top of the hat, for placing labels and damage numbers. */
  topY: 4.2,
  /** The middle of the chest: where the baubles hit. */
  chestY: 1.9,
} as const;

const sphere = (radius: number, w = 14, h = 10) => new SphereGeometry(radius, w, h);

/** Legs, feet, belly and torso — everything that stays together when he sways. */
export function buildGrinchBody(): BufferGeometry {
  const feet: Part[] = [-1, 1].flatMap((side): Part[] => [
    {
      geometry: new CylinderGeometry(0.2, 0.24, 0.7, 10),
      color: GRINCH_COLORS.furDark,
      position: [0.36 * side, 0.45, 0],
    },
    {
      geometry: sphere(0.3, 10, 8),
      color: GRINCH_COLORS.fur,
      position: [0.36 * side, 0.13, 0.15],
      scale: [1, 0.6, 1.55],
    },
  ]);
  return mergeParts([
    ...feet,
    {
      geometry: sphere(0.92, 18, 12),
      color: GRINCH_COLORS.fur,
      position: [0, 1.25, 0.02],
      scale: [1, 1.1, 0.92],
    },
    {
      geometry: sphere(0.7, 16, 10),
      color: GRINCH_COLORS.belly,
      position: [0, 1.15, 0.32],
      scale: [0.95, 1.1, 0.7],
    },
    {
      geometry: sphere(0.62, 14, 10),
      color: GRINCH_COLORS.fur,
      position: [0, 2.0, 0],
      scale: [1.15, 0.9, 0.9],
    },
  ]);
}

/** The head with its ears, eyes, brows, nose, grin and the stolen hat, around the middle of the head (the origin). */
export function buildGrinchHead(): BufferGeometry {
  const eyes: Part[] = [-1, 1].flatMap((side): Part[] => [
    {
      geometry: sphere(0.16, 10, 8),
      color: GRINCH_COLORS.eye,
      position: [0.25 * side, 0.1, 0.5],
      scale: [1.15, 0.7, 0.6],
    },
    {
      geometry: sphere(0.07, 8, 6),
      color: GRINCH_COLORS.pupil,
      position: [0.25 * side - 0.02 * side, 0.1, 0.58],
      scale: [0.5, 1.2, 0.5],
    },
    {
      geometry: new BoxGeometry(0.42, 0.09, 0.12),
      color: GRINCH_COLORS.brow,
      position: [0.26 * side, 0.3, 0.52],
      // Slanting down towards the nose: a scowl.
      rotation: [0, 0, -0.45 * side],
    },
    {
      geometry: new ConeGeometry(0.15, 0.6, 8),
      color: GRINCH_COLORS.furDark,
      position: [0.62 * side, 0.18, -0.02],
      rotation: [0, 0, -1.05 * side],
    },
  ]);
  const teeth: Part[] = [-0.2, -0.07, 0.07, 0.2].map((x): Part => ({
    geometry: new BoxGeometry(0.075, 0.1, 0.05),
    color: GRINCH_COLORS.tooth,
    position: [x, -0.18 - 0.04 * Math.cos(x * 4), 0.55],
  }));
  return mergeParts([
    { geometry: sphere(0.66, 18, 12), color: GRINCH_COLORS.fur, scale: [1.06, 1, 0.98] },
    {
      geometry: sphere(0.36, 12, 9),
      color: GRINCH_COLORS.fur,
      position: [0, -0.42, 0.3],
      scale: [0.95, 0.9, 0.85],
    },
    {
      geometry: new ConeGeometry(0.11, 0.42, 8),
      color: GRINCH_COLORS.furDark,
      position: [0, -0.02, 0.74],
      rotation: [Math.PI / 2, 0, 0],
    },
    ...eyes,
    {
      // A wide, lopsided grin.
      geometry: new TorusGeometry(0.3, 0.05, 6, 16, Math.PI),
      color: GRINCH_COLORS.mouth,
      position: [0.03, -0.18, 0.5],
      rotation: [0, 0, Math.PI + 0.12],
    },
    ...teeth,
    // The stolen Santa hat, pushed back, with a fluffy band and bobble.
    {
      geometry: new ConeGeometry(0.58, 1.05, 14),
      color: GRINCH_COLORS.hat,
      position: [0, 0.98, -0.1],
      rotation: [-0.25, 0, 0.1],
    },
    {
      geometry: new TorusGeometry(0.55, 0.13, 8, 20),
      color: GRINCH_COLORS.fluff,
      position: [0, 0.5, 0.0],
      rotation: [Math.PI / 2 - 0.14, 0, 0],
    },
    { geometry: sphere(0.17, 10, 8), color: GRINCH_COLORS.fluff, position: [0.1, 1.5, -0.42] },
  ]);
}

/** One long arm hanging from the shoulder (the origin): the upper arm and a big hand. */
export function buildGrinchArm(): BufferGeometry {
  return mergeParts([
    {
      geometry: new CylinderGeometry(0.15, 0.11, 1.05, 10),
      color: GRINCH_COLORS.fur,
      position: [0, -0.52, 0],
    },
    {
      geometry: sphere(0.23, 10, 8),
      color: GRINCH_COLORS.furDark,
      position: [0, -1.12, 0],
      scale: [1, 1.15, 0.8],
    },
  ]);
}
