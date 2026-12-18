import { useCallback, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { SparkField } from '../story/parts/SparkField';
import { BURST_POINTS, type SparkState } from '../story/props/sparks';
import { StageTimeContext } from '../story/stage/stage-time';
import { skyBursts, skySpark } from './midnight-plaza';

const MAX_STEP_SECONDS = 0.05;
/** The moment a still picture shows (reduced motion, a paused game): two bursts open over the roofs. */
const STILL_AT = 2.35;

/**
 * Fireworks over the town, round and round (game 2's podium): the films' spark maths (`burstSpark`) on a clock of its own
 * that loops, in one draw call. Still when `animate` is off.
 */
export function SkyFireworks({ animate }: { animate: boolean }) {
  const bursts = useMemo(() => skyBursts(), []);
  const clock = useRef(STILL_AT);
  const now = useCallback(() => clock.current, []);
  const spark = useCallback(
    (index: number, time: number, out: SparkState) => skySpark(bursts, index, time, out),
    [bursts],
  );
  useFrame((_, delta) => {
    if (animate) clock.current += Math.min(delta, MAX_STEP_SECONDS);
  });
  return (
    <StageTimeContext.Provider value={now}>
      <SparkField capacity={bursts.length * BURST_POINTS} size={1.1} spark={spark} />
    </StageTimeContext.Provider>
  );
}
