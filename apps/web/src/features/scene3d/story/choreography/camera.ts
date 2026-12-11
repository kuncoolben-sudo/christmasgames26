import type { CameraPlan } from '../../core/camera-fit';
import type { Vec3 } from '../../../cinematics/track';

/** What the camera does at one moment: where it stands, what it looks at and how wide it sees (horizontal degrees). */
export interface CameraState {
  position: Vec3;
  target: Vec3;
  /** Horizontal field of view, in degrees: the framing stays the same on a 16:9 projector and a 4:3 one. */
  hfov: number;
}

/** The vertical field of view that gives `hfov` across a canvas of this shape (degrees). */
export function verticalFov(hfov: number, aspect: number): number {
  const half = Math.tan((hfov * Math.PI) / 360);
  return (2 * Math.atan(half / Math.max(0.2, aspect)) * 180) / Math.PI;
}

/** The camera as the scene-fit helpers understand it, for a canvas of this shape. */
export function planFor(state: CameraState, aspect: number): CameraPlan {
  return { position: state.position, target: state.target, fov: verticalFov(state.hfov, aspect) };
}

/**
 * A little handheld shake, as a pure function of time, for the moment something heavy hits. `strength` is the sway in world
 * units; it fades by itself over `length` seconds after `at`.
 */
export function shake(time: number, at: number, length: number, strength: number): Vec3 {
  const age = time - at;
  if (age < 0 || age > length) return [0, 0, 0];
  const fade = (1 - age / length) ** 2;
  return [
    Math.sin(age * 61) * strength * fade,
    Math.sin(age * 47 + 1.3) * strength * fade,
    Math.sin(age * 53 + 2.1) * strength * 0.5 * fade,
  ];
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function lerp3(a: Vec3, b: Vec3, u: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}
