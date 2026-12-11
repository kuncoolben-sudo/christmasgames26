import { useCallback, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Group } from 'three';
import { Grinch, type GrinchHandle } from '../characters/Grinch';
import { grinchPose } from '../characters/grinch-pose';
import { useToonKit } from '../core/toon-kit';
import type { BattleDirector } from './BattleDirector';
import { grinchReaction, type BattlePlan } from './battle';
import { GRINCH_SPOT } from './arena-layout';

const MAX_STEP_SECONDS = 0.05;
const STAR_COUNT = 4;

export interface GrinchActorProps {
  plan: BattlePlan | null;
  director: BattleDirector;
  /** Already beaten before this round (or the battle is over and he lost): lying on his back. */
  down: boolean;
  /** Gloating, arms up (while he waits for the battle to begin). */
  gloat: boolean;
  /** Worn out but standing. */
  slump: boolean;
  animate: boolean;
  still: boolean;
}

/** The Grinch in the arena: gloats while he waits, flinches at every bauble, and topples when his strength runs out. */
export function GrinchActor({
  plan,
  director,
  down: lying,
  gloat,
  slump,
  animate,
  still,
}: GrinchActorProps) {
  const kit = useToonKit();
  const invalidate = useThree((state) => state.invalidate);
  const handle = useRef<GrinchHandle>(null);
  const stars = useRef<Group>(null);
  const clock = useRef(0);

  const place = useCallback(
    (time: number, round: number) => {
      const reaction = grinchReaction(plan, round);
      const down = Math.max(lying ? 1 : 0, reaction.down);
      handle.current?.apply(
        grinchPose({
          idle: time * 1.5,
          hit: reaction.hit,
          down,
          slump: slump ? 1 : 0,
          gloat: gloat ? 0.6 + 0.4 * Math.sin(time * 2.3) : 0,
        }),
      );
      const ring = stars.current;
      if (ring) {
        ring.visible = down > 0.6;
        // The stars circle the head: up in the air while he stands, on the snow once he has fallen.
        ring.position.set(0, 4.2 - 2.3 * down, -2.7 * down);
        ring.children.forEach((star, index) => {
          const angle = time * 3.2 + (index * Math.PI * 2) / STAR_COUNT;
          star.position.set(Math.cos(angle) * 0.85, 0, Math.sin(angle) * 0.5);
          star.rotation.y = time * 4;
        });
      }
    },
    [plan, lying, gloat, slump],
  );

  useLayoutEffect(() => {
    const root = handle.current?.root;
    if (root) root.position.set(...GRINCH_SPOT);
    place(clock.current, plan ? director.elapsed() : 0);
    invalidate();
    // Only a change of what he is doing re-poses him here; the frame loop does the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, invalidate]);

  useFrame((_, delta) => {
    if (!animate || still) return;
    clock.current += Math.min(delta, MAX_STEP_SECONDS);
    place(clock.current, plan ? director.elapsed() : 0);
  });

  const star = kit.flat('#ffd23f');
  return (
    <group>
      <Grinch ref={handle} />
      <group ref={stars} position={[GRINCH_SPOT[0], 4.2, GRINCH_SPOT[2]]} visible={false}>
        {Array.from({ length: STAR_COUNT }, (_, index) => (
          <mesh key={index} material={star}>
            <octahedronGeometry args={[0.17, 0]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
