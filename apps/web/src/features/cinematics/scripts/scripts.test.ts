import { describe, expect, it } from 'vitest';
import { CUES } from '@reindeer/sound';
import { filmSounds, scriptProblems, scriptSeconds, type CinematicScript } from '../script';
import {
  ENDING_SHOT_IDS,
  ENDING_VIDEO_SECONDS,
  ENDING_VIDEO_SHOT_STARTS,
  endingScript,
  endingVideoScript,
  INTRO_SCRIPT,
  INTRO_SHOT_IDS,
  INTRO_VIDEO_SCRIPT,
  INTRO_VIDEO_SECONDS,
  INTRO_VIDEO_SHOT_STARTS,
  scriptForView,
} from './index';

const FILMS: readonly [string, CinematicScript][] = [
  ['the opening', INTRO_SCRIPT],
  ['the ending (beaten)', endingScript('beaten')],
  ['the ending (worn out)', endingScript('worn-out')],
];

describe.each(FILMS)('%s', (_name, script) => {
  it('passes every rule of a watchable film', () => {
    expect(scriptProblems(script)).toEqual([]);
  });

  it('lasts about a minute: long enough to tell, short enough for a class', () => {
    expect(scriptSeconds(script)).toBeGreaterThanOrEqual(55);
    expect(scriptSeconds(script)).toBeLessThanOrEqual(75);
  });

  it('has seven shots, each with a caption in both languages', () => {
    expect(script.shots).toHaveLength(7);
    for (const shot of script.shots) {
      for (const { caption } of shot.captions) {
        expect(caption.en).toMatch(/[A-Za-z]/);
        expect(caption.th).toMatch(/[฀-๿]/);
      }
    }
  });

  it('begins with music, so the first picture is never silent', () => {
    const first = filmSounds(script)[0];
    expect(first?.at).toBe(0);
    const music = filmSounds(script).find((s) => s.action.kind === 'music');
    expect(music?.at).toBeLessThanOrEqual(0.5);
  });

  it('stops every loop it starts, so nothing blows into the next screen', () => {
    const open = new Set<string>();
    for (const { action } of filmSounds(script)) {
      if (action.kind === 'cue' && CUES[action.id].loop) open.add(action.id);
      if (action.kind === 'stop') open.delete(action.id);
    }
    // The wind of the opening may run to its last shot (the director stops it), but never past the film.
    expect([...open].every((id) => id === 'amb-wind')).toBe(true);
  });
});

describe('the opening', () => {
  it('has the shots the stage draws, in story order', () => {
    expect(INTRO_SCRIPT.shots.map((s) => s.id)).toEqual([...INTRO_SHOT_IDS]);
  });

  it('ends on the rally with the race music and the call to chase', () => {
    const last = INTRO_SCRIPT.shots[INTRO_SCRIPT.shots.length - 1];
    expect(last?.id).toBe('rally');
    expect(
      last?.sounds.some((s) => s.action.kind === 'music' && s.action.id === 'music-race'),
    ).toBe(true);
    expect(last?.captions.at(-1)?.caption.en).toMatch(/Chase the Grinch/);
  });
});

describe('the opening as a video', () => {
  it('passes every rule of a watchable film (every caption has time to be read)', () => {
    expect(scriptProblems(INTRO_VIDEO_SCRIPT)).toEqual([]);
  });

  it('tells the same story as the 3D opening: the same shots and the same captions, in both languages', () => {
    expect(INTRO_VIDEO_SCRIPT.shots.map((s) => s.id)).toEqual(INTRO_SCRIPT.shots.map((s) => s.id));
    expect(INTRO_VIDEO_SCRIPT.shots.map((s) => s.captions)).toEqual(
      INTRO_SCRIPT.shots.map((s) => s.captions),
    );
  });

  it('puts each shot where the video cuts, and ends where the video ends', () => {
    const starts: number[] = [];
    let at = 0;
    for (const shot of INTRO_VIDEO_SCRIPT.shots) {
      starts.push(Math.round(at * 1000) / 1000);
      at += shot.seconds;
    }
    expect(starts).toEqual([...INTRO_VIDEO_SHOT_STARTS]);
    expect(scriptSeconds(INTRO_VIDEO_SCRIPT)).toBeCloseTo(INTRO_VIDEO_SECONDS, 2);
  });

  it('adds no music or noises of its own: only the lobby music is switched off as the video begins', () => {
    expect(filmSounds(INTRO_VIDEO_SCRIPT)).toEqual([
      { at: 0, action: { kind: 'music', id: null, fadeMs: 600 } },
    ]);
  });
});

describe('the ending as a video', () => {
  it('passes every rule of a watchable film, either way the battle ended', () => {
    expect(scriptProblems(endingVideoScript('beaten'))).toEqual([]);
    expect(scriptProblems(endingVideoScript('worn-out'))).toEqual([]);
  });

  it('tells the same story as the 3D ending: the same shots and the same captions', () => {
    for (const variant of ['beaten', 'worn-out'] as const) {
      const video = endingVideoScript(variant);
      const film = endingScript(variant);
      expect(video.shots.map((s) => s.id)).toEqual(film.shots.map((s) => s.id));
      // The same words; only when they come up inside the shot may differ (the video's shots are shorter).
      const words = (script: CinematicScript) =>
        script.shots.map((s) => s.captions.map((entry) => entry.caption));
      expect(words(video)).toEqual(words(film));
    }
  });

  it('puts each shot where the video cuts, and ends where the video ends', () => {
    const script = endingVideoScript('beaten');
    const starts: number[] = [];
    let at = 0;
    for (const shot of script.shots) {
      starts.push(Math.round(at * 1000) / 1000);
      at += shot.seconds;
    }
    expect(starts).toEqual([...ENDING_VIDEO_SHOT_STARTS]);
    expect(scriptSeconds(script)).toBeCloseTo(ENDING_VIDEO_SECONDS, 2);
  });

  it('adds no music or noises of its own: only the music before it is switched off as the video begins', () => {
    expect(filmSounds(endingVideoScript('beaten'))).toEqual([
      { at: 0, action: { kind: 'music', id: null, fadeMs: 600 } },
    ]);
  });
});

describe('the ending', () => {
  it('has the shots the stage draws, in story order', () => {
    expect(endingScript('beaten').shots.map((s) => s.id)).toEqual([...ENDING_SHOT_IDS]);
  });

  it('tells the same story either way; only the first caption and summary differ', () => {
    const beaten = endingScript('beaten');
    const wornOut = endingScript('worn-out');
    expect(beaten.shots[0]?.captions[0]?.caption.en).not.toBe(
      wornOut.shots[0]?.captions[0]?.caption.en,
    );
    expect(beaten.shots.slice(1)).toEqual(wornOut.shots.slice(1));
    expect(scriptSeconds(beaten)).toBe(scriptSeconds(wornOut));
  });

  it('hands the music to the podium on the same track, so it does not restart', () => {
    const ending = endingScript('beaten');
    const music = filmSounds(ending).filter((s) => s.action.kind === 'music');
    const last = music[music.length - 1];
    expect(last?.action).toMatchObject({ id: 'music-victory' });
  });
});

describe('scriptForView', () => {
  const flow = (phase: string) => ({ phase }) as never;
  it('chooses the film of the phase, and none elsewhere', () => {
    expect(scriptForView(null)).toBeNull();
    expect(scriptForView({ flow: flow('intro'), boss: { hp: 100, maxHp: 100 } })).toBe(
      INTRO_SCRIPT,
    );
    expect(scriptForView({ flow: flow('lobby'), boss: { hp: 100, maxHp: 100 } })).toBeNull();
    expect(scriptForView({ flow: flow('podium'), boss: { hp: 0, maxHp: 100 } })).toBeNull();
  });

  it('tells the opening with the video when asked to, and with the 3D film otherwise', () => {
    const view = { flow: flow('intro'), boss: { hp: 100, maxHp: 100 } };
    expect(scriptForView(view, { video: true })).toBe(INTRO_VIDEO_SCRIPT);
    expect(scriptForView(view, { video: false })).toBe(INTRO_SCRIPT);
  });

  it('tells the ending with its video when asked to, and with the 3D film otherwise', () => {
    const ending = { flow: flow('ending'), boss: { hp: 0, maxHp: 100 } };
    expect(scriptForView(ending, { video: true })).toEqual(endingVideoScript('beaten'));
    expect(scriptForView(ending, { video: false })).toEqual(endingScript('beaten'));
    const wornOut = { flow: flow('ending'), boss: { hp: 30, maxHp: 100 } };
    expect(scriptForView(wornOut, { video: true })).toEqual(endingVideoScript('worn-out'));
  });

  it('tells the beaten ending when the Grinch has no strength left, the worn-out one otherwise', () => {
    const beaten = scriptForView({ flow: flow('ending'), boss: { hp: 0, maxHp: 100 } });
    const wornOut = scriptForView({ flow: flow('ending'), boss: { hp: 30, maxHp: 100 } });
    expect(beaten?.shots[0]?.captions[0]?.caption.en).toMatch(/beaten/);
    expect(wornOut?.shots[0]?.captions[0]?.caption.en).toMatch(/worn out/);
  });
});
