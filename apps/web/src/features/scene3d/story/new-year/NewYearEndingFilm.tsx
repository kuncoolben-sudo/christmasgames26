import { textFor } from '../../../../i18n/game-text';
import type { FilmProps } from '../IntroFilm';
import { StoryStage } from '../stage/StoryStage';
import { NEW_YEAR_ENDINGS } from './ny-ending';
import { NewYearEndingStage } from './NewYearEndingStage';
import { NEW_YEAR_NIGHT } from './NewYearIntroFilm';

/**
 * Game 2's ending film, drawn at the director's time: Grandpa Tock forgives Gloomy, Gloomy turns into a rainbow and lets
 * the fireworks go, the clock starts again and the whole town counts down to the New Year.
 */
export function NewYearEndingFilm({
  teams,
  variant = 'beaten',
  director,
  paused,
  reducedMotion,
  onReady,
  onContextLost,
}: FilmProps) {
  const direction = NEW_YEAR_ENDINGS[variant];
  return (
    <StoryStage
      label={textFor('new_year')('story.ending.label')}
      script={direction.script}
      director={director}
      paused={paused}
      reducedMotion={reducedMotion}
      camera={direction.camera}
      dim={direction.dim}
      night={NEW_YEAR_NIGHT}
      onReady={onReady}
      onContextLost={onContextLost}
    >
      <NewYearEndingStage teams={teams} variant={variant} />
    </StoryStage>
  );
}
