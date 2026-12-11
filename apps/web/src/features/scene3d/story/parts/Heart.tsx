import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Group, Sprite, SpriteMaterial } from 'three';
import { useToonKit } from '../../core/toon-kit';
import { buildHeart } from '../props/heart-geometry';
import { applyPlacement, type Placement } from '../stage/placement';
import { useStageFrame } from '../stage/stage-time';
import { Glow } from './Glow';

export interface HeartState {
  placement: Placement;
  /** 0 … 1: how brightly it glows (the halo behind it). */
  glow: number;
}

/** The Grinch's heart: plump, red, outlined, with a pink halo that brightens as it grows. */
export function Heart({ track }: { track: (time: number) => HeartState }) {
  const kit = useToonKit();
  const geometry = useMemo(() => buildHeart(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const root = useRef<Group>(null);
  const near = useRef<Sprite>(null);
  const far = useRef<Sprite>(null);

  const apply = useCallback(
    (time: number) => {
      const state = track(time);
      if (root.current) applyPlacement(root.current, state.placement);
      if (near.current) (near.current.material as SpriteMaterial).opacity = 0.9 * state.glow;
      if (far.current) (far.current.material as SpriteMaterial).opacity = 0.45 * state.glow;
    },
    [track],
  );
  useStageFrame(apply);

  return (
    <group ref={root}>
      <Glow ref={far} color="#ff5c8a" size={4.6} position={[0, 0, -0.2]} opacity={0} />
      <Glow ref={near} color="#ffb3c7" size={2.7} position={[0, 0, -0.1]} opacity={0} />
      <mesh geometry={geometry} material={kit.toon('#ff3b6b')} />
      <mesh geometry={geometry} material={kit.outline(0.05)} />
    </group>
  );
}
