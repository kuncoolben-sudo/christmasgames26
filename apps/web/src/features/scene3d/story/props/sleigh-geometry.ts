import {
  BoxGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { mergeParts, type Part } from '../../core/geometry';

/**
 * Santa's sleigh, built from primitives (docs/ARCHITECTURE.md §9). Faces +x, rests on y = 0 (the runners), about 3.5 long and
 * 1.6 high. An intact one for the flight and the finale, and a broken one for the wreck: the same sleigh with the back rest
 * thrown off and a runner snapped.
 */

export const SLEIGH_COLORS = {
  body: '#c8102e',
  bodyDark: '#8f0c22',
  gold: '#ffc61a',
  cushion: '#6d1020',
} as const;

/** Where Santa's seat is, in the sleigh's own space, so a scene can put him there. */
export const SLEIGH_SEAT = { x: -0.35, y: 0.95, z: 0 } as const;
/** Where the load of presents sits behind the seat. */
export const SLEIGH_CARGO = { x: -1.1, y: 0.85, z: 0 } as const;

const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);

function runner(side: number, broken: boolean): Part[] {
  const z = 0.58 * side;
  const curl = (x: number, lift: number): Part => ({
    geometry: new TorusGeometry(0.42, 0.07, 6, 12, Math.PI / 2),
    color: SLEIGH_COLORS.gold,
    position: [x, 0.12 + 0.42 + lift, z],
    rotation: [0, 0, -Math.PI / 2],
  });
  if (broken && side > 0) {
    // This runner snapped: the back half is still under the body, the front half lies bent up beside it.
    return [
      { geometry: box(1.5, 0.12, 0.14), color: SLEIGH_COLORS.gold, position: [-0.95, 0.12, z] },
      {
        geometry: box(1.4, 0.12, 0.14),
        color: SLEIGH_COLORS.gold,
        position: [1.15, 0.5, z + 0.35],
        rotation: [0, 0.35, 0.55],
      },
    ];
  }
  return [
    { geometry: box(3.4, 0.12, 0.14), color: SLEIGH_COLORS.gold, position: [0, 0.12, z] },
    curl(1.7, 0),
    ...[-0.85, 0.85].map((x): Part => ({
      geometry: new CylinderGeometry(0.06, 0.06, 0.5, 8),
      color: SLEIGH_COLORS.gold,
      position: [x, 0.4, z],
    })),
  ];
}

export function buildSleigh(broken = false): BufferGeometry {
  const parts: Part[] = [
    ...runner(-1, broken),
    ...runner(1, broken),
    // The floor and the two curved sides.
    { geometry: box(3.0, 0.22, 1.3), color: SLEIGH_COLORS.bodyDark, position: [0, 0.68, 0] },
    ...[-1, 1].flatMap((side): Part[] => [
      {
        geometry: box(2.9, 0.7, 0.14),
        color: SLEIGH_COLORS.body,
        position: [0, 1.1, 0.64 * side],
      },
      {
        geometry: box(3.0, 0.09, 0.22),
        color: SLEIGH_COLORS.gold,
        position: [0, 1.48, 0.64 * side],
      },
      {
        geometry: new SphereGeometry(0.13, 8, 6),
        color: SLEIGH_COLORS.gold,
        position: [1.5, 1.52, 0.64 * side],
      },
    ]),
    // The dash in front, leaning forward.
    {
      geometry: box(0.16, 0.9, 1.3),
      color: SLEIGH_COLORS.body,
      position: [1.42, 1.1, 0],
      rotation: [0, 0, -0.28],
    },
    { geometry: box(1.0, 0.25, 1.0), color: SLEIGH_COLORS.cushion, position: [-0.35, 0.86, 0] },
  ];
  if (!broken) {
    // The tall back rest, with its gold edge.
    parts.push(
      { geometry: box(0.16, 1.15, 1.3), color: SLEIGH_COLORS.body, position: [-1.45, 1.2, 0] },
      { geometry: box(0.22, 0.09, 1.34), color: SLEIGH_COLORS.gold, position: [-1.45, 1.8, 0] },
    );
  } else {
    // Thrown off, lying in the snow beside the wreck.
    parts.push({
      geometry: box(0.16, 1.15, 1.3),
      color: SLEIGH_COLORS.body,
      position: [-2.3, 0.45, 1.4],
      rotation: [0.2, 0.5, 1.3],
    });
  }
  return mergeParts(parts);
}
