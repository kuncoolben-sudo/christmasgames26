import type { PublicTeamView } from '@reindeer/shared';
import { Sky } from '../scenery/Sky';
import { Snowfall } from '../scenery/Snowfall';
import { INTRO, CRASH_PUFF } from './choreography/intro';
import { Catapult } from './parts/Catapult';
import { PileActor, PresentActor, SnowballActor } from './parts/Props';
import { Sack } from './parts/Sack';
import { Sleigh } from './parts/Sleigh';
import { SparkField } from './parts/SparkField';
import { StoryTerrain } from './parts/Terrain';
import { Village } from './parts/Village';
import { puffSpark, trailSpark, type SparkState } from './props/sparks';
import { StoryGrinch, StoryReindeer, StorySanta } from './stage/actors';

/** How many sparkles follow the sleigh, and how many flakes of snow fly up where it lands. */
const TRAIL = 40;
const PUFF = 60;

const TRAIL_COLORS = ['#fff2a8', '#9fe8ff', '#ffffff'] as const;

function trail(index: number, time: number, out: SparkState): string {
  trailSpark(INTRO.sleighPath, index, TRAIL, time, INTRO.trailActive(time), out);
  return TRAIL_COLORS[index % TRAIL_COLORS.length] ?? '#ffffff';
}

function puff(index: number, time: number, out: SparkState): string {
  puffSpark(CRASH_PUFF.origin, index, PUFF, time - CRASH_PUFF.start, out);
  return '#ffffff';
}

/** The colours the four harnessed reindeer wear when no team says otherwise. */
const SPARE: readonly Pick<PublicTeamView, 'color' | 'emoji'>[] = [
  { color: '#e63946', emoji: '⭐' },
  { color: '#f77f00', emoji: '🎁' },
  { color: '#fcbf49', emoji: '🔔' },
  { color: '#2a9d8f', emoji: '🍪' },
];

export interface IntroStageProps {
  /** The ten teams, in team order: the reindeer that rally at the end are theirs. */
  teams: readonly Pick<PublicTeamView, 'id' | 'color' | 'emoji'>[];
  /** Whether the snow keeps falling (not while paused or for reduced motion). */
  snowing: boolean;
}

/** Everything the opening shows, placed and moved by `INTRO`: the village, the sleigh, Santa, the Grinch and the ten reindeer. */
export function IntroStage({ teams, snowing }: IntroStageProps) {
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
      <Village lit={INTRO.lit} />
      <Sleigh track={INTRO.sleigh} />
      <SparkField capacity={TRAIL} size={0.55} spark={trail} />
      <SparkField capacity={PUFF} size={0.9} spark={puff} />
      <StorySanta track={INTRO.santa} />
      {INTRO.flyers.map((track, index) => {
        const team = teams[index] ?? SPARE[index] ?? SPARE[0];
        return (
          <StoryReindeer
            key={`flyer-${index}`}
            track={track}
            color={team?.color ?? '#e63946'}
            emoji={team?.emoji ?? '⭐'}
            badge={false}
          />
        );
      })}
      <StoryGrinch track={INTRO.grinch} />
      <Catapult track={INTRO.catapult} />
      <SnowballActor track={INTRO.snowball} />
      <PileActor track={INTRO.pile} />
      <Sack track={INTRO.sack} />
      {INTRO.presents.map((track, index) => (
        <PresentActor key={`present-${index}`} track={track} index={index} />
      ))}
      {INTRO.team.map((track, index) => {
        const team = teams[index];
        return (
          <StoryReindeer
            key={team?.id ?? `team-${index}`}
            track={track}
            color={team?.color ?? '#9aa7b8'}
            emoji={team?.emoji ?? '🦌'}
          />
        );
      })}
    </>
  );
}
