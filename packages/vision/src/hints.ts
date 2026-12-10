import type { CardDetection, RejectionReason } from './types';

/**
 * Short, actionable reasons a reading is not (yet) usable. The scanner screen turns each into one sentence for the
 * teacher; the engine only says *what* is wrong, never how to word it.
 */
export type ScanHint =
  | 'turn-straighter' // the card is between two letters
  | 'tilted' // the card is seen at a shallow angle
  | 'far' // the symbol is too small in the image for a dependable read
  | 'markers-hidden' // the printed dots cannot be seen, so the extra check could not run
  | 'not-a-card' // a QR code, but not one of ours
  | 'mirrored' // looks like a mirror image: wrong camera or a reflection
  | 'misprinted'; // the QR code and the printed dots disagree

/** Below this many pixels per QR module the decode works less often and the angle is less exact. */
export const FAR_MODULE_PX = 3.5;
/** Seen more obliquely than this, the card is "tilted" (about 56° off square-on). */
export const TILTED_SKEW = 0.45;

export function hintsForDetection(d: CardDetection): ScanHint[] {
  const hints: ScanHint[] = [];
  if (d.option === null) hints.push('turn-straighter');
  if (d.skew > TILTED_SKEW) hints.push('tilted');
  if (d.moduleSizePx < FAR_MODULE_PX) hints.push('far');
  if (d.marker.status === 'unverified') hints.push('markers-hidden');
  return hints;
}

export function hintForRejection(reason: RejectionReason): ScanHint | null {
  switch (reason) {
    case 'not-a-card':
      return 'not-a-card';
    case 'mirrored':
      return 'mirrored';
    case 'marker-mismatch':
      return 'misprinted';
    case 'too-tilted':
      return 'tilted';
    case 'bad-geometry':
    case 'duplicate':
      return null;
  }
}
