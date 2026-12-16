import { describe, expect, it } from 'vitest';
import { INTRO_SCRIPT } from '../../cinematics/scripts/intro';
import { buildCues, cueAt, shotIndexAt, TEST_FILMS, testFilmFor } from './cues';

const TEST_SHOT_STARTS = TEST_FILMS.intro.starts;

describe('the test video cues', () => {
  it('has one start for each shot of the opening film, in order', () => {
    expect(TEST_SHOT_STARTS).toHaveLength(INTRO_SCRIPT.shots.length);
    for (let i = 1; i < TEST_SHOT_STARTS.length; i += 1) {
      expect(TEST_SHOT_STARTS[i]).toBeGreaterThan(TEST_SHOT_STARTS[i - 1] ?? 0);
    }
  });

  it('puts every caption of the script on the timeline, in order, in both languages', () => {
    const cues = buildCues(TEST_FILMS.intro);
    const captions = INTRO_SCRIPT.shots.flatMap((shot) => shot.captions);
    expect(cues).toHaveLength(captions.length);
    expect(cues.map((cue) => cue.en)).toEqual(captions.map((c) => c.caption.en));
    expect(cues.every((cue) => cue.th.length > 0)).toBe(true);
    for (let i = 1; i < cues.length; i += 1) {
      expect(cues[i]?.at).toBeGreaterThan(cues[i - 1]?.at ?? 0);
    }
  });

  it('shows the caption of a shot just after the shot starts, not before', () => {
    const cues = buildCues(TEST_FILMS.intro);
    expect(cueAt(cues, 0)).toBeNull();
    expect(cueAt(cues, 0.5)?.shotId).toBe('village');
    expect(cueAt(cues, 7.6)?.shotId).toBe('village');
    expect(cueAt(cues, 8.2)?.shotId).toBe('sleigh');
    expect(cueAt(cues, 50)?.en).toBe('Chase the Grinch and win the presents back!');
    expect(cueAt(cues, 44)?.en).toBe('Santa needs you, ten teams of reindeer!');
  });

  it('finds the shot the video is in', () => {
    expect(shotIndexAt(TEST_SHOT_STARTS, 0)).toBe(0);
    expect(shotIndexAt(TEST_SHOT_STARTS, 7.7)).toBe(1);
    expect(shotIndexAt(TEST_SHOT_STARTS, 29.9)).toBe(3);
    expect(shotIndexAt(TEST_SHOT_STARTS, 57)).toBe(6);
  });

  it('has one start for each shot of the ending film, in order, inside the 57.6 s video', () => {
    const { script, starts } = TEST_FILMS.ending;
    expect(starts).toHaveLength(script.shots.length);
    for (let i = 1; i < starts.length; i += 1) {
      expect(starts[i]).toBeGreaterThan(starts[i - 1] ?? 0);
    }
    expect(starts.at(-1)).toBeLessThan(57.6);
    const cues = buildCues(TEST_FILMS.ending);
    expect(cues).toHaveLength(script.shots.flatMap((shot) => shot.captions).length);
    expect(cueAt(cues, 16)?.shotId).toBe('present');
    expect(cueAt(cues, 40)?.shotId).toBe('lights');
  });

  it('picks the film from ?film=, the opening by default', () => {
    expect(testFilmFor('ending').id).toBe('ending');
    expect(testFilmFor('intro').id).toBe('intro');
    expect(testFilmFor(null).id).toBe('intro');
    expect(testFilmFor('nope').id).toBe('intro');
  });
});
