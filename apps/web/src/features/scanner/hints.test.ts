import { describe, expect, it } from 'vitest';
import { trackedCard } from '../../../test/scan-fixtures';
import { hintMessage, pickHints } from './hints';

describe('pickHints', () => {
  it('says nothing when everything is fine', () => {
    expect(pickHints([trackedCard('T01', 'steady', 'A')], [])).toEqual([]);
  });

  it('puts the most urgent first and keeps to the limit', () => {
    const cards = [
      trackedCard('T01', 'ambiguous', null, { hints: ['turn-straighter', 'tilted'] }),
      trackedCard('T02', 'steady', 'B', { hints: ['markers-hidden'] }),
    ];
    expect(pickHints(cards, ['misprinted'])).toEqual(['misprinted', 'tilted']);
    expect(pickHints(cards, ['misprinted'], 4)).toEqual([
      'misprinted',
      'tilted',
      'markers-hidden',
      'turn-straighter',
    ]);
  });

  it('does not repeat a hint that several cards share', () => {
    const cards = [
      trackedCard('T01', 'steady', 'A', { hints: ['far'] }),
      trackedCard('T02', 'steady', 'B', { hints: ['far'] }),
    ];
    expect(pickHints(cards, [])).toEqual(['far']);
  });

  it('ignores cards that are only remembered, not in view', () => {
    const gone = trackedCard('T01', 'steady', 'A', { visible: false, hints: ['tilted'] });
    expect(pickHints([gone], [])).toEqual([]);
  });

  it('drops "dots hidden" when the card is simply too far away', () => {
    const far = trackedCard('T01', 'steady', 'A', { hints: ['far', 'markers-hidden'] });
    expect(pickHints([far], [], 4)).toEqual(['far']);
  });

  it('has a sentence for every hint', () => {
    for (const hint of [
      'turn-straighter',
      'tilted',
      'far',
      'markers-hidden',
      'not-a-card',
      'mirrored',
      'misprinted',
    ] as const) {
      expect(hintMessage(hint).length).toBeGreaterThan(10);
    }
  });
});
