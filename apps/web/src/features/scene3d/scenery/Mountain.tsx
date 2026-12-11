import { useToonKit } from '../core/toon-kit';
import { MOUNTAIN_SIDES, type MountainShape } from './mountain-face';

export type MountainProps = MountainShape;

/** The share of the mountain's height that is white snow at the top. */
const CAP_SHARE = 0.38;
/** The snow's lower edge sticks out this much beyond the rock. */
const CAP_LIP = 1.06;

/** A craggy, snow-capped mountain: a faceted blue-grey cone with a white cap and the cartoon outline. */
export function Mountain({ x, z, baseY, radius, height }: MountainProps) {
  const kit = useToonKit();
  const capHeight = height * CAP_SHARE;
  const capRadius = radius * CAP_SHARE;
  return (
    <group>
      <group position={[x, baseY + height / 2, z]}>
        <mesh material={kit.toon('#8fa6c4')}>
          <coneGeometry args={[radius, height, MOUNTAIN_SIDES, 1]} />
        </mesh>
        <mesh material={kit.outline(0.05)}>
          <coneGeometry args={[radius, height, MOUNTAIN_SIDES, 1]} />
        </mesh>
      </group>
      <group position={[x, baseY + height - capHeight / 2 - 0.02, z]}>
        {/* A little wider than the rock under it at its lower edge, shrinking to nothing at the top: a lip of snow that
            never lies in the same plane as the rock, so it cannot flicker (z-fight) at a distance. */}
        <mesh material={kit.toon('#ffffff')}>
          <coneGeometry args={[capRadius * CAP_LIP, capHeight, MOUNTAIN_SIDES, 1]} />
        </mesh>
      </group>
    </group>
  );
}

export interface CaveProps {
  position: readonly [number, number, number];
  /** Rotation about y: the way the mouth faces (0 = towards the camera, +z). */
  turn: number;
  /** How far the mouth leans back, in radians, to lie flat on a sloping mountain side (0 = standing upright). */
  lean?: number;
  width?: number;
}

/** The mouth of a cave glowing green: a dark half-disc inside a lighter one. */
export function Cave({ position, turn, lean = 0, width = 1 }: CaveProps) {
  const kit = useToonKit();
  return (
    <group
      position={[...position]}
      // Lean first, then turn to face the way the mountain side faces.
      rotation={[-lean, turn, 0, 'YXZ']}
      scale={[width, width, 1]}
    >
      <mesh position={[0, 0.02, -0.02]} scale={[1.08, 1.08, 1]} material={kit.flat('#8cf06a')}>
        <circleGeometry args={[1.0, 24, 0, Math.PI]} />
      </mesh>
      <mesh position={[0, 0, 0.01]} material={kit.flat('#130f26')}>
        <circleGeometry args={[0.92, 24, 0, Math.PI]} />
      </mesh>
    </group>
  );
}
