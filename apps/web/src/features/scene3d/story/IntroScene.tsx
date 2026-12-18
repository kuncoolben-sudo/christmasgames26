import type { ComponentType } from 'react';
import type { GameId } from '@reindeer/shared';
import { usePrefersReducedMotion } from '../../../lib/hooks';
import type { SceneProps } from '../scene-manager';
import { IntroFilm, type FilmProps } from './IntroFilm';
import { NewYearIntroFilm } from './new-year/NewYearIntroFilm';

/** Each game's opening film: game 1's Grinch steals the presents, game 2's Gloomy stops the clock. */
const INTRO_FILMS: Readonly<Record<GameId, ComponentType<FilmProps>>> = {
  christmas: IntroFilm,
  new_year: NewYearIntroFilm,
};

/**
 * The opening film as a game scene: the story of the game being played, ending with the ten teams called to the race. A
 * pure drawing of the choreography at the film's time; the captions and the sound come from the same director over the
 * picture, so they carry on if this scene fails.
 */
export default function IntroScene({ view, story, paused, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  const Film = INTRO_FILMS[view.game];
  return (
    <Film
      teams={view.teams}
      director={story}
      paused={paused}
      reducedMotion={reducedMotion}
      onReady={onReady}
      onContextLost={onContextLost}
    />
  );
}
