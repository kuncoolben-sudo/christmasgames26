import type { RejectedSymbol } from '@reindeer/vision';
import { describe, expect, it } from 'vitest';
import { squareQuad, trackedCard } from '../../../test/scan-fixtures';
import { EMPTY_CHECK, checkSummary, updateCheck } from './card-check';

const faulty = (cardCode: string): RejectedSymbol => ({
  reason: 'marker-mismatch',
  quad: squareQuad(0, 0),
  cardCode,
});

describe('updateCheck', () => {
  it('marks a card read with its dots confirmed as ok', () => {
    const next = updateCheck(EMPTY_CHECK, {
      cards: [trackedCard('T07', 'steady', 'A')],
      rejected: [],
    });
    expect(next.get(7)).toBe('ok');
  });

  it('marks a card whose dots could not be seen as only "seen", and upgrades it later', () => {
    const far = trackedCard('T03', 'steady', 'A', { hints: ['markers-hidden'] });
    const seen = updateCheck(EMPTY_CHECK, { cards: [far], rejected: [] });
    expect(seen.get(3)).toBe('seen');
    const ok = updateCheck(seen, { cards: [trackedCard('T03', 'steady', 'A')], rejected: [] });
    expect(ok.get(3)).toBe('ok');
  });

  it('never lowers a status', () => {
    const ok = updateCheck(EMPTY_CHECK, {
      cards: [trackedCard('T03', 'steady', 'A')],
      rejected: [],
    });
    const still = updateCheck(ok, {
      cards: [trackedCard('T03', 'steady', 'A', { hints: ['markers-hidden'] })],
      rejected: [],
    });
    expect(still.get(3)).toBe('ok');
  });

  it('ignores cards that are only remembered', () => {
    const next = updateCheck(EMPTY_CHECK, {
      cards: [trackedCard('T05', 'steady', 'A', { visible: false })],
      rejected: [],
    });
    expect(next.size).toBe(0);
  });

  it('marks a card put together wrongly as faulty, for good', () => {
    const bad = updateCheck(EMPTY_CHECK, { cards: [], rejected: [faulty('T09')] });
    expect(bad.get(9)).toBe('faulty');
    const later = updateCheck(bad, { cards: [trackedCard('T09', 'steady', 'A')], rejected: [] });
    expect(later.get(9)).toBe('faulty');
  });

  it('only counts the dot mismatch as a fault, not other rejections', () => {
    const next = updateCheck(EMPTY_CHECK, {
      cards: [],
      rejected: [{ reason: 'too-tilted', quad: squareQuad(0, 0), cardCode: 'T02' }],
    });
    expect(next.size).toBe(0);
  });

  it('returns the very same object when nothing changed (so React does not re-render)', () => {
    const first = updateCheck(EMPTY_CHECK, {
      cards: [trackedCard('T01', 'steady', 'A')],
      rejected: [],
    });
    const second = updateCheck(first, { cards: [trackedCard('T01', 'steady', 'B')], rejected: [] });
    expect(second).toBe(first);
  });
});

describe('checkSummary', () => {
  it('counts each status over the given teams', () => {
    const state = new Map([
      [1, 'ok'],
      [2, 'ok'],
      [3, 'seen'],
      [4, 'faulty'],
    ] as const);
    expect(checkSummary(state, [1, 2, 3, 4, 5, 6])).toEqual({
      ok: 2,
      seen: 1,
      faulty: 1,
      unseen: 2,
      total: 6,
    });
  });
});
