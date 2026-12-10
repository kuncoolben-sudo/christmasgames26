import { PHASES } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import { bannerFor } from './banner';

describe('bannerFor', () => {
  it('announces the phase with its subtitle outside question phases', () => {
    const banner = bannerFor({ phase: 'lobby', question: null });
    expect(banner.key).toBe('lobby');
    expect(banner.headline).toBe('Christmas Reindeer Race');
    expect(banner.detail).toMatch(/teacher will start/i);
  });

  it('announces the question number and status inside question phases', () => {
    const banner = bannerFor({
      phase: 'emoji_question',
      question: { activity: 'emoji_challenge', index: 2, total: 10, status: 'open' },
    });
    expect(banner.detail).toBe('Question 3 of 10 · Answer now!');
  });

  it('changes key whenever the banner should animate again, and not otherwise', () => {
    const at = (status: 'open' | 'closed', index = 0) =>
      bannerFor({
        phase: 'emoji_question',
        question: { activity: 'emoji_challenge', index, total: 10, status },
      }).key;
    expect(at('open')).not.toBe(at('closed'));
    expect(at('open', 0)).not.toBe(at('open', 1));
    expect(at('open')).toBe(at('open'));
  });

  it('falls back to the phase text for a question phase without a question', () => {
    expect(bannerFor({ phase: 'emoji_question', question: null }).key).toBe('emoji_question');
  });

  it('has a headline and detail for every phase', () => {
    for (const phase of PHASES) {
      const banner = bannerFor({ phase, question: null });
      expect(banner.headline, phase).not.toBe('');
      expect(banner.detail, phase).not.toBe('');
    }
  });
});
