import { describe, expect, it } from 'vitest';
import {
  captionIndexAt,
  filmSounds,
  locate,
  readingSeconds,
  scriptProblems,
  scriptSeconds,
  shotStarts,
  type CinematicScript,
  type Shot,
} from './script';

const caption = (en: string, th = 'ไทย') => ({ en, th });

function shot(id: string, seconds: number, extra: Partial<Shot> = {}): Shot {
  return {
    id,
    summary: id,
    seconds,
    still: seconds / 2,
    captions: [{ at: 0.2, caption: caption('Hello there') }],
    sounds: [],
    ...extra,
  };
}

const film = (...shots: Shot[]): CinematicScript => ({ id: 'intro', shots });

describe('timing', () => {
  const script = film(shot('a', 4), shot('b', 6), shot('c', 5));

  it('adds up the shots', () => {
    expect(scriptSeconds(script)).toBe(15);
    expect(shotStarts(script)).toEqual([0, 4, 10]);
  });

  it('finds the shot a moment falls in, and how far into it', () => {
    expect(locate(script, 0)).toEqual({ index: 0, local: 0, finished: false });
    expect(locate(script, 3.9)).toMatchObject({ index: 0, finished: false });
    expect(locate(script, 4)).toEqual({ index: 1, local: 0, finished: false });
    expect(locate(script, 12.5)).toEqual({ index: 2, local: 2.5, finished: false });
  });

  it('holds the last picture after the end, and the first before the start', () => {
    expect(locate(script, 15)).toEqual({ index: 2, local: 5, finished: true });
    expect(locate(script, 999)).toEqual({ index: 2, local: 5, finished: true });
    expect(locate(script, -3)).toEqual({ index: 0, local: 0, finished: false });
  });

  it('copes with a film without shots', () => {
    expect(locate(film(), 3)).toEqual({ index: 0, local: 0, finished: true });
  });
});

describe('captions', () => {
  const two = shot('x', 10, {
    captions: [
      { at: 0.5, caption: caption('first') },
      { at: 4, caption: caption('second') },
    ],
  });

  it('finds the caption that is up', () => {
    expect(captionIndexAt(two, 0)).toBe(-1);
    expect(captionIndexAt(two, 0.5)).toBe(0);
    expect(captionIndexAt(two, 3.99)).toBe(0);
    expect(captionIndexAt(two, 4)).toBe(1);
    expect(captionIndexAt(two, 10)).toBe(1);
  });

  it('gives a child time to read: more words, more seconds', () => {
    expect(readingSeconds(caption('Run!'))).toBeCloseTo(1.9, 6);
    expect(readingSeconds(caption('one two three four five six seven eight nine ten'))).toBeCloseTo(
      5.5,
      6,
    );
    expect(readingSeconds(caption('  spaced   out  '))).toBeCloseTo(2.3, 6);
  });
});

describe('filmSounds', () => {
  it('puts every sound at its time in the whole film, in order', () => {
    const script = film(
      shot('a', 4, { sounds: [{ at: 3, action: { kind: 'cue', id: 'sfx-crash' } }] }),
      shot('b', 6, {
        sounds: [
          { at: 0, action: { kind: 'music', id: 'music-race' } },
          { at: 0, action: { kind: 'cue', id: 'sfx-sack' } },
          { at: 2, action: { kind: 'stop', id: 'amb-wind' } },
        ],
      }),
    );
    expect(filmSounds(script).map((s) => [s.at, s.action.kind])).toEqual([
      [3, 'cue'],
      [4, 'music'],
      [4, 'cue'],
      [6, 'stop'],
    ]);
  });

  it('keeps sounds at the same moment in the order they were written', () => {
    const script = film(
      shot('a', 4, {
        sounds: [
          { at: 1, action: { kind: 'cue', id: 'sfx-lock' } },
          { at: 1, action: { kind: 'cue', id: 'sfx-reveal' } },
          { at: 1, action: { kind: 'cue', id: 'sfx-question' } },
        ],
      }),
    );
    const ids = filmSounds(script).map((s) => (s.action.kind === 'cue' ? s.action.id : ''));
    expect(ids).toEqual(['sfx-lock', 'sfx-reveal', 'sfx-question']);
  });
});

describe('scriptProblems', () => {
  const fine = film(shot('a', 8), shot('b', 8));

  it('finds nothing wrong with a good film', () => {
    expect(scriptProblems(fine)).toEqual([]);
  });

  it.each([
    ['a repeated shot id', film(shot('a', 8), shot('a', 8)), /used twice/],
    ['a shot with no length', film(shot('a', 0)), /more than 0/],
    ['a still outside the shot', film(shot('a', 8, { still: 9 })), /still is outside/],
    ['a shot without captions', film(shot('a', 8, { captions: [] })), /no caption/],
    [
      'a first caption that comes late',
      film(shot('a', 8, { captions: [{ at: 1.5, caption: caption('Hi there') }] })),
      /later than 1 second/,
    ],
    [
      'captions out of order',
      film(
        shot('a', 20, {
          captions: [
            { at: 6, caption: caption('Hello there') },
            { at: 2, caption: caption('Hello there') },
          ],
        }),
      ),
      /time order/,
    ],
    [
      'a caption outside the shot',
      film(shot('a', 8, { captions: [{ at: 8, caption: caption('Hello there') }] })),
      /outside the shot/,
    ],
    [
      'a caption that is gone before it can be read',
      film(
        shot('a', 8, {
          captions: [
            { at: 0.2, caption: caption('one two three four five six seven eight nine ten') },
            { at: 3, caption: caption('Hello there') },
          ],
        }),
      ),
      /needs 5\.5 s to read/,
    ],
    [
      'a caption that is too long',
      film(shot('a', 30, { captions: [{ at: 0.2, caption: caption('word '.repeat(30)) }] })),
      /too long in English/,
    ],
    [
      'a caption with no Thai',
      film(shot('a', 8, { captions: [{ at: 0.2, caption: caption('Hello there', ' ') }] })),
      /missing a language/,
    ],
    [
      'a sound outside the shot',
      film(shot('a', 8, { sounds: [{ at: 8, action: { kind: 'cue', id: 'sfx-crash' } }] })),
      /sound is outside/,
    ],
  ])('catches %s', (_name, script, pattern) => {
    expect(scriptProblems(script).join('\n')).toMatch(pattern);
  });

  it('catches a cue of the wrong kind', () => {
    const wrongCue = film(
      shot('a', 8, { sounds: [{ at: 1, action: { kind: 'cue', id: 'music-race' as never } }] }),
    );
    expect(scriptProblems(wrongCue).join('\n')).toMatch(/is not an effect/);
    const wrongMusic = film(
      shot('a', 8, { sounds: [{ at: 1, action: { kind: 'music', id: 'sfx-crash' as never } }] }),
    );
    expect(scriptProblems(wrongMusic).join('\n')).toMatch(/is not music/);
  });
});
