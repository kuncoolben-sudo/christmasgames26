import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import type { BufferGeometry, Group, Mesh } from 'three';
import { useToonKit } from '../core/toon-kit';
import {
  buildSantaArm,
  buildSantaHead,
  buildSantaLeg,
  buildSantaTorso,
  SANTA_RIG,
  type SantaMood,
} from './santa-geometry';
import { santaTransform, type SantaPose } from './santa-pose';

const OUTLINE = 0.045;

interface SantaGeometries {
  torso: BufferGeometry;
  heads: Record<SantaMood, BufferGeometry>;
  arm: BufferGeometry;
  leg: BufferGeometry;
}

let shared: SantaGeometries | undefined;
function santaGeometries(): SantaGeometries {
  shared ??= {
    torso: buildSantaTorso(),
    heads: { jolly: buildSantaHead('jolly'), sad: buildSantaHead('sad') },
    arm: buildSantaArm(),
    leg: buildSantaLeg(),
  };
  return shared;
}

export interface SantaHandle {
  /** Santa as a whole: place him in the scene. */
  readonly root: Group | null;
  apply(pose: SantaPose): void;
}

export interface SantaProps {
  ref?: Ref<SantaHandle>;
  /** Show his shadow on the ground (off when he sits in a sleigh). */
  shadow?: boolean;
}

/** Santa Claus: toon-shaded, outlined and posed from outside, per frame, like the reindeer and the Grinch. */
export function Santa({ ref, shadow = true }: SantaProps) {
  const kit = useToonKit();
  const geometries = useMemo(() => santaGeometries(), []);
  const root = useRef<Group>(null);
  const hips = useRef<Group>(null);
  const upper = useRef<Group>(null);
  const head = useRef<Group>(null);
  const headMesh = useRef<Mesh>(null);
  const headOutline = useRef<Mesh>(null);
  const armLeft = useRef<Group>(null);
  const armRight = useRef<Group>(null);
  const legLeft = useRef<Group>(null);
  const legRight = useRef<Group>(null);
  const mood = useRef<SantaMood>('jolly');

  useImperativeHandle(
    ref,
    () => ({
      get root() {
        return root.current;
      },
      apply(pose) {
        const t = santaTransform(pose);
        const hipsGroup = hips.current;
        if (!hipsGroup) return;
        hipsGroup.position.y = SANTA_RIG.hipY + t.hipsDrop + t.bobY;
        hipsGroup.scale.set(1 - t.breath, 1 + t.breath, 1 - t.breath);
        if (upper.current) upper.current.rotation.x = t.bowX;
        if (head.current) {
          head.current.rotation.set(t.headTiltX, t.headYaw, t.headTiltZ);
        }
        if (pose.mood !== mood.current) {
          mood.current = pose.mood;
          const next = geometries.heads[pose.mood];
          if (headMesh.current) headMesh.current.geometry = next;
          if (headOutline.current) headOutline.current.geometry = next;
        }
        if (armLeft.current) armLeft.current.rotation.set(t.armLeft[0], 0, t.armLeft[1]);
        if (armRight.current) armRight.current.rotation.set(t.armRight[0], 0, t.armRight[1]);
        if (legLeft.current) legLeft.current.rotation.x = t.legLeftX;
        if (legRight.current) legRight.current.rotation.x = t.legRightX;
      },
    }),
    // The refs never change for the life of the component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const fur = kit.vertex();
  const outline = kit.outline(OUTLINE);
  const { hipX, shoulderX, shoulderY, headY, hipY } = SANTA_RIG;
  return (
    <group ref={root}>
      {shadow ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <circleGeometry args={[1.3, 24]} />
          <meshBasicMaterial color="#0a1a33" transparent opacity={0.3} depthWrite={false} />
        </mesh>
      ) : null}
      <group ref={hips} position={[0, hipY, 0]}>
        <group ref={legLeft} position={[-hipX, 0, 0]}>
          <mesh geometry={geometries.leg} material={fur} />
          <mesh geometry={geometries.leg} material={outline} />
        </group>
        <group ref={legRight} position={[hipX, 0, 0]}>
          <mesh geometry={geometries.leg} material={fur} />
          <mesh geometry={geometries.leg} material={outline} />
        </group>
        <group ref={upper}>
          <mesh geometry={geometries.torso} material={fur} />
          <mesh geometry={geometries.torso} material={outline} />
          <group ref={head} position={[0, headY - hipY, 0.05]}>
            <mesh ref={headMesh} geometry={geometries.heads.jolly} material={fur} />
            <mesh ref={headOutline} geometry={geometries.heads.jolly} material={outline} />
          </group>
          <group ref={armLeft} position={[-shoulderX, shoulderY - hipY, 0]}>
            <mesh geometry={geometries.arm} material={fur} />
            <mesh geometry={geometries.arm} material={outline} />
          </group>
          <group ref={armRight} position={[shoulderX, shoulderY - hipY, 0]}>
            <mesh geometry={geometries.arm} material={fur} />
            <mesh geometry={geometries.arm} material={outline} />
          </group>
        </group>
      </group>
    </group>
  );
}
