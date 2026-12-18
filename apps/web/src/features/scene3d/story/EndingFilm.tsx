import { textFor } from '../../../i18n/game-text';
import { endingScript } from '../../cinematics/scripts';
import { endingDirection } from './choreography/ending';
import { EndingStage } from './EndingStage';
import type { FilmProps } from './IntroFilm';
import { StoryStage } from './stage/StoryStage';

/** The ending film, drawn at the director's time: Santa forgives the Grinch and Christmas is restored. */
export function EndingFilm({
  teams,
  variant = 'beaten',
  director,
  paused,
  reducedMotion,
  onReady,
  onContextLost,
}: FilmProps) {
  const direction = endingDirection(variant);
  return (
    <StoryStage
      label={textFor('christmas')('story.ending.label')}
      script={endingScript(variant)}
      director={director}
      paused={paused}
      reducedMotion={reducedMotion}
      camera={direction.camera}
      dim={direction.dim}
      onReady={onReady}
      onContextLost={onContextLost}
    >
      <EndingStage teams={teams} variant={variant} snowing={!paused && !reducedMotion} />
    </StoryStage>
  );
}
