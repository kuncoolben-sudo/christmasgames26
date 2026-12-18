import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BOSS_MAX_HP } from '@reindeer/shared';
import { Gloomy, type GloomyHandle } from '../characters/Gloomy';
import { gloomyPose, keptForHp } from '../characters/gloomy-pose';
import type { Block } from '../core/blocks';
import { useToonKit } from '../core/toon-kit';
import { FROZEN_AT, lampBlocks } from '../scenery/block-town';
import { BlockTown } from '../scenery/BlockTown';
import { ClockTower } from '../scenery/ClockTower';
import type { FinishProps } from './race-worlds';

/** Gloomy hovers over the end of the track, in front of the clock tower he has frozen. */
const GLOOMY_SPOT = [12.7, -0.12, 1.3] as const;
const GLOOMY_SCALE = 0.82;
/** He turns to watch the race come in from the left. */
const GLOOMY_TURN = -0.5;
const TOWER = { position: [14.7, -0.62, -3.1], scale: 0.56 } as const;

/**
 * Game 2's finish: the town's clock tower, stopped at one minute to midnight, and Gloomy raining over the square in front of
 * it — grumpy while the race is on; after the battle beaten (sunk, seeing stars) or worn out (small and sad).
 */
export function TowerFinish({ battleOver, hp, animate, still }: FinishProps) {
  const kit = useToonKit();
  const handle = useRef<GloomyHandle>(null);
  const clock = useRef(0);
  const invalidate = useThree((state) => state.invalidate);
  const lamps = useMemo<Block[]>(
    () => [...lampBlocks(10.6, -1.2, -0.62, 2.2), ...lampBlocks(10.9, 3.6, -0.62, 2.2)],
    [],
  );

  const beaten = battleOver && hp === 0;
  const worn = battleOver && hp > 0;

  const place = (time: number) => {
    handle.current?.apply(
      gloomyPose({
        time,
        mood: beaten ? 'dizzy' : worn ? 'sad' : 'grumpy',
        down: beaten ? 1 : 0,
        kept: battleOver ? keptForHp(hp, BOSS_MAX_HP) : 1,
        keptBefore: battleOver ? keptForHp(hp, BOSS_MAX_HP) : 1,
        rain: beaten ? 0 : worn ? 0.35 : 1,
      }),
    );
  };

  useLayoutEffect(() => {
    const root = handle.current?.root;
    if (root) {
      root.position.set(...GLOOMY_SPOT);
      root.scale.setScalar(GLOOMY_SCALE);
      root.rotation.y = GLOOMY_TURN;
    }
    place(clock.current);
    invalidate();
    // `place` only reads the props listed here and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beaten, worn, hp, still, invalidate]);

  useFrame((_, delta) => {
    if (!animate || still) return;
    clock.current += Math.min(delta, 0.05);
    place(clock.current);
  });

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[12.6, -0.58, 0.6]}
        scale={[3.2, 2, 1]}
        material={kit.toon('#d8cfc1')}
      >
        <circleGeometry args={[1, 28]} />
      </mesh>
      <ClockTower position={TOWER.position} scale={TOWER.scale} minutes={FROZEN_AT} />
      <BlockTown blocks={lamps} />
      <Gloomy ref={handle} />
    </group>
  );
}
