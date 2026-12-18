import { useEffect, useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import {
  buildLaneSlabs,
  buildTrackMarkings,
  CHRISTMAS_TRACK,
  type TrackStyle,
} from './track-geometry';

/**
 * The ten lanes with their start line, gold checkpoints, finish and posts, painted the game's way. Two meshes in all (slabs
 * and markings), because each is one merged geometry painted with vertex colours.
 */
export function Track({ trackStyle = CHRISTMAS_TRACK }: { trackStyle?: TrackStyle }) {
  const kit = useToonKit();
  const slabs = useMemo(() => buildLaneSlabs(trackStyle), [trackStyle]);
  const markings = useMemo(() => buildTrackMarkings(trackStyle), [trackStyle]);
  useEffect(
    () => () => {
      slabs.dispose();
      markings.dispose();
    },
    [slabs, markings],
  );
  return (
    <group>
      <mesh geometry={slabs} material={kit.vertex()} />
      <mesh geometry={markings} material={kit.vertex()} />
    </group>
  );
}
