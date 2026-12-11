import { usePrefersReducedMotion } from '../../../lib/hooks';
import type { SceneProps } from '../scene-manager';
import { IntroFilm } from './IntroFilm';

/**
 * The opening film as a game scene: the Grinch robs Santa and the ten reindeer rally to chase him. A pure drawing of the
 * choreography at the film's time; the captions and the sound come from the same director over the picture, so they carry
 * on if this scene fails.
 */
export default function IntroScene({ view, story, paused, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <IntroFilm
      teams={view.teams}
      director={story}
      paused={paused}
      reducedMotion={reducedMotion}
      onReady={onReady}
      onContextLost={onContextLost}
    />
  );
}
