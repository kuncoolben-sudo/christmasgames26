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
 * Santa Claus, built from primitives (docs/ARCHITECTURE.md §9: procedural art, not a modelled asset). A jolly, round
 * figure in the traditional red suit with white fur, belt, boots and mittens. An original design made for this game.
 * Faces +z, stands on y = 0, about 3.9 units tall with the hat; the pieces that move on their own (body, head, two arms,
 * two legs) are separate geometries, each built around its own pivot so a pose is just a rotation.
 */

export const SANTA_COLORS = {
  coat: '#d3122f',
  coatDark: '#a30d26',
  fur: '#ffffff',
  skin: '#ffd2b0',
  cheek: '#ff9b9b',
  nose: '#ff8f7e',
  belt: '#1b1b24',
  buckle: '#ffd23f',
  boot: '#20202a',
  eye: '#1b1230',
  mouth: '#7a1b2a',
  tear: '#8fd3ff',
} as const;

/** Where the moving pieces hang, in Santa's own space (feet on y = 0). */
export const SANTA_RIG = {
  /** The hips: the legs swing from here and the body bows around here. */
  hipY: 0.92,
  hipX: 0.38,
  shoulderX: 0.98,
  shoulderY: 2.05,
  headY: 2.75,
  /** The top of the hat. */
  topY: 3.9,
} as const;

export type SantaMood = 'jolly' | 'sad';

const sphere = (radius: number, w = 14, h = 10) => new SphereGeometry(radius, w, h);

/** The coat, belt, trim and buttons: everything that stays together when he bows. Built around the hips. */
export function buildSantaTorso(): BufferGeometry {
  const buttons: Part[] = [1.72, 2.02].map((y, index): Part => ({
    geometry: sphere(0.075, 8, 6),
    color: SANTA_COLORS.belt,
    position: [0, y, 0.96 - index * 0.09],
  }));
  const parts: Part[] = [
    {
      geometry: sphere(1, 20, 14),
      color: SANTA_COLORS.coat,
      position: [0, 1.5, 0],
      scale: [1, 1.05, 0.95],
    },
    // The white front opening of the coat, a thin ellipsoid just proud of the belly.
    {
      geometry: sphere(1, 12, 12),
      color: SANTA_COLORS.fur,
      position: [0, 1.5, 0],
      scale: [0.13, 1.08, 0.985],
    },
    // The fur hem round the bottom of the coat.
    {
      geometry: new TorusGeometry(0.72, 0.15, 8, 22),
      color: SANTA_COLORS.fur,
      position: [0, 0.74, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
    // Belt and buckle.
    {
      geometry: new TorusGeometry(0.99, 0.09, 6, 26),
      color: SANTA_COLORS.belt,
      position: [0, 1.3, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
    {
      geometry: new BoxGeometry(0.4, 0.36, 0.1),
      color: SANTA_COLORS.buckle,
      position: [0, 1.3, 0.98],
    },
    {
      geometry: new BoxGeometry(0.2, 0.18, 0.12),
      color: SANTA_COLORS.belt,
      position: [0, 1.3, 0.99],
    },
    ...buttons,
  ];
  const torso = mergeParts(parts);
  // Built in feet coordinates; hung from the hips like the legs.
  torso.translate(0, -SANTA_RIG.hipY, 0);
  torso.computeBoundingBox();
  torso.computeBoundingSphere();
  return torso;
}

/** The head with its beard, mustache, hat and face, around the middle of the head (the origin). */
export function buildSantaHead(mood: SantaMood = 'jolly'): BufferGeometry {
  const sad = mood === 'sad';
  const eyes: Part[] = [-1, 1].flatMap((side): Part[] => [
    {
      geometry: sphere(0.065, 8, 6),
      color: SANTA_COLORS.eye,
      position: [0.2 * side, 0.14, 0.5],
      scale: [0.9, 1.2, 0.6],
    },
    {
      geometry: new BoxGeometry(0.3, 0.075, 0.09),
      color: SANTA_COLORS.fur,
      position: [0.2 * side, 0.3, 0.5],
      // Cheerful brows arch down at the outside; sad ones lift in the middle.
      rotation: [0, 0, (sad ? -0.5 : -0.16) * side],
    },
  ]);
  const cheeks: Part[] = sad
    ? [
        {
          geometry: sphere(0.06, 6, 5),
          color: SANTA_COLORS.tear,
          position: [0.27, 0.0, 0.52],
          scale: [0.8, 1.5, 0.6],
        },
      ]
    : [-1, 1].map((side): Part => ({
        geometry: sphere(0.14, 8, 6),
        color: SANTA_COLORS.cheek,
        position: [0.34 * side, -0.06, 0.45],
        scale: [1, 0.7, 0.5],
      }));
  const hatTilt = -0.32;
  const hatCenter: [number, number, number] = [0, 0.86, -0.12];
  const halfHat = 0.55;
  const tip: [number, number, number] = [
    hatCenter[0],
    hatCenter[1] + halfHat * Math.cos(hatTilt),
    hatCenter[2] + halfHat * Math.sin(hatTilt),
  ];
  return mergeParts([
    { geometry: sphere(0.58, 18, 12), color: SANTA_COLORS.skin, scale: [1, 0.95, 0.95] },
    { geometry: sphere(0.13, 8, 6), color: SANTA_COLORS.nose, position: [0, 0.0, 0.56] },
    ...eyes,
    ...cheeks,
    // The big white beard and the mustache over a small mouth.
    {
      geometry: sphere(0.52, 14, 10),
      color: SANTA_COLORS.fur,
      position: [0, -0.38, 0.22],
      scale: [1.08, 1.0, 0.82],
    },
    { geometry: sphere(0.3, 10, 8), color: SANTA_COLORS.fur, position: [-0.42, -0.18, 0.3] },
    { geometry: sphere(0.3, 10, 8), color: SANTA_COLORS.fur, position: [0.42, -0.18, 0.3] },
    { geometry: sphere(0.38, 10, 8), color: SANTA_COLORS.fur, position: [0, -0.72, 0.18] },
    {
      geometry: new TorusGeometry(0.1, 0.028, 6, 12, Math.PI),
      color: SANTA_COLORS.mouth,
      position: [0, sad ? -0.3 : -0.22, 0.66],
      rotation: [0, 0, sad ? 0 : Math.PI],
    },
    {
      geometry: sphere(0.17, 10, 8),
      color: SANTA_COLORS.fur,
      position: [-0.15, -0.1, 0.55],
      scale: [1.5, 0.7, 0.8],
      rotation: [0, 0, 0.3],
    },
    {
      geometry: sphere(0.17, 10, 8),
      color: SANTA_COLORS.fur,
      position: [0.15, -0.1, 0.55],
      scale: [1.5, 0.7, 0.8],
      rotation: [0, 0, -0.3],
    },
    // The hat, flopped back, with its fur band and bobble.
    {
      geometry: new ConeGeometry(0.62, 1.1, 14),
      color: SANTA_COLORS.coat,
      position: hatCenter,
      rotation: [hatTilt, 0, 0],
    },
    {
      geometry: new TorusGeometry(0.58, 0.14, 8, 22),
      color: SANTA_COLORS.fur,
      position: [0, 0.4, 0],
      rotation: [Math.PI / 2 - 0.12, 0, 0],
    },
    {
      geometry: sphere(0.19, 10, 8),
      color: SANTA_COLORS.fur,
      position: [tip[0], tip[1] - 0.05, tip[2] - 0.1],
    },
  ]);
}

/** One arm hanging from the shoulder (the origin): the sleeve, a fur cuff and a mitten. */
export function buildSantaArm(): BufferGeometry {
  return mergeParts([
    { geometry: sphere(0.3, 10, 8), color: SANTA_COLORS.coat },
    {
      geometry: new CylinderGeometry(0.22, 0.2, 0.95, 10),
      color: SANTA_COLORS.coat,
      position: [0, -0.5, 0],
    },
    {
      geometry: new TorusGeometry(0.2, 0.085, 6, 14),
      color: SANTA_COLORS.fur,
      position: [0, -0.98, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
    {
      geometry: sphere(0.24, 10, 8),
      color: SANTA_COLORS.belt,
      position: [0, -1.16, 0],
      scale: [1, 1.1, 0.9],
    },
  ]);
}

/** One leg hanging from the hip (the origin): red trousers, a fur cuff and a black boot. Its sole is `hipY` below. */
export function buildSantaLeg(): BufferGeometry {
  return mergeParts([
    {
      geometry: new CylinderGeometry(0.29, 0.28, 0.5, 10),
      color: SANTA_COLORS.coatDark,
      position: [0, -0.25, 0],
    },
    {
      geometry: new CylinderGeometry(0.3, 0.33, 0.48, 10),
      color: SANTA_COLORS.boot,
      position: [0, -0.68, 0],
    },
    {
      geometry: sphere(0.31, 10, 8),
      color: SANTA_COLORS.boot,
      position: [0, -0.8, 0.13],
      scale: [1, 0.62, 1.3],
    },
    {
      geometry: new TorusGeometry(0.31, 0.09, 6, 14),
      color: SANTA_COLORS.fur,
      position: [0, -0.47, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
  ]);
}
