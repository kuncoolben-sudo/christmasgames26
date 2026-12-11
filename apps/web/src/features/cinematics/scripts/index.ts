import type { DisplayView } from '@reindeer/shared';
import type { CinematicScript, ScriptId } from '../script';
import { endingScript, type EndingVariant } from './ending';
import { INTRO_SCRIPT } from './intro';

export { ENDING_SHOT_IDS, endingScript, type EndingShotId, type EndingVariant } from './ending';
export { INTRO_SCRIPT, INTRO_SHOT_IDS, type IntroShotId } from './intro';

/** Which ending the story tells: the Grinch was beaten (his strength is 0) or he is only worn out (GDD Q4). */
export function endingVariantFor(view: Pick<DisplayView, 'boss'>): EndingVariant {
  return view.boss.hp <= 0 ? 'beaten' : 'worn-out';
}

/** The film of this moment of the game, or `null` when the screen is not telling a story. */
export function scriptForView(
  view: Pick<DisplayView, 'flow' | 'boss'> | null,
): CinematicScript | null {
  if (!view) return null;
  if (view.flow.phase === 'intro') return INTRO_SCRIPT;
  if (view.flow.phase === 'ending') return endingScript(endingVariantFor(view));
  return null;
}

export function isScriptId(value: string): value is ScriptId {
  return value === 'intro' || value === 'ending';
}
