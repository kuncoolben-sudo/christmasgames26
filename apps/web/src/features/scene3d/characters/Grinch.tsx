import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { MeshToonMaterial, type BufferGeometry, type Group, type Mesh } from 'three';
import { useToonKit } from '../core/toon-kit';
import {
  buildGrinchArm,
  buildGrinchBody,
  buildGrinchHead,
  GRINCH_RIG,
  type GrinchMood,
} from './grinch-geometry';
import { grinchTransform, type GrinchPose } from './grinch-pose';

const OUTLINE = 0.045;
const FLASH_COLOR = '#ff5a3c';

interface GrinchGeometries {
  body: BufferGeometry;
  /** One head per mood, built the first time that face is needed. */
  head: (mood: GrinchMood) => BufferGeometry;
  arm: BufferGeometry;
}

let shared: GrinchGeometries | undefined;
function grinchGeometries(): GrinchGeometries {
  if (!shared) {
    const heads = new Map<GrinchMood, BufferGeometry>();
    shared = {
      body: buildGrinchBody(),
      head: (mood) => {
        let head = heads.get(mood);
        if (!head) {
          head = buildGrinchHead(mood);
          heads.set(mood, head);
        }
        return head;
      },
      arm: buildGrinchArm(),
    };
  }
  return shared;
}

export interface GrinchHandle {
  /** The Grinch as a whole: place him in the scene. */
  readonly root: Group | null;
  apply(pose: GrinchPose): void;
}

export interface GrinchProps {
  ref?: Ref<GrinchHandle>;
}

/** The Grinch: posed from outside, per frame, like the reindeer. His fur has its own material so it can flash red when hit. */
export function Grinch({ ref }: GrinchProps) {
  const kit = useToonKit();
  const geometries = useMemo(() => grinchGeometries(), []);
  const fur = useMemo(
    () => new MeshToonMaterial({ vertexColors: true, gradientMap: kit.gradient }),
    [kit],
  );
  useEffect(() => () => fur.dispose(), [fur]);

  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const head = useRef<Group>(null);
  const armLeft = useRef<Group>(null);
  const armRight = useRef<Group>(null);
  const headMesh = useRef<Mesh>(null);
  const headOutline = useRef<Mesh>(null);
  const mood = useRef<GrinchMood>('scheming');

  useImperativeHandle(
    ref,
    () => ({
      get root() {
        return root.current;
      },
      apply(pose) {
        const t = grinchTransform(pose);
        const bodyGroup = body.current;
        if (!bodyGroup) return;
        bodyGroup.position.y = t.bodyY;
        bodyGroup.rotation.x = t.bodyTiltX;
        bodyGroup.scale.set(...t.bodyScale);
        if (head.current) {
          head.current.rotation.x = t.headTiltX;
          head.current.rotation.z = t.headTiltZ;
        }
        if (armLeft.current) armLeft.current.rotation.set(t.armLeftX, 0, t.armLeftZ);
        if (armRight.current) armRight.current.rotation.set(t.armRightX, 0, t.armRightZ);
        if (pose.mood !== mood.current) {
          mood.current = pose.mood;
          const face = geometries.head(pose.mood);
          if (headMesh.current) headMesh.current.geometry = face;
          if (headOutline.current) headOutline.current.geometry = face;
        }
        fur.emissive.set(FLASH_COLOR).multiplyScalar(t.flash * 0.7);
      },
    }),
    // The refs and the material never change for the life of the component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const outline = kit.outline(OUTLINE);
  const { headY, shoulderX, shoulderY } = GRINCH_RIG;
  return (
    <group ref={root}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <circleGeometry args={[1.35, 24]} />
        <meshBasicMaterial color="#0a1a33" transparent opacity={0.3} depthWrite={false} />
      </mesh>
      <group ref={body}>
        <mesh geometry={geometries.body} material={fur} />
        <mesh geometry={geometries.body} material={outline} />
        <group ref={head} position={[0, headY, 0.05]}>
          <mesh ref={headMesh} geometry={geometries.head('scheming')} material={fur} />
          <mesh ref={headOutline} geometry={geometries.head('scheming')} material={outline} />
        </group>
        <group ref={armLeft} position={[-shoulderX, shoulderY, 0]}>
          <mesh geometry={geometries.arm} material={fur} />
          <mesh geometry={geometries.arm} material={outline} />
        </group>
        <group ref={armRight} position={[shoulderX, shoulderY, 0]}>
          <mesh geometry={geometries.arm} material={fur} />
          <mesh geometry={geometries.arm} material={outline} />
        </group>
      </group>
    </group>
  );
}
