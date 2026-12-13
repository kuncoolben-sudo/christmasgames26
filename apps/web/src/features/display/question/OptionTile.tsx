import type { ReactNode } from 'react';
import type { OptionKey } from '@reindeer/shared';
import { cx } from '../../../lib/cx';
import { CorrectTag } from './CorrectTag';
import { LETTER_BADGE, TILE_FRAME, type TileState } from './tile-style';

/** The big letter on a tile: the same letter the teams turn their card to. */
export function LetterBadge({ letter, className }: { letter: OptionKey; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'grid aspect-square w-[4.4vw] min-w-12 shrink-0 place-items-center rounded-full border-3 border-night-950 font-display text-hud-lg font-bold',
        LETTER_BADGE[letter],
        className,
      )}
    >
      {letter}
    </span>
  );
}

export interface OptionTileProps {
  letter: OptionKey;
  /** What a screen reader says for the whole tile ("Option A: Gift"). */
  label: string;
  state: TileState;
  /** A control that belongs to this tile (the speaker). */
  aside?: ReactNode;
  /** The word on this tile is being read aloud right now: the tile pops up. */
  speaking?: boolean;
  children: ReactNode;
}

/** One answer made of words: the letter, the words, and — once revealed — the "Correct answer" tag. */
export function OptionTile({
  letter,
  label,
  state,
  aside,
  speaking = false,
  children,
}: OptionTileProps) {
  return (
    <li
      aria-label={label}
      data-testid={`option-${letter}`}
      data-state={state}
      data-speaking={speaking ? 'true' : undefined}
      className={cx(
        'clay relative flex min-h-0 items-center gap-[1.2vw] p-[1vw] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
        TILE_FRAME[state],
        // Popped up while its word is read: bigger, on top of the others, and a gold outline (reduced motion: the outline only).
        speaking &&
          'z-10 scale-[1.07] outline-[0.35vw] outline-offset-2 outline-gold-400 outline-solid motion-reduce:scale-100',
      )}
    >
      <LetterBadge letter={letter} />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-[0.3vw]">
        {children}
        {state === 'correct' ? <CorrectTag /> : null}
      </div>
      {aside}
    </li>
  );
}
