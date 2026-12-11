import { BoxGeometry, CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three';
import { mergeParts, type Part } from '../../core/geometry';

/**
 * The Grinch's snowball catapult: a timber frame (the base) and a throwing arm that swings on it. It throws towards −x.
 * The arm is built around its pivot, so the choreography only turns it.
 */
export const CATAPULT_WOOD = '#8a5a30';
export const CATAPULT_WOOD_DARK = '#6a4322';

/** Where the arm turns, in the catapult's own space. */
export const CATAPULT_PIVOT = { x: 0, y: 1.5, z: 0 } as const;
/** How far the bucket is from the pivot along the arm. */
export const CATAPULT_ARM = 2.6;

export function buildCatapultBase(): BufferGeometry {
  const posts: Part[] = [-1, 1].flatMap((side): Part[] => [
    {
      geometry: new BoxGeometry(0.22, 1.6, 0.22),
      color: CATAPULT_WOOD,
      position: [0.0, 0.8, 0.8 * side],
    },
    {
      geometry: new BoxGeometry(2.6, 0.2, 0.26),
      color: CATAPULT_WOOD_DARK,
      position: [0, 0.1, 0.8 * side],
    },
    {
      geometry: new BoxGeometry(0.16, 1.4, 0.16),
      color: CATAPULT_WOOD_DARK,
      position: [0.55, 0.75, 0.8 * side],
      rotation: [0, 0, 0.55],
    },
    {
      geometry: new BoxGeometry(0.16, 1.4, 0.16),
      color: CATAPULT_WOOD_DARK,
      position: [-0.55, 0.75, 0.8 * side],
      rotation: [0, 0, -0.55],
    },
  ]);
  return mergeParts([
    ...posts,
    {
      geometry: new CylinderGeometry(0.1, 0.1, 1.9, 8),
      color: CATAPULT_WOOD_DARK,
      position: [0, 1.5, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
    {
      geometry: new BoxGeometry(2.6, 0.18, 0.5),
      color: CATAPULT_WOOD_DARK,
      position: [0, 0.02, 0],
    },
  ]);
}

/** The throwing arm: from the pivot (the origin) back to a counterweight, and forward to the bucket. */
export function buildCatapultArm(): BufferGeometry {
  return mergeParts([
    {
      geometry: new BoxGeometry(CATAPULT_ARM + 0.9, 0.2, 0.22),
      color: CATAPULT_WOOD,
      position: [-(CATAPULT_ARM - 0.9) / 2, 0, 0],
    },
    // The bucket at the far end.
    {
      geometry: new CylinderGeometry(0.5, 0.36, 0.34, 12),
      color: CATAPULT_WOOD_DARK,
      position: [-CATAPULT_ARM, 0.12, 0],
    },
    // The counterweight behind the pivot.
    { geometry: new SphereGeometry(0.42, 10, 8), color: '#4a4f66', position: [0.95, -0.1, 0] },
  ]);
}
