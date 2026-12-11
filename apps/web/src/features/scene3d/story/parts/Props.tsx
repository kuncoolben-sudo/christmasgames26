import { useEffect, useMemo } from 'react';
import { useToonKit } from '../../core/toon-kit';
import { buildPresent, buildPresentsPile, PRESENT_COLORS } from '../../scenery/presents';
import { Staged, type ActorTrack } from '../stage/actors';
import type { Placement } from '../stage/placement';

/** One wrapped present that flies, in the colour its number picks. */
export function PresentActor({ track, index }: { track: ActorTrack<Placement>; index: number }) {
  const kit = useToonKit();
  const color = PRESENT_COLORS[index % PRESENT_COLORS.length] ?? PRESENT_COLORS[0];
  const geometry = useMemo(() => buildPresent(color), [color]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <Staged track={track}>
      <mesh geometry={geometry} material={kit.vertex()} position={[0, -0.35, 0]} />
      <mesh geometry={geometry} material={kit.outline(0.03)} position={[0, -0.35, 0]} />
    </Staged>
  );
}

/** The heap of presents: the stolen load, shrinking as the Grinch stuffs them away. */
export function PileActor({ track }: { track: ActorTrack<Placement> }) {
  const kit = useToonKit();
  const geometry = useMemo(() => buildPresentsPile(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <Staged track={track}>
      <mesh geometry={geometry} material={kit.vertex()} />
      <mesh geometry={geometry} material={kit.outline(0.05)} />
    </Staged>
  );
}

/** The Grinch's giant snowball. */
export function SnowballActor({ track }: { track: ActorTrack<Placement> }) {
  const kit = useToonKit();
  return (
    <Staged track={track}>
      <mesh material={kit.toon('#ffffff')}>
        <icosahedronGeometry args={[0.9, 2]} />
      </mesh>
      <mesh material={kit.outline(0.06)}>
        <icosahedronGeometry args={[0.9, 2]} />
      </mesh>
    </Staged>
  );
}
