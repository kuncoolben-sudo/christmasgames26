import type { Object3D } from 'three';
import type { Vec3 } from '../../../cinematics/track';

/**
 * Where an actor is, as plain numbers: the choreography computes one per actor per moment of the film and the stage applies
 * it. Keeping this separate from the 3D objects is what lets the whole story be tested without a GPU.
 */
export interface Placement {
  visible: boolean;
  position: Vec3;
  /** Turn about the up axis (radians). 0 faces +x, like the reindeer and the sleigh; the Grinch and Santa face +z. */
  yaw: number;
  /** Uniform scale. */
  scale: number;
  /** Nose up (+) / down (−) about the actor's own x axis, after the yaw: a sleigh tumbling out of the sky. */
  pitch?: number;
  /** Roll about the actor's own forward axis. */
  roll?: number;
}

export const NOWHERE: Placement = { visible: false, position: [0, -50, 0], yaw: 0, scale: 1 };

/** A visible actor at `position`. */
export function at(position: Vec3, yaw = 0, scale = 1): Placement {
  return { visible: true, position, yaw, scale };
}

/** Puts an object where a placement says. Cheap enough to call every frame. */
export function applyPlacement(object: Object3D, placement: Placement): void {
  object.visible = placement.visible;
  if (!placement.visible) return;
  object.position.set(placement.position[0], placement.position[1], placement.position[2]);
  object.rotation.order = 'YXZ';
  object.rotation.set(placement.pitch ?? 0, placement.yaw, placement.roll ?? 0);
  object.scale.setScalar(placement.scale);
}

/** Turns a point given in an actor's own frame (x ahead, y up, z to its right) into the world, for an actor at `at` facing `yaw`. */
export function toWorld(origin: Vec3, yaw: number, local: Vec3, scale = 1): Vec3 {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const x = local[0] * scale;
  const z = local[2] * scale;
  return [
    origin[0] + x * cos + z * sin,
    origin[1] + local[1] * scale,
    origin[2] - x * sin + z * cos,
  ];
}

/** An actor with a body to pose: where it is, and the numbers that move its limbs. */
export interface Posed<Pose> {
  placement: Placement;
  pose: Pose;
}

/** Where something thrown is `t` seconds after it left `from` at velocity `velocity`, pulled down by `gravity`. */
export function ballistic(from: Vec3, velocity: Vec3, gravity: number, t: number): Vec3 {
  return [
    from[0] + velocity[0] * t,
    from[1] + velocity[1] * t - 0.5 * gravity * t * t,
    from[2] + velocity[2] * t,
  ];
}

/**
 * The velocity that carries something from `from` to `to` in `seconds` under `gravity`: how a snowball is aimed at a sleigh,
 * a present at the mouth of a sack.
 */
export function velocityFor(from: Vec3, to: Vec3, gravity: number, seconds: number): Vec3 {
  return [
    (to[0] - from[0]) / seconds,
    (to[1] - from[1]) / seconds + 0.5 * gravity * seconds,
    (to[2] - from[2]) / seconds,
  ];
}
