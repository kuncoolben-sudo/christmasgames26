import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as web from '../src/index';
import {
  AUDIO_BASE_PATH,
  AUDIO_FORMATS,
  CUES,
  CUE_IDS,
  MUSIC_IDS,
  SFX_IDS,
  cueSources,
  isCueId,
  type CueId,
} from '../src/cues';

describe('cue registry', () => {
  it('lists every effect and every piece of music exactly once', () => {
    expect(CUE_IDS).toEqual([...SFX_IDS, ...MUSIC_IDS]);
    expect(new Set(CUE_IDS).size).toBe(CUE_IDS.length);
    expect(Object.keys(CUES).sort()).toEqual([...CUE_IDS].sort());
  });

  it('names files so they can be served and found: lower-case words joined by hyphens', () => {
    for (const id of CUE_IDS) expect(id).toMatch(/^(sfx|amb|music)(-[a-z]+)+$/);
    for (const id of MUSIC_IDS) expect(id.startsWith('music-')).toBe(true);
    for (const id of SFX_IDS) expect(/^(sfx|amb)-/.test(id)).toBe(true);
  });

  it('describes every cue completely', () => {
    for (const id of CUE_IDS) {
      const spec = CUES[id];
      expect(spec.seconds, id).toBeGreaterThan(0);
      expect(spec.seconds, id).toBeLessThan(40);
      expect(spec.gain, id).toBeGreaterThan(0);
      expect(spec.gain, id).toBeLessThanOrEqual(1);
      expect(spec.label.length, id).toBeGreaterThan(5);
    }
  });

  it('makes music loop and effects play once (the wind is the one looping ambience)', () => {
    for (const id of MUSIC_IDS) {
      expect(CUES[id].kind).toBe('music');
      expect(CUES[id].loop).toBe(true);
    }
    const looping = SFX_IDS.filter((id) => CUES[id].loop);
    expect(looping).toEqual(['amb-wind']);
    for (const id of SFX_IDS) expect(CUES[id].kind).toBe('sfx');
  });

  it('keeps the music under the effects in the mix, so a sting or a word is always on top', () => {
    const music = Math.max(...MUSIC_IDS.map((id) => CUES[id].gain));
    const effects = Math.min(...SFX_IDS.filter((id) => !CUES[id].loop).map((id) => CUES[id].gain));
    expect(music).toBeLessThan(effects);
    // The quiz groove sits under spoken questions: the quietest music of all.
    expect(CUES['music-quiz'].gain).toBe(Math.min(...MUSIC_IDS.map((id) => CUES[id].gain)));
  });

  it('serves every cue as Ogg first and MP3 as the fallback', () => {
    expect(AUDIO_FORMATS).toEqual(['ogg', 'mp3']);
    expect(AUDIO_BASE_PATH).toBe('/audio');
    expect(cueSources('music-race')).toEqual(['/audio/music-race.ogg', '/audio/music-race.mp3']);
    expect(cueSources('sfx-hit', '/cdn/sounds')).toEqual([
      '/cdn/sounds/sfx-hit.ogg',
      '/cdn/sounds/sfx-hit.mp3',
    ]);
  });

  it('recognises its own ids and nothing else, prototype names included', () => {
    for (const id of CUE_IDS) expect(isCueId(id)).toBe(true);
    for (const text of ['', 'sfx-nothing', 'music', 'toString', '__proto__', 'constructor']) {
      expect(isCueId(text)).toBe(false);
    }
    const id: string = 'music-race';
    if (isCueId(id)) expect(CUES[id satisfies CueId].loop).toBe(true);
  });
});

describe('what the web app may import', () => {
  it('is the registry only: no synthesis code travels to the browser', () => {
    expect(Object.keys(web).sort()).toEqual(
      [
        'AUDIO_BASE_PATH',
        'AUDIO_FORMATS',
        'CUES',
        'CUE_IDS',
        'MUSIC_IDS',
        'SFX_IDS',
        'cueSources',
        'isCueId',
      ].sort(),
    );
    const source = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
    expect(new Set(imports)).toEqual(new Set(['./cues']));
    const cues = readFileSync(new URL('../src/cues.ts', import.meta.url), 'utf8');
    expect(cues).not.toMatch(/^import /m);
  });
});
