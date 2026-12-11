import { useEffect, useMemo } from 'react';
import { useToonKit } from '../core/toon-kit';
import { buildLaneSlabs, buildTrackMarkings } from './track-geometry';

/**
 * The ten lanes with their start line, gold checkpoints, finish and candy-cane posts. Two meshes in all (slabs and
 * markings), because each is one merged geometry painted with vertex colours.
 */
export function Track() {
  const kit = useToonKit();
  const slabs = useMemo(() => buildLaneSlabs(), []);
  const markings = useMemo(() => buildTrackMarkings(), []);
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
