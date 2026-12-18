import { useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from 'react';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import type { Vec3 } from '../core/geometry';
import { useToonKit } from '../core/toon-kit';
import { BlockTown } from './BlockTown';
import { CLOCK_TOWER, clockHands, clockTowerBlocks } from './block-town';

/** What the clock face shows at a moment. */
export interface ClockState {
  /** The time, in minutes past midnight (23:59 = Gloomy froze it; 24:00 = the New Year). */
  minutes: number;
  /** 0 … 1: the face glows (the clock runs); 0 = dim. */
  lit: number;
  /** 0 … 1: frost over the face (Gloomy froze it). */
  frost: number;
}

export interface ClockFaceHandle {
  set(state: ClockState): void;
}

const FROST_COLOR = '#d8f3ff';

/**
 * The clock's face and its two hands, in the tower's own space, moved from outside through `set`: the tower in a scene
 * sets it once, a film sets it every frame.
 */
export function ClockFace({ ref }: { ref?: Ref<ClockFaceHandle> }) {
  const kit = useToonKit();
  const hourHand = useRef<Group>(null);
  const minuteHand = useRef<Group>(null);
  const dim = useRef<Mesh>(null);
  const glow = useRef<Mesh>(null);
  const frost = useRef<MeshBasicMaterial>(null);
  const frostPlate = useRef<Mesh>(null);
  useImperativeHandle(
    ref,
    () => ({
      set(state) {
        const { hour, minute } = clockHands(state.minutes);
        if (hourHand.current) hourHand.current.rotation.z = -hour;
        if (minuteHand.current) minuteHand.current.rotation.z = -minute;
        if (glow.current) glow.current.visible = state.lit >= 0.5;
        if (dim.current) dim.current.visible = state.lit < 0.5;
        const frosted = Math.min(1, Math.max(0, state.frost));
        if (frost.current) frost.current.opacity = 0.85 * frosted;
        if (frostPlate.current) frostPlate.current.visible = frosted > 0.01;
      },
    }),
    [],
  );
  const { faceY, faceZ, faceRadius } = CLOCK_TOWER;
  const hand = kit.toon('#232846');
  return (
    <group>
      <mesh ref={dim} position={[0, faceY, faceZ - 0.03]} material={kit.toon('#e9e4d6')}>
        <boxGeometry args={[faceRadius * 2, faceRadius * 2, 0.08]} />
      </mesh>
      <mesh
        ref={glow}
        position={[0, faceY, faceZ - 0.03]}
        material={kit.flat('#fffbe6')}
        visible={false}
      >
        <boxGeometry args={[faceRadius * 2, faceRadius * 2, 0.08]} />
      </mesh>
      <group position={[0, faceY, faceZ + 0.06]}>
        <group ref={hourHand}>
          <mesh position={[0, faceRadius * 0.27, 0]} material={hand}>
            <boxGeometry args={[0.16, faceRadius * 0.58, 0.05]} />
          </mesh>
        </group>
        <group ref={minuteHand}>
          <mesh position={[0, faceRadius * 0.38, 0.03]} material={hand}>
            <boxGeometry args={[0.1, faceRadius * 0.82, 0.05]} />
          </mesh>
        </group>
        <mesh position={[0, 0, 0.07]} material={kit.toon('#ffc61a')}>
          <boxGeometry args={[0.2, 0.2, 0.06]} />
        </mesh>
        <mesh ref={frostPlate} position={[0, 0, 0.12]} visible={false}>
          <boxGeometry args={[faceRadius * 2.05, faceRadius * 2.05, 0.02]} />
          <meshBasicMaterial
            ref={frost}
            color={FROST_COLOR}
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/** The tower without its face: plinth, brick shaft, clock room and roof (built once, shared). */
export function ClockTowerBody() {
  const blocks = useMemo(() => clockTowerBlocks(), []);
  return <BlockTown blocks={blocks} />;
}

export interface ClockTowerProps {
  position?: Vec3;
  scale?: number;
  /** The time the clock shows, in minutes past midnight (23:59 = Gloomy froze it; 24:00 = the New Year). */
  minutes: number;
  /** The face glows (the clock runs again); dim while it is frozen. */
  lit?: boolean;
}

/** The town's clock tower (game 2): the block tower, its face and its two hands at the time given. */
export function ClockTower({
  position = [0, 0, 0],
  scale = 1,
  minutes,
  lit = false,
}: ClockTowerProps) {
  const face = useRef<ClockFaceHandle>(null);
  useLayoutEffect(() => {
    face.current?.set({ minutes, lit: lit ? 1 : 0, frost: 0 });
  }, [minutes, lit]);
  return (
    <group position={[...position]} scale={scale}>
      <ClockTowerBody />
      <ClockFace ref={face} />
    </group>
  );
}
