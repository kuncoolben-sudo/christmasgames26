import type { TrackedCard } from '@reindeer/vision';
import { cx } from '../../lib/cx';

export interface CardOverlayProps {
  cards: readonly TrackedCard[];
  /** Size of the analysed picture: the card positions are in its pixels. */
  frame: { width: number; height: number };
  /** Badges show only that a card is read, not its letter (the phone may be seen by the class). */
  hideLetters?: boolean;
}

const OUTLINE: Record<TrackedCard['state'], string> = {
  steady: 'stroke-holly-600',
  settling: 'stroke-gold-500',
  ambiguous: 'stroke-cherry-600',
};

const CHIP: Record<TrackedCard['state'], string> = {
  steady: 'bg-holly-600 text-white border-white',
  settling: 'bg-gold-400 text-ink border-ink',
  ambiguous: 'bg-cherry-600 text-white border-white',
};

function chipText(card: TrackedCard, hideLetters: boolean): string {
  if (hideLetters) return card.state === 'ambiguous' ? '?' : '•';
  if (card.state === 'steady') return card.option ?? '?';
  if (card.state === 'settling') return card.latest ?? '…';
  return '?';
}

/**
 * Draws what the phone found on top of the camera picture: an outline around each card's QR symbol, and a round
 * badge with the letter it reads (green = steady, yellow = still settling, red = between two letters). The outline
 * and the badge are in step with the picture because both are placed in percent of the same box.
 */
export function CardOverlay({ cards, frame, hideLetters = false }: CardOverlayProps) {
  const visible = cards.filter((card) => card.visible);
  return (
    <div className="pointer-events-none absolute inset-0" data-testid="card-overlay">
      <svg
        viewBox={`0 0 ${frame.width} ${frame.height}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full"
        aria-hidden="true"
      >
        {visible.map((card) => {
          const { tl, tr, br, bl } = card.quad;
          return (
            <polygon
              key={card.cardCode}
              points={`${tl.x},${tl.y} ${tr.x},${tr.y} ${br.x},${br.y} ${bl.x},${bl.y}`}
              className={cx('fill-transparent', OUTLINE[card.state])}
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
      {visible.map((card) => {
        const widthPx = Math.hypot(
          card.quad.tr.x - card.quad.tl.x,
          card.quad.tr.y - card.quad.tl.y,
        );
        return (
          <span
            key={card.cardCode}
            data-testid={`overlay-${card.cardCode}`}
            data-state={card.state}
            className={cx(
              'absolute flex items-center justify-center rounded-full border-2 font-display text-lg font-bold shadow',
              CHIP[card.state],
            )}
            style={{
              left: `${(card.center.x / frame.width) * 100}%`,
              top: `${(card.center.y / frame.height) * 100}%`,
              width: `${(widthPx / frame.width) * 100}%`,
              minWidth: 28,
              maxWidth: 56,
              aspectRatio: '1 / 1',
              transform: 'translate(-50%, -50%)',
            }}
          >
            {chipText(card, hideLetters)}
          </span>
        );
      })}
    </div>
  );
}
