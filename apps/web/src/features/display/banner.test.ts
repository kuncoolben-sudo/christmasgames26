import { PHASES } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import { t } from '../../i18n';
import { textFor } from '../../i18n/game-text';
import { bannerFor } from './banner';

describe('bannerFor', () => {
  it('announces the phase with its subtitle outside question phases', () => {
    const banner = bannerFor({ phase: 'lobby', question: null }, t);
    expect(banner.key).toBe('lobby');
    expect(banner.headline).toBe('Christmas Reindeer Race');
    expect(banner.detail).toMatch(/teacher will start/i);
  });

  it("speaks in the game's own words: game 2 announces the New Year's activities", () => {
    const text = textFor('new_year');
    expect(bannerFor({ phase: 'lobby', question: null }, text).headline).toBe(
      'New Year Countdown Race',
    );
    expect(bannerFor({ phase: 'boss_intro', question: null }, text).headline).toBe(
      'Battle of the Countdown',
    );
    const question = bannerFor(
      {
        phase: 'emoji_question',
        question: { activity: 'emoji_challenge', index: 11, total: 12, status: 'open' },
      },
      text,
    );
    expect(question.headline).toBe('New Year Emoji Challenge');
    expect(question.detail).toBe('Question 12 of 12 · Answer now!');
  });

  it('announces the question number and status inside question phases', () => {
    const banner = bannerFor(
      {
        phase: 'emoji_question',
        question: { activity: 'emoji_challenge', index: 2, total: 10, status: 'open' },
      },
      t,
    );
    expect(banner.detail).toBe('Question 3 of 10 · Answer now!');
  });

  it('changes key whenever the banner should animate again, and not otherwise', () => {
    const at = (status: 'open' | 'closed', index = 0) =>
      bannerFor(
        {
          phase: 'emoji_question',
          question: { activity: 'emoji_challenge', index, total: 10, status },
        },
        t,
      ).key;
    expect(at('open')).not.toBe(at('closed'));
    expect(at('open', 0)).not.toBe(at('open', 1));
    expect(at('open')).toBe(at('open'));
  });

  it('falls back to the phase text for a question phase without a question', () => {
    expect(bannerFor({ phase: 'emoji_question', question: null }, t).key).toBe('emoji_question');
  });

  it('has a headline and detail for every phase, in both games', () => {
    for (const game of ['christmas', 'new_year'] as const) {
      for (const phase of PHASES) {
        const banner = bannerFor({ phase, question: null }, textFor(game));
        expect(banner.headline, `${game} ${phase}`).not.toBe('');
        expect(banner.detail, `${game} ${phase}`).not.toBe('');
      }
    }
  });
});
