import { useMemo } from 'react';
import { BlockTown } from '../../scenery/BlockTown';
import type { Placement } from '../stage/placement';
import { Staged, type ActorTrack } from '../stage/actors';
import { partyHatBlocks } from './rainbow';

/** The party hat Grandpa Tock gives Gloomy: three stacked blocks and a pom, carried, thrown and worn as `track` says. */
export function PartyHat({ track }: { track: ActorTrack<Placement> }) {
  const blocks = useMemo(() => partyHatBlocks(), []);
  return (
    <Staged track={track}>
      <BlockTown blocks={blocks} outline={0.03} />
    </Staged>
  );
}
