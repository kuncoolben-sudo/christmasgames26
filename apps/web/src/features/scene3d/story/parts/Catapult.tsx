import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import { useToonKit } from '../../core/toon-kit';
import { buildCatapultArm, buildCatapultBase, CATAPULT_PIVOT } from '../props/catapult-geometry';
import { applyPlacement, type Placement } from '../stage/placement';
import { useStageFrame } from '../stage/stage-time';

export interface CatapultState {
  placement: Placement;
  /** The arm's angle about the pivot (radians): 0 = flung forward and up … negative = wound back. */
  arm: number;
}

/** The Grinch's snowball catapult: a wooden frame and a throwing arm that swings on its pivot. */
export function Catapult({ track }: { track: (time: number) => CatapultState }) {
  const kit = useToonKit();
  const base = useMemo(() => buildCatapultBase(), []);
  const arm = useMemo(() => buildCatapultArm(), []);
  useEffect(
    () => () => {
      base.dispose();
      arm.dispose();
    },
    [base, arm],
  );
  const root = useRef<Group>(null);
  const swing = useRef<Group>(null);

  const apply = useCallback(
    (time: number) => {
      const state = track(time);
      if (root.current) applyPlacement(root.current, state.placement);
      if (swing.current) swing.current.rotation.z = state.arm;
    },
    [track],
  );
  useStageFrame(apply);

  const paint = kit.vertex();
  const outline = kit.outline(0.04);
  return (
    <group ref={root}>
      <mesh geometry={base} material={paint} />
      <mesh geometry={base} material={outline} />
      <group ref={swing} position={[CATAPULT_PIVOT.x, CATAPULT_PIVOT.y, CATAPULT_PIVOT.z]}>
        <mesh geometry={arm} material={paint} />
        <mesh geometry={arm} material={outline} />
      </group>
    </group>
  );
}
