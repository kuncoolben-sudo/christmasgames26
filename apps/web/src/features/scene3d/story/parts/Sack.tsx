import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import { useToonKit } from '../../core/toon-kit';
import { buildSack } from '../props/sack-geometry';
import { applyPlacement, type Placement } from '../stage/placement';
import { useStageFrame } from '../stage/stage-time';

export interface SackState {
  placement: Placement;
  /** How full it is: 0 flat and empty … 1 stuffed to the top. The sack swells with it. */
  fill: number;
}

/** The Grinch's big sack. It fattens as the presents go in, and wobbles a little (`wobble`, radians) when it is shaken. */
export function Sack({ track }: { track: (time: number) => SackState & { wobble?: number } }) {
  const kit = useToonKit();
  const geometry = useMemo(() => buildSack(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);

  const apply = useCallback(
    (time: number) => {
      const state = track(time);
      if (root.current) applyPlacement(root.current, state.placement);
      const swell = 0.62 + 0.38 * state.fill;
      body.current?.scale.set(swell, 0.8 + 0.2 * state.fill, swell);
      if (body.current) body.current.rotation.z = state.wobble ?? 0;
    },
    [track],
  );
  useStageFrame(apply);

  return (
    <group ref={root}>
      <group ref={body}>
        <mesh geometry={geometry} material={kit.vertex()} />
        <mesh geometry={geometry} material={kit.outline(0.05)} />
      </group>
    </group>
  );
}
