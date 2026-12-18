import type { PublicTeamView } from '@reindeer/shared';
import { BlockBuddy } from '../../characters/BlockBuddy';
import { SparkField } from '../parts/SparkField';
import { StoryGloomy, StoryReindeer, StoryTock } from '../stage/actors';
import { NEW_YEAR_INTRO } from './ny-intro';
import { NewYearTown, StoryClockTower } from './NewYearTown';

export interface NewYearStageProps {
  /** The ten teams, in team order: their block characters are the ones in the film. */
  teams: readonly Pick<PublicTeamView, 'id' | 'color' | 'emoji'>[];
}

/**
 * Everything game 2's opening shows, placed and moved by `NEW_YEAR_INTRO`: the town and its clock, the fireworks, Gloomy,
 * Grandpa Tock, the ten teams waiting in the square and the same ten running in for the rally.
 */
export function NewYearIntroStage({ teams }: NewYearStageProps) {
  return (
    <>
      <NewYearTown />
      <StoryClockTower track={NEW_YEAR_INTRO.clock} />
      <SparkField capacity={NEW_YEAR_INTRO.skyCapacity} size={1.1} spark={NEW_YEAR_INTRO.sky} />
      <SparkField
        capacity={NEW_YEAR_INTRO.rocketCapacity}
        size={0.55}
        spark={NEW_YEAR_INTRO.rockets}
      />
      <SparkField capacity={NEW_YEAR_INTRO.frostCapacity} size={0.6} spark={NEW_YEAR_INTRO.frost} />
      <StoryGloomy track={NEW_YEAR_INTRO.gloomy} />
      <StoryTock track={NEW_YEAR_INTRO.tock} />
      {NEW_YEAR_INTRO.crowd.map((track, index) => {
        const team = teams[index];
        return (
          <StoryReindeer
            key={`crowd-${team?.id ?? index}`}
            Racer={BlockBuddy}
            track={track}
            color={team?.color ?? '#9aa7b8'}
            emoji={team?.emoji ?? '🎉'}
            badge={false}
          />
        );
      })}
      {NEW_YEAR_INTRO.team.map((track, index) => {
        const team = teams[index];
        return (
          <StoryReindeer
            key={`team-${team?.id ?? index}`}
            Racer={BlockBuddy}
            track={track}
            color={team?.color ?? '#9aa7b8'}
            emoji={team?.emoji ?? '🎉'}
          />
        );
      })}
    </>
  );
}
