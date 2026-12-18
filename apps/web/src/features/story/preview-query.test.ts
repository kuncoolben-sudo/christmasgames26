import { describe, expect, it } from 'vitest';
import { INTRO_SCRIPT, NEW_YEAR_INTRO_SCRIPT } from '../cinematics/scripts';
import { shotStarts } from '../cinematics/script';
import { openingTime, parsePreviewQuery, scriptFor } from './preview-query';

describe('the story preview address', () => {
  it('opens the opening film, with the controls, in 16:9, when nothing is asked', () => {
    expect(parsePreviewQuery('')).toEqual({
      game: 'christmas',
      film: 'intro',
      shot: null,
      at: null,
      time: null,
      still: false,
      play: false,
      chrome: true,
      aspect: '16:9',
    });
  });

  it('reads every setting', () => {
    expect(
      parsePreviewQuery(
        '?game=new_year&film=ending&variant=worn-out&shot=heart&at=2.5&still=1&play=1&chrome=0&aspect=4:3',
      ),
    ).toEqual({
      game: 'new_year',
      film: 'ending-worn-out',
      shot: 'heart',
      at: 2.5,
      time: null,
      still: true,
      play: true,
      chrome: false,
      aspect: '4:3',
    });
  });

  it('tells the ending the Grinch lost from the one where he is worn out, beaten by default', () => {
    expect(parsePreviewQuery('?film=ending').film).toBe('ending-beaten');
    expect(parsePreviewQuery('?film=ending&variant=beaten').film).toBe('ending-beaten');
    expect(parsePreviewQuery('?film=ending&variant=worn-out').film).toBe('ending-worn-out');
  });

  it('ignores what makes no sense instead of failing', () => {
    const query = parsePreviewQuery('?film=nonsense&at=-4&t=abc&aspect=1:1&still=maybe');
    expect(query.film).toBe('intro');
    expect(query.at).toBeNull();
    expect(query.time).toBeNull();
    expect(query.aspect).toBe('16:9');
    expect(query.still).toBe(false);
  });

  describe('the moment it opens on', () => {
    const script = INTRO_SCRIPT;
    const starts = shotStarts(script);

    it('is the start of the film by default', () => {
      expect(openingTime(script, parsePreviewQuery(''))).toBe(0);
    });

    it('is the still of a shot given by number or by id', () => {
      const third = script.shots[2];
      expect(openingTime(script, parsePreviewQuery('?shot=3'))).toBeCloseTo(
        (starts[2] ?? 0) + (third?.still ?? 0),
        6,
      );
      expect(openingTime(script, parsePreviewQuery(`?shot=${third?.id}`))).toBeCloseTo(
        (starts[2] ?? 0) + (third?.still ?? 0),
        6,
      );
    });

    it('can be a moment inside the shot, or inside the whole film, never past the end', () => {
      expect(openingTime(script, parsePreviewQuery('?shot=2&at=1.5'))).toBeCloseTo(
        (starts[1] ?? 0) + 1.5,
        6,
      );
      expect(openingTime(script, parsePreviewQuery('?t=12'))).toBe(12);
      expect(openingTime(script, parsePreviewQuery('?t=9999'))).toBeLessThanOrEqual(61);
      expect(openingTime(script, parsePreviewQuery('?shot=2&at=999'))).toBeCloseTo(
        (starts[1] ?? 0) + (script.shots[1]?.seconds ?? 0),
        6,
      );
    });

    it('ignores a shot that does not exist', () => {
      expect(openingTime(script, parsePreviewQuery('?shot=99'))).toBe(0);
      expect(openingTime(script, parsePreviewQuery('?shot=nowhere&t=5'))).toBe(5);
    });
  });

  it('has a script for each film of each game', () => {
    for (const game of ['christmas', 'new_year'] as const) {
      expect(scriptFor(game, 'intro').id).toBe('intro');
      expect(scriptFor(game, 'ending-beaten').id).toBe('ending');
      expect(scriptFor(game, 'ending-worn-out').id).toBe('ending');
    }
    expect(scriptFor('christmas', 'intro')).toBe(INTRO_SCRIPT);
    expect(scriptFor('new_year', 'intro')).toBe(NEW_YEAR_INTRO_SCRIPT);
  });

  it("opens game 2's films when the address asks, and game 1's for anything else", () => {
    expect(parsePreviewQuery('?game=new_year&film=ending').game).toBe('new_year');
    expect(parsePreviewQuery('?game=easter').game).toBe('christmas');
  });
});
