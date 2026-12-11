import {
  BoxGeometry,
  CylinderGeometry,
  Euler,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeParts, type Part, type Vec3 } from '../core/geometry';

/**
 * The reindeer, built from primitives (docs/ARCHITECTURE.md §9: procedural stand-in art until the modelled assets of
 * Phase 5). Faces +X, stands on y = 0, about 2.1 units long and 2.3 high with its antlers (the head is held high). The model is cut into the
 * pieces that move on their own — body, head, four legs — and everything else is merged into those, so one reindeer is
 * a handful of draw calls.
 *
 * The team's colour is NOT in these geometries: the saddle band and the scarf are separate pieces, drawn with a
 * material of the team's colour, so all ten reindeer share the same geometry.
 */

export const REINDEER_COLORS = {
  fur: '#b0703f',
  furDark: '#85502b',
  belly: '#f6e3c8',
  antler: '#f4e3b8',
  nose: '#e11d48',
  white: '#ffffff',
  pupil: '#1b1230',
  hoof: '#40291c',
} as const;

/** Where the moving pieces hang, in the reindeer's own space. */
export const REINDEER_RIG = {
  /** The hips: the legs swing from here. */
  hipY: 0.7,
  hipX: 0.36,
  hipZ: 0.21,
  /** The neck's base: the head turns around here. */
  neckX: 0.48,
  neckY: 1.02,
  /** Height of the antler tips: the highest point of the model. */
  topY: 2.3,
  /** Where the team badge floats: its middle rests on the antler tips, so the antlers poke up behind it. */
  badgeY: 2.15,
} as const;

/** Rotation (XYZ Euler) that turns a Y-axis primitive (cylinders) to point along `direction`. */
export function alignY(direction: Vec3): Vec3 {
  const target = new Vector3(...direction).normalize();
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), target);
  const euler = new Euler().setFromQuaternion(q, 'XYZ');
  return [euler.x, euler.y, euler.z];
}

const sphere = (radius: number, w = 12, h = 8) => new SphereGeometry(radius, w, h);

/** One branch of an antler: a tapering stick from `base` along `direction`, `length` long, with a round tip. */
function branch(
  base: Vec3,
  direction: Vec3,
  length: number,
  thickness: number,
): readonly [Part, Part] {
  const d = new Vector3(...direction).normalize();
  const mid: Vec3 = [
    base[0] + d.x * (length / 2),
    base[1] + d.y * (length / 2),
    base[2] + d.z * (length / 2),
  ];
  const tip: Vec3 = [base[0] + d.x * length, base[1] + d.y * length, base[2] + d.z * length];
  return [
    {
      geometry: new CylinderGeometry(thickness * 0.65, thickness, length, 6),
      color: REINDEER_COLORS.antler,
      position: mid,
      rotation: alignY(direction),
    },
    { geometry: sphere(thickness * 0.95, 6, 5), color: REINDEER_COLORS.antler, position: tip },
  ];
}

/** Two antlers: a main beam leaning back and out, and two prongs that branch off it. */
function antlers(): Part[] {
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    const base: Vec3 = [0.1, 0.72, 0.13 * side];
    const beamDirection: Vec3 = [-0.28, 0.92, 0.38 * side];
    parts.push(...branch(base, beamDirection, 0.52, 0.034));
    const along = (t: number): Vec3 => [
      base[0] + beamDirection[0] * 0.52 * t,
      base[1] + beamDirection[1] * 0.52 * t,
      base[2] + beamDirection[2] * 0.52 * t,
    ];
    parts.push(...branch(along(0.42), [0.55, 0.75, 0.3 * side], 0.24, 0.026));
    parts.push(...branch(along(0.78), [0.5, 0.8, 0.35 * side], 0.2, 0.024));
  }
  return parts;
}

/** The torso and the tail. */
export function buildReindeerBody(): BufferGeometry {
  return mergeParts([
    {
      geometry: sphere(0.5, 16, 11),
      color: REINDEER_COLORS.fur,
      position: [0, 0.86, 0],
      scale: [1.2, 0.84, 0.82],
    },
    {
      geometry: sphere(0.42, 12, 8),
      color: REINDEER_COLORS.belly,
      position: [0.12, 0.64, 0],
      scale: [0.95, 0.6, 0.88],
    },
    { geometry: sphere(0.17, 8, 6), color: REINDEER_COLORS.white, position: [-0.68, 1.0, 0] },
  ]);
}

/**
 * The head with its neck, ears, antlers, muzzle, nose and eyes, around the neck's base (the origin), so turning the
 * head is just rotating its mesh.
 */
export function buildReindeerHead(): BufferGeometry {
  const eyes: Part[] = [-1, 1].flatMap((side): Part[] => [
    {
      geometry: sphere(0.085, 8, 6),
      color: REINDEER_COLORS.white,
      position: [0.4, 0.5, 0.18 * side],
    },
    {
      geometry: sphere(0.05, 6, 5),
      color: REINDEER_COLORS.pupil,
      position: [0.46, 0.5, 0.19 * side],
    },
  ]);
  const ears: Part[] = [-1, 1].map((side): Part => ({
    geometry: sphere(0.12, 8, 6),
    color: REINDEER_COLORS.furDark,
    position: [0.06, 0.7, 0.28 * side],
    rotation: [0.7 * side, 0, 0],
    scale: [0.45, 1.05, 0.55],
  }));
  return mergeParts([
    {
      geometry: sphere(0.26, 10, 8),
      color: REINDEER_COLORS.fur,
      position: [0.04, 0.18, 0],
      scale: [0.95, 1.2, 0.95],
    },
    {
      geometry: sphere(0.33, 14, 10),
      color: REINDEER_COLORS.fur,
      position: [0.2, 0.44, 0],
      scale: [1, 0.95, 0.97],
    },
    {
      geometry: sphere(0.2, 10, 8),
      color: REINDEER_COLORS.belly,
      position: [0.47, 0.35, 0],
      scale: [1.15, 0.82, 0.95],
    },
    { geometry: sphere(0.095, 8, 6), color: REINDEER_COLORS.nose, position: [0.65, 0.38, 0] },
    ...eyes,
    ...ears,
    ...antlers(),
  ]);
}

/** A leg hanging from the origin (the hip): thigh, boot and hoof. */
export function buildReindeerLeg(): BufferGeometry {
  return mergeParts([
    {
      geometry: new CylinderGeometry(0.095, 0.075, 0.36, 8),
      color: REINDEER_COLORS.fur,
      position: [0, -0.18, 0],
    },
    {
      geometry: new CylinderGeometry(0.07, 0.06, 0.3, 8),
      color: REINDEER_COLORS.furDark,
      position: [0, -0.5, 0],
    },
    {
      geometry: sphere(0.09, 8, 6),
      color: REINDEER_COLORS.hoof,
      position: [0.03, -0.66, 0],
      scale: [1.4, 0.7, 1.05],
    },
  ]);
}

/** The saddle band around the torso and the blanket on the back — drawn in the team's colour. */
export function buildReindeerSaddle(): BufferGeometry {
  return mergeParts([
    {
      geometry: new TorusGeometry(0.5, 0.075, 8, 22),
      color: '#ffffff',
      position: [0.04, 0.86, 0],
      rotation: [0, Math.PI / 2, 0],
      scale: [1, 0.86, 0.86],
    },
    {
      geometry: sphere(0.5, 14, 8),
      color: '#ffffff',
      position: [-0.02, 1.13, 0],
      scale: [0.7, 0.3, 0.92],
    },
  ]);
}

/** The scarf: a ring around the neck and an end hanging down — drawn in the team's colour. */
export function buildReindeerScarf(): BufferGeometry {
  return mergeParts([
    {
      geometry: new TorusGeometry(0.21, 0.07, 8, 16),
      color: '#ffffff',
      position: [0.04, 0.08, 0],
      rotation: [Math.PI / 2, 0, 0.3],
    },
    {
      geometry: new BoxGeometry(0.1, 0.34, 0.07),
      color: '#ffffff',
      position: [0.1, -0.1, 0.19],
      rotation: [0.15, 0, 0.12],
    },
  ]);
}
