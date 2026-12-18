import { createRef, useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { RacerComponent, RacerHandle } from '../characters/racer';
import { Reindeer } from '../characters/Reindeer';
import type { LaneInfo } from './lanes';
import { poseAt } from './herd-pose';
import { laneY, laneZ, trackToX } from './track-layout';

/** The reindeer are a little smaller than life, so the antlers of one lane do not poke into the next. */
const HERD_SCALE = 0.9;
/** A frame longer than this is counted as this long: a slow first frame must not skip the start of the run. */
const MAX_STEP_SECONDS = 0.05;

export interface HerdProps {
  lanes: readonly LaneInfo[];
  /** A race screen: the reindeer run from where they were to where they are now. Otherwise they simply stand there. */
  racing: boolean;
  /** Advance the clock (`false` while the game is paused: the herd freezes where it is). */
  animate: boolean;
  /** Reduced motion: no running at all, everybody is shown where they finished. */
  still: boolean;
  /** Who runs: game 1's reindeer (the default) or game 2's block characters. */
  Racer?: RacerComponent;
  /** How far the runners are turned towards the camera (radians about y). */
  yaw?: number;
}

/**
 * The ten runners in their lanes. They are moved and posed straight from the frame loop (no React state per frame): the
 * run is a pure function of time (`run-timeline.ts`), so the same published race always plays the same way.
 */
export function Herd({ lanes, racing, animate, still, Racer = Reindeer, yaw = 0 }: HerdProps) {
  const invalidate = useThree((state) => state.invalidate);
  const handles = useMemo<RefObject<RacerHandle | null>[]>(
    () => lanes.map(() => createRef<RacerHandle>()),
    [lanes],
  );
  const clock = useRef(0);

  const place = useCallback(
    (t: number) => {
      lanes.forEach((lane, i) => {
        const root = handles[i]?.current?.root;
        if (!root) return;
        const { position, pose } = poseAt(lane, racing, t);
        root.position.set(trackToX(position), laneY(lane.lane), laneZ(lane.lane));
        root.scale.setScalar(HERD_SCALE);
        root.rotation.y = yaw;
        handles[i]?.current?.apply(pose);
      });
    },
    [lanes, handles, racing, yaw],
  );

  // A new race (or reduced motion): start the leg over — or, without motion, show the end of it.
  useLayoutEffect(() => {
    clock.current = 0;
    place(still ? Number.POSITIVE_INFINITY : 0);
    invalidate();
  }, [place, still, invalidate]);

  useFrame((_, delta) => {
    if (!animate || still) return;
    clock.current += Math.min(delta, MAX_STEP_SECONDS);
    place(clock.current);
  });

  return (
    <group>
      {lanes.map((lane, i) => (
        <Racer key={lane.teamId} ref={handles[i]} color={lane.color} emoji={lane.emoji} />
      ))}
    </group>
  );
}
