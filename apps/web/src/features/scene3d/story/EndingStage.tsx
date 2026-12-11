import { useMemo } from 'react';
import type { PublicTeamView } from '@reindeer/shared';
import { Sky } from '../scenery/Sky';
import { Snowfall } from '../scenery/Snowfall';
import type { ConfettiArea } from '../podium/confetti';
import type { EndingVariant } from '../../cinematics/scripts';
import { endingDirection } from './choreography/ending';
import { Aurora } from './parts/Aurora';
import { DizzyStars } from './parts/DizzyStars';
import { Heart } from './parts/Heart';
import { PresentActor } from './parts/Props';
import { Sack } from './parts/Sack';
import { Sleigh } from './parts/Sleigh';
import { SparkField } from './parts/SparkField';
import { StoryConfetti } from './parts/StoryConfetti';
import { StoryTerrain } from './parts/Terrain';
import { Village } from './parts/Village';
import { SPARKS_PER_BURST } from './props/sparks';
import { StoryGrinch, StoryReindeer, StorySanta } from './stage/actors';
import { fireworkWriter, glitterWriter } from './stage/ending-sparks';

/** How many glints twinkle round the swelling heart. */
const GLITTER = 70;
/** The confetti falls over the whole row of reindeer in the last shot. */
const CONFETTI_AREA: ConfettiArea = { width: 30, depth: 16, centerZ: 6, top: 16, bottom: 0 };
/** The present Santa gives is red, with the usual gold ribbon (the colour a present's number picks). */
const GIFT_COLOR_INDEX = 0;

export interface EndingStageProps {
  /** The ten teams, in team order: the reindeer of the film are theirs. */
  teams: readonly Pick<PublicTeamView, 'id' | 'color' | 'emoji'>[];
  variant: EndingVariant;
  /** Whether the snow keeps falling (not while paused or for reduced motion). */
  snowing: boolean;
}

/**
 * Everything the ending shows, placed and moved by `endingDirection`: the snowy field with the ring of reindeer, then the
 * village square with the repaired sleigh, the lights, the fireworks, the northern lights and the final row under the tree.
 */
export function EndingStage({ teams, variant, snowing }: EndingStageProps) {
  const direction = endingDirection(variant);

  const firework = useMemo(() => fireworkWriter(direction), [direction]);
  const glitter = useMemo(() => glitterWriter(direction), [direction]);

  return (
    <>
      <Sky />
      <Snowfall
        animate={snowing}
        count={520}
        area={{ width: 90, depth: 70, centerZ: -4, top: 18, bottom: -1 }}
        size={0.2}
      />
      <StoryTerrain />
      <Village lit={direction.lit} />
      <Aurora intensity={direction.aurora} />
      <Sleigh track={direction.sleigh} />
      <Sack track={direction.sack} />
      {direction.presents.map((track, index) => (
        <PresentActor key={`present-${index}`} track={track} index={index} />
      ))}
      <PresentActor track={direction.gift} index={GIFT_COLOR_INDEX} />
      <StorySanta track={direction.santa} />
      <StoryGrinch track={direction.grinch} />
      <DizzyStars track={direction.stars} />
      <Heart track={direction.heart} />
      <SparkField capacity={GLITTER} size={0.42} spark={glitter} />
      <SparkField
        capacity={direction.bursts.length * SPARKS_PER_BURST}
        size={0.85}
        spark={firework}
      />
      {direction.team.map((track, index) => {
        const team = teams[index];
        return (
          <StoryReindeer
            key={team?.id ?? `team-${index}`}
            track={track}
            color={team?.color ?? '#9aa7b8'}
            emoji={team?.emoji ?? '🦌'}
            badge={false}
          />
        );
      })}
      <StoryConfetti area={CONFETTI_AREA} age={direction.confettiAge} />
    </>
  );
}
