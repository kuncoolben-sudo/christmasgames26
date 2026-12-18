import { GAME_IDS } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import { en, type MessageKey } from './en';
import { GAME_MESSAGES, GAME_SPECIFIC_KEYS, textFor } from './game-text';
import { t } from '.';

const placeholders = (message: string) =>
  [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('textFor (the words of each game)', () => {
  it("gives game 1's words for game 1: the catalogue itself", () => {
    const christmas = textFor('christmas');
    for (const key of Object.keys(en) as MessageKey[]) expect(christmas(key), key).toBe(t(key));
  });

  it("gives game 2's own words where it has them, and the catalogue's everywhere else", () => {
    const newYear = textFor('new_year');
    expect(newYear('app.title')).toBe('New Year Countdown Race');
    expect(newYear('group.boss')).toBe('Battle of the Countdown');
    expect(newYear('display.boss.title')).toBe("Gloomy's strength");
    expect(newYear('phase.finished.headline')).toBe('Happy New Year!');
    expect(newYear('common.signOut')).toBe(t('common.signOut'));
    expect(newYear('panel.question', { n: 2, total: 12 })).toBe('Question 2 of 12');
  });

  it('is the same function every time for the same game (a hook may depend on it)', () => {
    expect(textFor('new_year')).toBe(textFor('new_year'));
    expect(textFor('christmas')).not.toBe(textFor('new_year'));
  });

  it("keeps each message's placeholders, so a game's words fill in the same way", () => {
    for (const game of GAME_IDS) {
      for (const [key, message] of Object.entries(GAME_MESSAGES[game])) {
        expect(placeholders(message ?? ''), `${game} ${key}`).toEqual(
          placeholders(en[key as MessageKey]),
        );
        expect(message?.trim(), `${game} ${key}`).not.toBe('');
      }
    }
  });

  it("never tells game 1's story in game 2", () => {
    for (const [key, message] of Object.entries(GAME_MESSAGES.new_year)) {
      expect(message, key).not.toMatch(/grinch|santa|reindeer|christmas|sleigh|present|snow/i);
    }
  });

  it('really words every game-specific message differently from game 1', () => {
    for (const key of GAME_SPECIFIC_KEYS) {
      const differs = GAME_IDS.some((game) => textFor(game)(key) !== t(key));
      expect(differs, key).toBe(true);
    }
  });
});
