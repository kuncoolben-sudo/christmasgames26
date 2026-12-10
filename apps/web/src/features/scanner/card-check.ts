import type { RejectedSymbol, ScanHint, TrackedCard } from '@reindeer/vision';
import { isCardCode } from '@reindeer/shared';

/**
 * The card check: before the lesson the teacher shows each team's card to the phone once, and the phone says which
 * cards are in good order. "Good" means the symbol was read AND the printed dots agreed with it.
 *
 *  - `unseen`  not shown yet
 *  - `seen`    read, but the dots could not be checked (too far, or a hand over them)
 *  - `ok`      read, dots agree: the card is put together correctly
 *  - `faulty`  read, but the dots disagree with the symbol — the QR code is pasted on turned. Stays until reset.
 */
export type CheckStatus = 'unseen' | 'seen' | 'ok' | 'faulty';

export type CheckState = ReadonlyMap<number, CheckStatus>;

export const EMPTY_CHECK: CheckState = new Map();

const RANK: Record<CheckStatus, number> = { unseen: 0, seen: 1, ok: 2, faulty: 3 };

function raise(map: Map<number, CheckStatus>, teamNo: number, status: CheckStatus): void {
  const current = map.get(teamNo) ?? 'unseen';
  if (current === 'faulty') return; // a faulty card stays faulty until the check is reset
  if (RANK[status] > RANK[current]) map.set(teamNo, status);
}

export interface CheckInput {
  cards: readonly TrackedCard[];
  rejected: readonly RejectedSymbol[];
}

/** Folds one more look at the picture into the check. Never lowers a status (except by reset). */
export function updateCheck(previous: CheckState, input: CheckInput): CheckState {
  const next = new Map(previous);
  for (const card of input.cards) {
    if (!card.visible) continue;
    const hints: readonly ScanHint[] = card.hints;
    raise(next, card.teamNo, hints.includes('markers-hidden') ? 'seen' : 'ok');
  }
  for (const symbol of input.rejected) {
    if (symbol.reason !== 'marker-mismatch' || !symbol.cardCode || !isCardCode(symbol.cardCode)) {
      continue;
    }
    next.set(Number(symbol.cardCode.slice(1)), 'faulty');
  }
  const unchanged =
    next.size === previous.size &&
    [...next].every(([team, status]) => previous.get(team) === status);
  return unchanged ? previous : next;
}

export function checkSummary(
  state: CheckState,
  teamNos: readonly number[],
): { ok: number; seen: number; faulty: number; unseen: number; total: number } {
  const summary = { ok: 0, seen: 0, faulty: 0, unseen: 0, total: teamNos.length };
  for (const teamNo of teamNos) summary[state.get(teamNo) ?? 'unseen'] += 1;
  return summary;
}
