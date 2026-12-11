import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import { useToonKit } from '../../core/toon-kit';
import { buildSleigh } from '../props/sleigh-geometry';
import { applyPlacement, type Placement } from '../stage/placement';
import { useStageFrame } from '../stage/stage-time';

export interface SleighState {
  placement: Placement;
  /** The wreck: the runners snapped, the rail splintered. */
  broken: boolean;
}

/** Santa's sleigh — whole, or the wreck it becomes — placed by a track. The model is code-built (docs/ARCHITECTURE.md §9). */
export function Sleigh({ track }: { track: (time: number) => SleighState }) {
  const kit = useToonKit();
  const whole = useMemo(() => buildSleigh(false), []);
  const wreck = useMemo(() => buildSleigh(true), []);
  useEffect(
    () => () => {
      whole.dispose();
      wreck.dispose();
    },
    [whole, wreck],
  );
  const root = useRef<Group>(null);
  const wholeGroup = useRef<Group>(null);
  const wreckGroup = useRef<Group>(null);

  const apply = useCallback(
    (time: number) => {
      const state = track(time);
      if (root.current) applyPlacement(root.current, state.placement);
      if (wholeGroup.current) wholeGroup.current.visible = !state.broken;
      if (wreckGroup.current) wreckGroup.current.visible = state.broken;
    },
    [track],
  );
  useStageFrame(apply);

  const paint = kit.vertex();
  const outline = kit.outline(0.04);
  return (
    <group ref={root}>
      <group ref={wholeGroup}>
        <mesh geometry={whole} material={paint} />
        <mesh geometry={whole} material={outline} />
      </group>
      <group ref={wreckGroup} visible={false}>
        <mesh geometry={wreck} material={paint} />
        <mesh geometry={wreck} material={outline} />
      </group>
    </group>
  );
}
