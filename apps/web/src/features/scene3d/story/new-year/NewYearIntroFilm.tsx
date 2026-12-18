import { textFor } from '../../../../i18n/game-text';
import { NEW_YEAR_INTRO_SCRIPT } from '../../../cinematics/scripts';
import type { FilmProps } from '../IntroFilm';
import { StoryStage } from '../stage/StoryStage';
import { NEW_YEAR_INTRO } from './ny-intro';
import { NewYearIntroStage } from './NewYearIntroStage';

/** Game 2's night: a little more violet than game 1's. */
export const NEW_YEAR_NIGHT = '#151a4d';

/** Game 2's opening film, drawn at the director's time: Gloomy stops the clock and the ten teams are called. */
export function NewYearIntroFilm({
  teams,
  director,
  paused,
  reducedMotion,
  onReady,
  onContextLost,
}: FilmProps) {
  return (
    <StoryStage
      label={textFor('new_year')('story.intro.label')}
      script={NEW_YEAR_INTRO_SCRIPT}
      director={director}
      paused={paused}
      reducedMotion={reducedMotion}
      camera={NEW_YEAR_INTRO.camera}
      dim={NEW_YEAR_INTRO.dim}
      night={NEW_YEAR_NIGHT}
      onReady={onReady}
      onContextLost={onContextLost}
    >
      <NewYearIntroStage teams={teams} />
    </StoryStage>
  );
}
