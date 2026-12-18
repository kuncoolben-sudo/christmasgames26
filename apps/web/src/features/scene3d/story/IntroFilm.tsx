import type { PublicTeamView } from '@reindeer/shared';
import { textFor } from '../../../i18n/game-text';
import type { StoryDirector } from '../../cinematics/director';
import { INTRO_SCRIPT, type EndingVariant } from '../../cinematics/scripts';
import { INTRO } from './choreography/intro';
import { IntroStage } from './IntroStage';
import { StoryStage } from './stage/StoryStage';

export interface FilmProps {
  /** The ten teams, in team order: their reindeer are the ones in the film. */
  teams: readonly Pick<PublicTeamView, 'id' | 'color' | 'emoji'>[];
  /** Which telling of the ending to draw (the opening ignores it). */
  variant?: EndingVariant;
  /** The film's clock (`null` before it begins). */
  director: StoryDirector | null;
  paused: boolean;
  /** Show each shot as one still picture instead of moving. */
  reducedMotion: boolean;
  onReady: () => void;
  onContextLost: (lost: boolean) => void;
}

/** The opening film, drawn at the director's time. The game's scene and the story preview page both play it. */
export function IntroFilm({
  teams,
  director,
  paused,
  reducedMotion,
  onReady,
  onContextLost,
}: FilmProps) {
  return (
    <StoryStage
      label={textFor('christmas')('story.intro.label')}
      script={INTRO_SCRIPT}
      director={director}
      paused={paused}
      reducedMotion={reducedMotion}
      camera={INTRO.camera}
      dim={INTRO.dim}
      onReady={onReady}
      onContextLost={onContextLost}
    >
      <IntroStage teams={teams} snowing={!paused && !reducedMotion} />
    </StoryStage>
  );
}
