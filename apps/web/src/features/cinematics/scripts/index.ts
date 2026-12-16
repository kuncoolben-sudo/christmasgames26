import type { DisplayView } from '@reindeer/shared';
import type { CinematicScript, ScriptId } from '../script';
import { endingScript, type EndingVariant } from './ending';
import { INTRO_SCRIPT } from './intro';
import { endingVideoScript, ENDING_VIDEO } from './ending-video';
import { INTRO_VIDEO, INTRO_VIDEO_SCRIPT } from './intro-video';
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
  INTRO_VIDEO,
  INTRO_VIDEO_SCRIPT,
  INTRO_VIDEO_SECONDS,
  INTRO_VIDEO_SHOT_STARTS,
  INTRO_VIDEO_SRC,
} from './intro-video';

/** Which ending the story tells: the Grinch was beaten (his strength is 0) or he is only worn out (GDD Q4). */
export function endingVariantFor(view: Pick<DisplayView, 'boss'>): EndingVariant {
  return view.boss.hp <= 0 ? 'beaten' : 'worn-out';
}

/** The video that tells each film. */
export const STORY_VIDEOS: Readonly<Record<ScriptId, StoryVideo>> = {
  intro: INTRO_VIDEO,
  ending: ENDING_VIDEO,
};

export interface ScriptChoice {
  /** Tell the film with its video (its timing, no sounds of its own) instead of the 3D film. */
  video?: boolean;
}

/** The film of this moment of the game, or `null` when the screen is not telling a story. */
export function scriptForView(
  view: Pick<DisplayView, 'flow' | 'boss'> | null,
  choice: ScriptChoice = {},
): CinematicScript | null {
  if (!view) return null;
  if (view.flow.phase === 'intro') return choice.video ? INTRO_VIDEO_SCRIPT : INTRO_SCRIPT;
  if (view.flow.phase === 'ending') {
    const variant = endingVariantFor(view);
    return choice.video ? endingVideoScript(variant) : endingScript(variant);
  }
  return null;
}

export function isScriptId(value: string): value is ScriptId {
  return value === 'intro' || value === 'ending';
}
