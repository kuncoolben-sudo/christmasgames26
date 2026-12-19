import { DEFAULT_GAME_ID, type DisplayView, type GameId } from '@reindeer/shared';
import type { CinematicScript, ScriptId } from '../script';
import { endingScript, type EndingVariant } from './ending';
import { INTRO_SCRIPT } from './intro';
import { endingVideoScript, ENDING_VIDEO } from './ending-video';
import { INTRO_VIDEO, INTRO_VIDEO_SCRIPT } from './intro-video';
import { newYearEndingScript } from './new-year-ending';
import { NEW_YEAR_INTRO_SCRIPT } from './new-year-intro';
import { NEW_YEAR_ENDING_VIDEO, newYearEndingVideoScript } from './new-year-ending-video';
import { NEW_YEAR_INTRO_VIDEO, NEW_YEAR_INTRO_VIDEO_SCRIPT } from './new-year-intro-video';
import type { StoryVideo } from './story-video';

export { ENDING_SHOT_IDS, endingScript, type EndingShotId, type EndingVariant } from './ending';
export { INTRO_SCRIPT, INTRO_SHOT_IDS, type IntroShotId } from './intro';
export {
  ENDING_VIDEO,
  ENDING_VIDEO_SECONDS,
  ENDING_VIDEO_SHOT_STARTS,
  ENDING_VIDEO_SRC,
  endingVideoScript,
} from './ending-video';
export { retimeForVideo, type StoryVideo } from './story-video';
export {
  NEW_YEAR_ENDING_VIDEO,
  NEW_YEAR_ENDING_VIDEO_SHOT_STARTS,
  NEW_YEAR_ENDING_VIDEO_SRC,
  newYearEndingVideoScript,
} from './new-year-ending-video';
export {
  NEW_YEAR_INTRO_VIDEO,
  NEW_YEAR_INTRO_VIDEO_SCRIPT,
  NEW_YEAR_INTRO_VIDEO_SHOT_STARTS,
  NEW_YEAR_INTRO_VIDEO_SRC,
} from './new-year-intro-video';
export {
  INTRO_VIDEO,
  INTRO_VIDEO_SCRIPT,
  INTRO_VIDEO_SECONDS,
  INTRO_VIDEO_SHOT_STARTS,
  INTRO_VIDEO_SRC,
} from './intro-video';
export {
  NEW_YEAR_COUNT_BEATS,
  NEW_YEAR_ENDING_SHOT_IDS,
  newYearEndingScript,
  type NewYearEndingShotId,
} from './new-year-ending';
export {
  NEW_YEAR_INTRO_SCRIPT,
  NEW_YEAR_INTRO_SHOT_IDS,
  NEW_YEAR_RALLY_GO_AT,
  type NewYearIntroShotId,
} from './new-year-intro';

/** Which ending the story tells: the villain was beaten (his strength is 0) or he is only worn out (GDD Q4). */
export function endingVariantFor(view: Pick<DisplayView, 'boss'>): EndingVariant {
  return view.boss.hp <= 0 ? 'beaten' : 'worn-out';
}

/** A game's two films, as 3D films (each game has its own story) and as videos (the game plays these; the 3D film tells the story if a video cannot load). */
interface GameFilms {
  intro: CinematicScript;
  ending: (variant: EndingVariant) => CinematicScript;
  videos: Partial<Record<ScriptId, StoryVideo>>;
  videoIntro?: CinematicScript;
  videoEnding?: (variant: EndingVariant) => CinematicScript;
}

const GAME_FILMS: Readonly<Record<GameId, GameFilms>> = {
  christmas: {
    intro: INTRO_SCRIPT,
    ending: endingScript,
    videos: { intro: INTRO_VIDEO, ending: ENDING_VIDEO },
    videoIntro: INTRO_VIDEO_SCRIPT,
    videoEnding: endingVideoScript,
  },
  new_year: {
    intro: NEW_YEAR_INTRO_SCRIPT,
    ending: newYearEndingScript,
    videos: { intro: NEW_YEAR_INTRO_VIDEO, ending: NEW_YEAR_ENDING_VIDEO },
    videoIntro: NEW_YEAR_INTRO_VIDEO_SCRIPT,
    videoEnding: newYearEndingVideoScript,
  },
};

/** The video that tells a game's film, or `null` when that game tells it with the 3D film. */
export function storyVideoFor(game: GameId, film: ScriptId): StoryVideo | null {
  return GAME_FILMS[game].videos[film] ?? null;
}

/** A game's 3D film (the story preview plays these). */
export function filmScript(
  game: GameId,
  film: ScriptId,
  variant: EndingVariant = 'beaten',
): CinematicScript {
  const films = GAME_FILMS[game];
  return film === 'intro' ? films.intro : films.ending(variant);
}

export interface ScriptChoice {
  /** Tell the film with its video (its timing, no sounds of its own) instead of the 3D film, if the game has a video. */
  video?: boolean;
}

/** What `scriptForView` reads: the phase, the boss's strength and the game (game 1 when a view does not say). */
export type FilmView = Pick<DisplayView, 'flow' | 'boss'> & Partial<Pick<DisplayView, 'game'>>;

/** The film of this moment of the game, or `null` when the screen is not telling a story. */
export function scriptForView(
  view: FilmView | null,
  choice: ScriptChoice = {},
): CinematicScript | null {
  if (!view) return null;
  const films = GAME_FILMS[view.game ?? DEFAULT_GAME_ID];
  if (view.flow.phase === 'intro') {
    return choice.video && films.videoIntro ? films.videoIntro : films.intro;
  }
  if (view.flow.phase === 'ending') {
    const variant = endingVariantFor(view);
    return choice.video && films.videoEnding ? films.videoEnding(variant) : films.ending(variant);
  }
  return null;
}

export function isScriptId(value: string): value is ScriptId {
  return value === 'intro' || value === 'ending';
}
