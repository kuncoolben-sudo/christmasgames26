import { useCallback, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Group } from 'three';
import { BOSS_MAX_HP } from '@reindeer/shared';
import { Gloomy, type GloomyHandle } from '../characters/Gloomy';
import { gloomyPose } from '../characters/gloomy-pose';
import { useToonKit } from '../core/toon-kit';
import { GRINCH_SPOT } from './arena-layout';
import { grinchReaction } from './battle';
import type { BossActorProps } from './boss-actor';
import { gloomyKnock } from './gloomy-battle';

const MAX_STEP_SECONDS = 0.05;
const STAR_COUNT = 4;

/**
 * Gloomy in the arena (game 2): grumpy and raining while he waits, squeezing his eyes shut at every firework while the
 * blocks it hits fly off him, and sinking to the ground, seeing stars, when his strength runs out. Everything is a function
 * of the published round (`BattleDirector`), like the Grinch's part in game 1.
 */
export function GloomyActor({
  plan,
  director,
  down: lying,
  gloat,
  hp,
  animate,
  still,
}: BossActorProps) {
  const kit = useToonKit();
  const invalidate = useThree((state) => state.invalidate);
  const handle = useRef<GloomyHandle>(null);
  const stars = useRef<Group>(null);
  const clock = useRef(0);

  const place = useCallback(
    (time: number, round: number) => {
      const reaction = grinchReaction(plan, round);
      const down = Math.max(lying ? 1 : 0, reaction.down);
      const knock = gloomyKnock(plan, round, hp, BOSS_MAX_HP);
      handle.current?.apply(
        gloomyPose({
          time,
          hit: reaction.hit,
          down,
          mood: down > 0.5 ? 'dizzy' : reaction.hit > 0.25 ? 'hit' : 'grumpy',
          ...knock,
          ...(still ? { keptBefore: knock.kept, knock: 1 } : {}),
          rain: (1 - down) * (0.35 + 0.65 * knock.kept),
          puff: gloat ? 1.06 + 0.04 * Math.sin(time * 2.3) : 1,
        }),
      );
      const ring = stars.current;
      if (ring) {
        ring.visible = down > 0.6;
        ring.position.set(GRINCH_SPOT[0], 1.8, GRINCH_SPOT[2] + 0.4);
        ring.children.forEach((star, index) => {
          const angle = time * 3.2 + (index * Math.PI * 2) / STAR_COUNT;
          star.position.set(Math.cos(angle) * 1.1, 0, Math.sin(angle) * 0.6);
          star.rotation.y = time * 4;
        });
      }
    },
    [plan, lying, gloat, hp, still],
  );

  useLayoutEffect(() => {
    const root = handle.current?.root;
    // He floats over the spot where the Grinch stands in game 1: the middle of the arena's far end.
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
      <Gloomy ref={handle} />
      <group ref={stars} visible={false}>
        {Array.from({ length: STAR_COUNT }, (_, index) => (
          <mesh key={index} material={star}>
            <octahedronGeometry args={[0.2, 0]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
