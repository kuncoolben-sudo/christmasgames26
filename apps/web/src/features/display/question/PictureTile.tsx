import { useState } from 'react';
import type { OptionKey } from '@reindeer/shared';
import { cx } from '../../../lib/cx';
import { t } from '../../../i18n';
import { CorrectTag } from './CorrectTag';
import { LetterBadge } from './OptionTile';
import { TILE_FRAME, type TileState } from './tile-style';

export interface PictureTileProps {
  letter: OptionKey;
  /** Path below `public/images/`, from the question file. */
  image: string;
  /** The Thai name of what the picture shows: for screen readers, and for the tile when the picture is missing. */
  altTh: string;
  state: TileState;
}

/**
 * One picture answer. The name of the picture is NOT printed under it while it shows (the quiz asks the pupils to
 * recognise it); if the file cannot be loaded the tile shows the name instead, so the question can still be played.
 */
export function PictureTile({ letter, image, altTh, state }: PictureTileProps) {
  const src = `${import.meta.env.BASE_URL}images/${image}`;
  // The address that failed: a different picture later starts afresh without any reset.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const missing = failedSrc === src;
  return (
    <li
      aria-label={t('display.question.option', { letter, text: altTh })}
      data-testid={`option-${letter}`}
      data-state={state}
      className={cx('clay relative min-h-0 overflow-hidden p-[0.6vw]', TILE_FRAME[state])}
    >
      {missing ? (
        <div
          data-testid={`picture-missing-${letter}`}
          className="grid size-full place-content-center place-items-center gap-[0.4vw] px-[1.2vw] text-center"
        >
          <span lang="th" className="font-display text-hud-lg font-bold text-balance">
            {altTh}
          </span>
          <span className="text-hud-xs">{t('display.question.picture.missing')}</span>
        </div>
      ) : (
        <img
          src={src}
          alt=""
          draggable={false}
          onError={() => setFailedSrc(src)}
          className={cx('size-full object-contain', state === 'wrong' && 'opacity-60 grayscale')}
        />
      )}
      <LetterBadge letter={letter} className="absolute top-[0.8vw] left-[0.8vw]" />
      {state === 'correct' ? (
        <div className="absolute inset-x-0 bottom-[0.8vw] flex justify-center">
          <CorrectTag />
        </div>
      ) : null}
    </li>
  );
}
