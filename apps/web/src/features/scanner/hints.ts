import type { ScanHint, TrackedCard } from '@reindeer/vision';
import { t, type MessageKey } from '../../i18n';

/** Most urgent first. A hint further down is only shown when there is room for it. */
const PRIORITY: readonly ScanHint[] = [
  'misprinted',
  'mirrored',
  'not-a-card',
  'tilted',
  'far',
  'markers-hidden',
  'turn-straighter',
];

const MESSAGE: Record<ScanHint, MessageKey> = {
  misprinted: 'scanner.hint.misprinted',
  mirrored: 'scanner.hint.mirrored',
  'not-a-card': 'scanner.hint.notACard',
  tilted: 'scanner.hint.tilted',
  far: 'scanner.hint.far',
  'markers-hidden': 'scanner.hint.markersHidden',
  'turn-straighter': 'scanner.hint.turnStraighter',
};

/**
 * What to tell the teacher right now: the problems of the cards in view and of the picture as a whole, most urgent
 * first, at most `limit` of them. A card too far away cannot show its dots either, so that second complaint is
 * dropped — "come closer" already covers it.
 */
export function pickHints(
  cards: readonly TrackedCard[],
  frameHints: readonly ScanHint[],
  limit = 2,
): ScanHint[] {
  const present = new Set<ScanHint>(frameHints);
  for (const card of cards) {
    if (!card.visible) continue;
    for (const hint of card.hints) present.add(hint);
  }
  if (present.has('far')) present.delete('markers-hidden');
  return PRIORITY.filter((hint) => present.has(hint)).slice(0, limit);
}

export function hintMessage(hint: ScanHint): string {
  return t(MESSAGE[hint]);
}
