import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import type { Group, Mesh } from 'three';
import { useToonKit } from '../core/toon-kit';
import {
  buildBuddyArm,
  buildBuddyBody,
  buildBuddyHead,
  buildBuddyLeg,
  BUDDY_RIG,
  type BuddyPiece,
} from './block-buddy-geometry';
import { buddyTransform, type BuddyTransform } from './buddy-pose';
import type { RacerHandle, RacerProps } from './racer';
import { TeamBadge } from './TeamBadge';

/** The pieces of a block figure. A figure whose right arm differs (Grandpa Tock holds his watch) gives `armRight`. */
export interface FigureGeometries {
  body: BuddyPiece;
  head: BuddyPiece;
  arm: BuddyPiece;
  armRight?: BuddyPiece;
  leg: BuddyPiece;
}

let shared: FigureGeometries | undefined;
/** Built once and shared by all ten characters (and by every canvas): the team's colour is in the material, not here. */
function buddyGeometries(): FigureGeometries {
  shared ??= {
    body: buildBuddyBody(),
    head: buildBuddyHead(),
    arm: buildBuddyArm(),
    leg: buildBuddyLeg(),
  };
  return shared;
}

function PieceMeshes({ piece, team }: { piece: BuddyPiece; team: string }) {
  const kit = useToonKit();
  return (
    <>
      <mesh geometry={piece.solid} material={kit.vertex()} />
      {piece.team ? <mesh geometry={piece.team} material={kit.toon(team)} /> : null}
      <mesh geometry={piece.outline} material={kit.outline(0)} />
    </>
  );
}

/**
 * A block figure's handle: what every racer has (a root to place, `apply` for the pose numbers), and `applyMove` for a
 * film that moves a limb on its own (Grandpa Tock raising his watch).
 */
export interface FigureHandle extends RacerHandle {
  applyMove(move: BuddyTransform): void;
}

export interface BlockFigureProps {
  geometries: FigureGeometries;
  /** The colour of the pieces drawn in the team's colour (none on a figure without them). */
  color: string;
  emoji: string;
  badge?: boolean;
  /** Typed as a racer's handle so a racer's ref fits; the object it gets is a whole `FigureHandle`. */
  ref?: Ref<RacerHandle>;
}

/**
 * A toon-shaded, outlined blocky figure on the block characters' skeleton (`BUDDY_RIG`), posed from outside per frame:
 * the teams' characters and Grandpa Tock are both one of these.
 */
export function BlockFigure({ geometries, color, emoji, badge = true, ref }: BlockFigureProps) {
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const head = useRef<Group>(null);
  const shadow = useRef<Mesh>(null);
  const armLeft = useRef<Group>(null);
  const armRight = useRef<Group>(null);
  const legLeft = useRef<Group>(null);
  const legRight = useRef<Group>(null);

  useImperativeHandle(
    ref,
    () => {
      const limbs = [
        ['armLeft', armLeft],
        ['armRight', armRight],
        ['legLeft', legLeft],
        ['legRight', legRight],
      ] as const;
      const applyMove = (move: BuddyTransform) => {
        const bodyGroup = body.current;
        if (!bodyGroup) return;
        bodyGroup.position.y = move.bodyY;
        bodyGroup.rotation.z = move.bodyLean;
        bodyGroup.scale.set(...move.bodyScale);
        if (head.current) head.current.rotation.z = move.headTilt;
        for (const [key, limbRef] of limbs) {
          const limb = limbRef.current;
          if (!limb) continue;
          limb.rotation.z = move[key].swing;
          limb.rotation.x = move[key].raise;
        }
        if (shadow.current) shadow.current.scale.setScalar(move.shadow);
      };
      const handle: FigureHandle = {
        get root() {
          return root.current;
        },
        apply(pose) {
          applyMove(buddyTransform(pose));
        },
        applyMove,
      };
      return handle;
    },
    // The refs never change; the handle must stay the same object for the scene's whole life.
    [],
  );

  const { hipY, hipZ, shoulderY, shoulderZ, neckY, badgeY } = BUDDY_RIG;
  return (
    <group ref={root}>
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <circleGeometry args={[0.62, 20]} />
        <meshBasicMaterial color="#0a1a33" transparent opacity={0.3} depthWrite={false} />
      </mesh>
      <group ref={body}>
        <PieceMeshes piece={geometries.body} team={color} />
        <group ref={head} position={[0, neckY, 0]}>
          <PieceMeshes piece={geometries.head} team={color} />
        </group>
        <group ref={armLeft} position={[0, shoulderY, -shoulderZ]}>
          <PieceMeshes piece={geometries.arm} team={color} />
        </group>
        <group ref={armRight} position={[0, shoulderY, shoulderZ]}>
          <PieceMeshes piece={geometries.armRight ?? geometries.arm} team={color} />
        </group>
        <group ref={legLeft} position={[0, hipY, -hipZ]}>
          <PieceMeshes piece={geometries.leg} team={color} />
        </group>
        <group ref={legRight} position={[0, hipY, hipZ]}>
          <PieceMeshes piece={geometries.leg} team={color} />
        </group>
      </group>
      {badge ? <TeamBadge emoji={emoji} color={color} position={[0, badgeY, 0]} /> : null}
    </group>
  );
}

/**
 * One team's block character (game 2): a blocky figure in its team's colour, posed through the same handle and the same
 * pose numbers as game 1's reindeer, so the race, the arena, the podium and the films move either of them.
 */
export function BlockBuddy({ color, emoji, badge = true, ref }: RacerProps) {
  const geometries = useMemo(() => buddyGeometries(), []);
  return (
    <BlockFigure geometries={geometries} color={color} emoji={emoji} badge={badge} ref={ref} />
  );
}
