import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import type { BufferGeometry, Group, Mesh } from 'three';
import { useToonKit } from '../core/toon-kit';
import {
  buildReindeerBody,
  buildReindeerHead,
  buildReindeerLeg,
  buildReindeerSaddle,
  buildReindeerScarf,
  REINDEER_RIG,
} from './reindeer-geometry';
import { bodyHeight, legAngles, type ReindeerPose } from './pose';
import { TeamBadge } from './TeamBadge';

/** The reindeer's outline is this wide (world units). */
const OUTLINE = 0.034;

interface ReindeerGeometries {
  body: BufferGeometry;
  head: BufferGeometry;
  leg: BufferGeometry;
  saddle: BufferGeometry;
  scarf: BufferGeometry;
}

let shared: ReindeerGeometries | undefined;
/** Built once and shared by all ten reindeer (and by every canvas): the team's colour is in the material, not here. */
function reindeerGeometries(): ReindeerGeometries {
  shared ??= {
    body: buildReindeerBody(),
    head: buildReindeerHead(),
    leg: buildReindeerLeg(),
    saddle: buildReindeerSaddle(),
    scarf: buildReindeerScarf(),
  };
  return shared;
}

export interface ReindeerHandle {
  /** The reindeer as a whole: place it in the scene (position, turn, scale). */
  readonly root: Group | null;
  /** Poses the body, head and legs. Cheap enough to call every frame. */
  apply(pose: ReindeerPose): void;
}

export interface ReindeerProps {
  /** The team's colour: the saddle band, the blanket and the scarf. */
  color: string;
  emoji: string;
  /** Show the team's round emoji sign above the head. */
  badge?: boolean;
  ref?: Ref<ReindeerHandle>;
}

/** One cartoon reindeer in its team's colours: a toon-shaded, outlined model that is posed from outside, per frame. */
export function Reindeer({ color, emoji, badge = true, ref }: ReindeerProps) {
  const kit = useToonKit();
  const geometries = useMemo(() => reindeerGeometries(), []);
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const head = useRef<Group>(null);
  const shadow = useRef<Mesh>(null);
  const legs = {
    frontLeft: useRef<Group>(null),
    frontRight: useRef<Group>(null),
    backLeft: useRef<Group>(null),
    backRight: useRef<Group>(null),
  };

  useImperativeHandle(
    ref,
    () => ({
      get root() {
        return root.current;
      },
      apply(pose) {
        const bodyGroup = body.current;
        if (!bodyGroup) return;
        bodyGroup.position.y = bodyHeight(pose);
        bodyGroup.rotation.z = pose.gallop * 0.05 * Math.sin(pose.stride + 0.5) - pose.cheer * 0.3;
        const stretch = 1 / Math.sqrt(pose.squash);
        bodyGroup.scale.set(stretch, pose.squash, stretch);
        if (head.current) {
          head.current.rotation.z =
            pose.head * 0.32 +
            pose.gallop * 0.12 * Math.sin(pose.stride * 2) +
            (1 - pose.gallop) * 0.05 * Math.sin(pose.idle * 0.7) -
            pose.cheer * 0.25;
        }
        const angles = legAngles(pose);
        for (const key of Object.keys(legs) as (keyof typeof legs)[]) {
          const leg = legs[key].current;
          if (leg) leg.rotation.z = angles[key];
        }
        if (shadow.current) shadow.current.scale.setScalar(Math.max(0.5, 1 - pose.lift * 0.45));
      },
    }),
    // The refs never change; the handle must stay the same object for the scene's whole life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const fur = kit.vertex();
  const outline = kit.outline(OUTLINE);
  const team = kit.toon(color);
  const { hipX, hipY, hipZ, neckX, neckY, badgeY } = REINDEER_RIG;
  const legSpots = [
    ['frontLeft', hipX, hipZ],
    ['frontRight', hipX, -hipZ],
    ['backLeft', -hipX, hipZ],
    ['backRight', -hipX, -hipZ],
  ] as const;

  return (
    <group ref={root}>
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} scale={[1, 1, 1]}>
        <circleGeometry args={[0.78, 20]} />
        <meshBasicMaterial color="#0a1a33" transparent opacity={0.3} depthWrite={false} />
      </mesh>
      <group ref={body}>
        <mesh geometry={geometries.body} material={fur} />
        <mesh geometry={geometries.body} material={outline} />
        <mesh geometry={geometries.saddle} material={team} />
        <group ref={head} position={[neckX, neckY, 0]}>
          <mesh geometry={geometries.head} material={fur} />
          <mesh geometry={geometries.head} material={outline} />
          <mesh geometry={geometries.scarf} material={team} />
        </group>
        {legSpots.map(([key, x, z]) => (
          <group key={key} ref={legs[key]} position={[x, hipY, z]}>
            <mesh geometry={geometries.leg} material={fur} />
            <mesh geometry={geometries.leg} material={outline} />
          </group>
        ))}
      </group>
      {badge ? <TeamBadge emoji={emoji} color={color} position={[0, badgeY, 0]} /> : null}
    </group>
  );
}
