import type { OptionKey } from '@reindeer/shared';

/** Where an answer tile stands: waiting, the right answer, or one of the others once the answer is revealed. */
export type TileState = 'open' | 'correct' | 'wrong';

export function tileStateOf(key: OptionKey, correct: OptionKey | null): TileState {
  if (correct === null) return 'open';
  return key === correct ? 'correct' : 'wrong';
}

/** Each letter has its own colour, so the four tiles can be told apart from the back of the room. */
export const LETTER_BADGE: Record<OptionKey, string> = {
  A: 'bg-cherry-600 text-white',
  B: 'bg-ice-700 text-white',
  C: 'bg-gold-400 text-ink',
  D: 'bg-holly-600 text-white',
};

/**
 * The tile itself. The right answer turns green AND carries a "Correct answer" tag with a tick; the others turn pale
 * (not see-through, so their text stays readable): the colour is never the only signal.
 */
export const TILE_FRAME: Record<TileState, string> = {
  open: 'bg-white border-night-700 text-ink [--edge:var(--color-night-950)]',
  correct: 'bg-holly-100 border-holly-700 text-holly-800 [--edge:var(--color-holly-800)]',
  wrong: 'bg-frost border-mist text-ink-soft [--edge:var(--color-edge)]',
};
