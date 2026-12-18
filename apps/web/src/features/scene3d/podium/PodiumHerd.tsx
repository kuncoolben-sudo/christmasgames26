import { createRef, useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Reindeer } from '../characters/Reindeer';
import type { RacerComponent, RacerHandle } from '../characters/racer';
import type { PodiumLayout, PodiumTeam } from './podium-layout';
import { cheerPose, proudPose } from './podium-pose';

const MAX_STEP_SECONDS = 0.05;

export interface PodiumHerdProps {
  teams: readonly PodiumTeam[];
  layout: PodiumLayout;
  animate: boolean;
  still: boolean;
  /** Who celebrates: game 1's reindeer (the default) or game 2's block characters. */
  Racer?: RacerComponent;
}

/** The ten teams, each in its place from the layout, bouncing with joy (winners on the steps the most). */
export function PodiumHerd({ teams, layout, animate, still, Racer = Reindeer }: PodiumHerdProps) {
  const invalidate = useThree((state) => state.invalidate);
  const handles = useMemo<RefObject<RacerHandle | null>[]>(
    () => teams.map(() => createRef<RacerHandle>()),
    [teams],
  );
  const clock = useRef(0);

  const place = useCallback(
    (time: number) => {
      teams.forEach((team, index) => {
        const racer = handles[index]?.current;
        if (!racer) return;
        const winner = layout.nobody ? false : team.rank <= 3 && team.score > 0;
        racer.apply(still ? proudPose() : cheerPose(index, time, winner));
      });
    },
    [teams, handles, layout, still],
  );

  useLayoutEffect(() => {
    teams.forEach((team, index) => {
      const root = handles[index]?.current?.root;
      const slot = layout.slots.get(team.teamId);
      if (!root || !slot) return;
      root.position.set(...slot.position);
      root.rotation.y = slot.yaw;
    });
    place(clock.current);
    invalidate();
  }, [teams, handles, layout, place, invalidate]);

  useFrame((_, delta) => {
    if (!animate || still) return;
    clock.current += Math.min(delta, MAX_STEP_SECONDS);
    place(clock.current);
  });

  return (
    <group>
      {teams.map((team, index) => (
        <Racer key={team.teamId} ref={handles[index]} color={team.color} emoji={team.emoji} />
      ))}
    </group>
  );
}
