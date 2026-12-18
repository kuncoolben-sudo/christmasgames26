import { Lair } from './Lair';
import { LairGrinch } from './LairGrinch';
import type { FinishProps } from './race-worlds';

/** Game 1: the Grinch's lair at the end of a snowy track. */
export function ChristmasFinish({ battleOver, hp, animate, still }: FinishProps) {
  return (
    <Lair>
      <LairGrinch
        down={battleOver && hp === 0}
        slump={battleOver && hp > 0}
        gloat={!battleOver}
        animate={animate}
        still={still}
      />
    </Lair>
  );
}
