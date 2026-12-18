import type { EndingVariant } from '../../../cinematics/scripts';
import { BlockBuddy } from '../../characters/BlockBuddy';
import { DizzyStars } from '../parts/DizzyStars';
import { SparkField } from '../parts/SparkField';
import { StoryConfetti } from '../parts/StoryConfetti';
import { StoryGloomy, StoryReindeer, StoryTock } from '../stage/actors';
import { NEW_YEAR_ENDINGS, PARTY_CONFETTI } from './ny-ending';
import type { NewYearStageProps } from './NewYearIntroStage';
import { NewYearTown, StoryClockTower } from './NewYearTown';
import { PartyHat } from './PartyHat';
import { Rainbow } from './Rainbow';

export interface NewYearEndingStageProps extends NewYearStageProps {
  variant: EndingVariant;
}

/**
 * Everything game 2's ending shows, placed and moved by `NEW_YEAR_ENDINGS[variant]`: the town and its clock (frozen, then
 * ticking to midnight), Gloomy getting his party hat and turning into a rainbow, the fireworks he lets go, Grandpa Tock and
 * the ten teams counting down, then the New Year's fireworks and confetti.
 */
export function NewYearEndingStage({ teams, variant }: NewYearEndingStageProps) {
  const direction = NEW_YEAR_ENDINGS[variant];
  return (
    <>
      <NewYearTown />
      <StoryClockTower track={direction.clock} />
      <Rainbow reveal={direction.rainbowReveal} />
      <SparkField capacity={direction.releasedCapacity} size={1.1} spark={direction.released} />
      <SparkField capacity={direction.midnightCapacity} size={1.1} spark={direction.midnight} />
      <StoryGloomy track={direction.gloomy} />
      <DizzyStars track={direction.stars} />
      <PartyHat track={direction.hat} />
      <StoryTock track={direction.tock} />
      {direction.team.map((track, index) => {
        const team = teams[index];
        return (
          <StoryReindeer
            key={team?.id ?? index}
            Racer={BlockBuddy}
            track={track}
            color={team?.color ?? '#9aa7b8'}
            emoji={team?.emoji ?? '🎉'}
          />
        );
      })}
      {direction.quietTeam.map((track, index) => {
        const team = teams[index];
        return (
          <StoryReindeer
            key={`quiet-${team?.id ?? index}`}
            Racer={BlockBuddy}
            track={track}
            color={team?.color ?? '#9aa7b8'}
            emoji={team?.emoji ?? '🎉'}
            badge={false}
          />
        );
      })}
      <StoryConfetti area={PARTY_CONFETTI} age={direction.confettiAge} />
    </>
  );
}
