/**
 * Where to put something flat (a cave mouth) so that it lies on one of the mountain's faces. The mountain is a cone with
 * `MOUNTAIN_SIDES` flat faces whose first corner points to +z, so a face has a position, a direction it looks at and a
 * slope: pure maths, checked without a GPU.
 */

export const MOUNTAIN_SIDES = 9;

export interface MountainShape {
  /** Where the middle of its base stands. */
  x: number;
  z: number;
  baseY: number;
  radius: number;
  height: number;
}

export interface FacePlacement {
  position: readonly [number, number, number];
  /** Rotation about y that turns +z to look the way the face looks. */
  turn: number;
  /** How far the face leans back from upright, in radians. */
  lean: number;
}

/**
 * The spot on face number `face` (0 = the one just to the right of straight ahead, going round towards +x) at
 * `above` units over the base, nudged `lift` units out of the surface so it never sinks in.
 */
export function mountainFace(
  mountain: MountainShape,
  face: number,
  above: number,
  lift = 0.04,
): FacePlacement {
  const turn = ((face + 0.5) * 2 * Math.PI) / MOUNTAIN_SIDES;
  // The face's flat middle is closer to the axis than its corners are.
  const apothem = mountain.radius * Math.cos(Math.PI / MOUNTAIN_SIDES);
  const lean = Math.atan2(apothem, mountain.height);
  const reach = apothem * (1 - above / mountain.height) + lift * Math.cos(lean);
  return {
    position: [
      mountain.x + reach * Math.sin(turn),
      mountain.baseY + above + lift * Math.sin(lean),
      mountain.z + reach * Math.cos(turn),
    ],
    turn,
    lean,
  };
}
