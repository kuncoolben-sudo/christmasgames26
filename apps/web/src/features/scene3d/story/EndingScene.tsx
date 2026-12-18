import type { ComponentType } from 'react';
import type { GameId } from '@reindeer/shared';
import { usePrefersReducedMotion } from '../../../lib/hooks';
import { endingVariantFor } from '../../cinematics/scripts';
import type { SceneProps } from '../scene-manager';
import { EndingFilm } from './EndingFilm';
import type { FilmProps } from './IntroFilm';
import { NewYearEndingFilm } from './new-year/NewYearEndingFilm';

/** Each game's ending film: game 1's Santa forgives the Grinch, game 2's Grandpa Tock gives Gloomy a party hat. */
const ENDING_FILMS: Readonly<Record<GameId, ComponentType<FilmProps>>> = {
  christmas: EndingFilm,
  new_year: NewYearEndingFilm,
};

/**
 * The ending film as a game scene: the villain forgiven and the holiday restored. Which telling it is (the villain beaten
 * or only worn out) follows the boss's strength, the same rule that picks the script, so the picture and the captions agree.
 */
export default function EndingScene({ view, story, paused, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  const Film = ENDING_FILMS[view.game];
  return (
    <Film
      teams={view.teams}
      variant={endingVariantFor(view)}
      director={story}
      paused={paused}
      reducedMotion={reducedMotion}
      onReady={onReady}
      onContextLost={onContextLost}
    />
  );
}
