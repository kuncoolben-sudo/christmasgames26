import { PerspectiveCamera, Vector3 } from 'three';
import type { Vec3 } from './geometry';

/** Where a scene's camera stands and what it looks at. */
export interface CameraPlan {
  position: Vec3;
  target: Vec3;
  fov: number;
}

/** What the camera must always show, as an axis-aligned box in world units. */
export interface ShownBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface FitOptions {
  /** Vertical field of view in degrees. */
  fov: number;
  /** How far above the horizon the camera looks down from, in radians. */
  elevation: number;
  /** The depth (z) of the aim point; the aim slides in x and y until the picture is centred. */
  aimZ?: number;
  /** The first guess for the height of the aim point. */
  aimY?: number;
  /** Fractions of the canvas (0 … 1) kept free of 3D on each side, for HTML laid over the picture. */
  reserve?: { left?: number; right?: number; top?: number; bottom?: number };
  /** Breathing room around the picture, as a fraction of half the canvas. */
  margin?: number;
}

function corners(box: ShownBox): Vector3[] {
  const result: Vector3[] = [];
  for (const x of [box.minX, box.maxX]) {
    for (const y of [box.minY, box.maxY]) {
      for (const z of [box.minZ, box.maxZ]) result.push(new Vector3(x, y, z));
    }
  }
  return result;
}

function cameraFor(plan: CameraPlan, aspect: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(plan.fov, aspect, 0.1, 100);
  camera.position.set(...plan.position);
  camera.lookAt(new Vector3(...plan.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

/** The smallest and largest screen coordinate (−1 … 1) of the box's corners seen from `plan`. */
export function projectedExtent(
  plan: CameraPlan,
  aspect: number,
  box: ShownBox,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const camera = cameraFor(plan, aspect);
  const extent = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const corner of corners(box)) {
    const p = corner.project(camera);
    extent.minX = Math.min(extent.minX, p.x);
    extent.maxX = Math.max(extent.maxX, p.x);
    extent.minY = Math.min(extent.minY, p.y);
    extent.maxY = Math.max(extent.maxY, p.y);
  }
  return extent;
}

/** Where a world point lands on the canvas, in percent of its width and height (0, 0 = top left). */
export function projectToPercent(
  plan: CameraPlan,
  aspect: number,
  point: Vec3,
): { x: number; y: number } {
  const p = new Vector3(...point).project(cameraFor(plan, aspect));
  return { x: ((p.x + 1) / 2) * 100, y: ((1 - p.y) / 2) * 100 };
}

/**
 * Where to put the camera for a canvas of this shape: as close as possible while the whole box still fits in the free
 * part of the picture, and centred in it. The camera looks down from `elevation`, straight along −z.
 */
export function fitCameraToBox(box: ShownBox, aspect: number, options: FitOptions): CameraPlan {
  const { fov, elevation, aimZ = 0 } = options;
  const margin = options.margin ?? 0.03;
  const reserve = options.reserve ?? {};
  const left = -1 + 2 * (reserve.left ?? 0) + margin * 2;
  const right = 1 - 2 * (reserve.right ?? 0) - margin * 2;
  const top = 1 - 2 * (reserve.top ?? 0) - margin * 2;
  const bottom = -1 + 2 * (reserve.bottom ?? 0) + margin * 2;

  const planAt = (distance: number, targetX: number, targetY: number): CameraPlan => ({
    fov,
    target: [targetX, targetY, aimZ],
    position: [
      targetX,
      targetY + Math.sin(elevation) * distance,
      aimZ + Math.cos(elevation) * distance,
    ],
  });

  let targetX = (box.minX + box.maxX) / 2;
  let targetY = options.aimY ?? (box.minY + box.maxY) / 2;
  let distance = 40;

  // Distance and aim depend on each other (perspective), so alternate a few times: find the closest distance at which the
  // box's picture is no wider and no taller than the free area, then slide the aim until that picture is centred in it.
  for (let round = 0; round < 4; round += 1) {
    let near = 4;
    let far = 90;
    for (let i = 0; i < 40; i += 1) {
      const middle = (near + far) / 2;
      const e = projectedExtent(planAt(middle, targetX, targetY), aspect, box);
      const fits = e.maxX - e.minX <= right - left && e.maxY - e.minY <= top - bottom;
      if (fits) far = middle;
      else near = middle;
    }
    distance = far;

    const halfHeight = Math.tan((fov * Math.PI) / 360) * distance;
    const halfWidth = halfHeight * aspect;
    for (let i = 0; i < 6; i += 1) {
      const e = projectedExtent(planAt(distance, targetX, targetY), aspect, box);
      targetX -= ((left + right) / 2 - (e.minX + e.maxX) / 2) * halfWidth;
      // The camera looks down, so moving the aim up in the world moves the picture down on the screen.
      targetY -= ((top + bottom) / 2 - (e.minY + e.maxY) / 2) * (halfHeight / Math.cos(elevation));
    }
  }
  // The last aim moved the picture a little; stay a hair back so nothing touches the edge.
  return planAt(distance * 1.005, targetX, targetY);
}
