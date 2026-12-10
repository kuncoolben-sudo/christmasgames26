import { applyHomography, type Mat3 } from '../geometry';
import type { Point, Quad } from '../types';

/** A pinhole camera looking straight ahead; `focalPx` is the focal length expressed in pixels. */
export interface CameraModel {
  width: number;
  height: number;
  focalPx: number;
}

/**
 * Phone video is about 63° wide across its long side, i.e. a focal length of roughly 0.8 × the long side in pixels
 * (an iPhone main camera in 16:9 video: ~1550 px at 1920 × 1080). The lens does not change when the phone is turned,
 * so the focal length follows the LONG side whichever way round the frame is.
 */
export const PHONE_FOCAL_FACTOR = 0.8;

export function phoneCamera(
  width: number,
  height: number,
  focalFactor = PHONE_FOCAL_FACTOR,
): CameraModel {
  return { width, height, focalPx: focalFactor * Math.max(width, height) };
}

export interface PlanePose {
  /** Distance of the plane's pivot from the camera, in millimetres. */
  distanceMm: number;
  /**
   * How the thing is turned about its OWN normal (degrees clockwise): the student turning the card to pick a
   * letter. Applied first, so the tilt below acts on the card as it is held.
   */
  spinDeg: number;
  /** Tilt of the plane about the camera's vertical axis (degrees). */
  yawDeg: number;
  /** Tilt of the plane about the camera's horizontal axis (degrees). */
  pitchDeg: number;
  /** Roll of the camera about its optical axis (degrees clockwise): the phone not held level. Applied last. */
  rollDeg: number;
  /** Where the pivot appears in the image, in pixels. */
  centerPx: Point;
}

type M3 = number[];
const mul = (a: M3, b: M3): M3 => {
  const r = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      for (let k = 0; k < 3; k += 1) {
        r[i * 3 + j] = (r[i * 3 + j] ?? 0) + (a[i * 3 + k] ?? 0) * (b[k * 3 + j] ?? 0);
      }
    }
  }
  return r;
};
const rad = (deg: number): number => (deg * Math.PI) / 180;

/**
 * The projective map from a plane's own millimetre coordinates to image pixels. `pivotMm` is the point of the plane
 * that the rotations turn about and that lands on `pose.centerPx` (for a card: the middle of its QR symbol).
 */
export function planeToImage(camera: CameraModel, pose: PlanePose, pivotMm: Point): Mat3 {
  const cz = Math.cos(rad(pose.rollDeg));
  const sz = Math.sin(rad(pose.rollDeg));
  const cs = Math.cos(rad(pose.spinDeg));
  const ss = Math.sin(rad(pose.spinDeg));
  const cy = Math.cos(rad(pose.yawDeg));
  const sy = Math.sin(rad(pose.yawDeg));
  const cx = Math.cos(rad(pose.pitchDeg));
  const sx = Math.sin(rad(pose.pitchDeg));
  const rz: M3 = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  const ry: M3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const rx: M3 = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const spin: M3 = [cs, -ss, 0, ss, cs, 0, 0, 0, 1];
  const r = mul(rz, mul(ry, mul(rx, spin)));

  const z = pose.distanceMm;
  const tx = ((pose.centerPx.x - camera.width / 2) * z) / camera.focalPx;
  const ty = ((pose.centerPx.y - camera.height / 2) * z) / camera.focalPx;
  const col = (i: number): [number, number, number] => [r[i] ?? 0, r[3 + i] ?? 0, r[6 + i] ?? 0];
  const [r1x, r1y, r1z] = col(0);
  const [r2x, r2y, r2z] = col(1);
  // translation of the plane origin = T − R · (pivot, 0)
  const t0 = tx - (r1x * pivotMm.x + r2x * pivotMm.y);
  const t1 = ty - (r1y * pivotMm.x + r2y * pivotMm.y);
  const t2 = z - (r1z * pivotMm.x + r2z * pivotMm.y);

  const f = camera.focalPx;
  const cxp = camera.width / 2;
  const cyp = camera.height / 2;
  const k: M3 = [f, 0, cxp, 0, f, cyp, 0, 0, 1];
  return mul(k, [r1x, r2x, t0, r1y, r2y, t1, r1z, r2z, t2]) as unknown as Mat3;
}

/** Distance at which one module of `moduleMm` appears `modulePx` pixels wide at the plane's pivot. */
export function distanceForModulePx(
  camera: CameraModel,
  moduleMm: number,
  modulePx: number,
): number {
  return (moduleMm * camera.focalPx) / modulePx;
}

export function invertHomography(h: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, hh, i] = h;
  const A = e * i - f * hh;
  const B = -(d * i - f * g);
  const C = d * hh - e * g;
  const det = a * A + b * B + c * C;
  return [
    A / det,
    -(b * i - c * hh) / det,
    (b * f - c * e) / det,
    B / det,
    (a * i - c * g) / det,
    -(a * f - c * d) / det,
    C / det,
    -(a * hh - b * g) / det,
    (a * e - b * d) / det,
  ];
}

/** Projects four plane points (clockwise from top-left) into the image. */
export function projectQuad(h: Mat3, corners: readonly [Point, Point, Point, Point]): Quad {
  const [tl, tr, br, bl] = corners.map((p) => applyHomography(h, p)) as [
    Point,
    Point,
    Point,
    Point,
  ];
  return { tl, tr, br, bl };
}
