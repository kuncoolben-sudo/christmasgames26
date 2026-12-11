import { usePrefersReducedMotion } from '../../../lib/hooks';
import { endingVariantFor } from '../../cinematics/scripts';
import type { SceneProps } from '../scene-manager';
import { EndingFilm } from './EndingFilm';

/**
 * The ending film as a game scene: Santa forgives the Grinch and Christmas is restored. Which telling it is (the Grinch beaten
 * or only worn out) follows the boss's strength, the same rule that picks the script, so the picture and the captions agree.
 */
export default function EndingScene({ view, story, paused, onReady, onContextLost }: SceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <EndingFilm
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
