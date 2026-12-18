import { createRef, useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PublicTeamView } from '@reindeer/shared';
import { Reindeer } from '../characters/Reindeer';
import type { RacerComponent, RacerHandle } from '../characters/racer';
import { standing } from '../characters/pose';
import type { BattleDirector } from './BattleDirector';
import type { BattlePlan } from './battle';
import { throwPulse, throwTimes } from './battle';
import { squadSlot } from './arena-layout';

const MAX_STEP_SECONDS = 0.05;

export interface SquadProps {
  /** The ten teams in team order. */
  teams: readonly PublicTeamView[];
  plan: BattlePlan | null;
  director: BattleDirector;
  animate: boolean;
  still: boolean;
  /** Who stands in the arc: game 1's reindeer (the default) or game 2's block characters. */
  Racer?: RacerComponent;
}

/** The ten teams in their arc: they breathe while they wait and rear up (or throw up their arms) as they throw or cheer. */
export function Squad({ teams, plan, director, animate, still, Racer = Reindeer }: SquadProps) {
  const invalidate = useThree((state) => state.invalidate);
  const handles = useMemo<RefObject<RacerHandle | null>[]>(
    () => teams.map(() => createRef<RacerHandle>()),
    [teams],
  );
  const times = useMemo(() => (plan ? throwTimes(plan) : new Map<string, number>()), [plan]);
  const clock = useRef(0);

  const place = useCallback(
    (time: number, round: number) => {
      teams.forEach((team, index) => {
        const racer = handles[index]?.current;
        if (!racer) return;
        const pulse = throwPulse(times.get(team.id) ?? null, round);
        racer.apply(
          standing({
            idle: time * 1.7 + index * 0.9,
            cheer: pulse * 0.85,
            lift: pulse * 0.32,
            head: pulse * 0.7,
          }),
        );
      });
    },
    [teams, handles, times],
  );

  // Put every team in its place once; they never move from there.
  useLayoutEffect(() => {
    teams.forEach((_team, index) => {
      const root = handles[index]?.current?.root;
      const slot = squadSlot(index);
      if (!root) return;
      root.position.set(...slot.position);
      root.rotation.y = slot.yaw;
    });
    place(0, 0);
    invalidate();
  }, [teams, handles, place, invalidate]);

  useFrame((_, delta) => {
    if (!animate || still) return;
    clock.current += Math.min(delta, MAX_STEP_SECONDS);
    place(clock.current, plan ? director.elapsed() : 0);
  });

  return (
    <group>
      {teams.map((team, index) => (
        <Racer key={team.id} ref={handles[index]} color={team.color} emoji={team.emoji} />
      ))}
    </group>
  );
}
