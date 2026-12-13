import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CUES, CUE_IDS } from '@reindeer/sound';
import { createMemoryStore } from '../../lib/storage';
import { AudioManager, MUSIC_FADE_MS } from './audio-manager';
import { FakeAudioContext, FakeSpeech, ManualTimers } from './testing/fakes';
import { howlerFake as howler } from './testing/howler-fake';

vi.mock('howler', async () => (await import('./testing/howler-fake')).howlerModule());

function setup(store = createMemoryStore()) {
  const ctx = new FakeAudioContext();
  howler.ctx = ctx;
  const timers = new ManualTimers();
  const speech = new FakeSpeech();
  const audio = new AudioManager(store, speech, {
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  const howl = (id: string) => {
    const found = howler.forCue(id);
    if (!found) throw new Error(`no player for ${id}`);
    return found;
  };
  return { audio, ctx, timers, speech, howl, store };
}

async function unlocked(store = createMemoryStore()) {
  const kit = setup(store);
  await kit.audio.unlock();
  return kit;
}

beforeEach(() => {
  howler.reset();
});

describe('the game sounds', () => {
  it('loads every cue of the registry, Ogg first and MP3 as the fallback, once sound is unlocked', async () => {
    const { audio } = setup();
    expect(howler.howls).toHaveLength(0); // nothing is fetched before the teacher enables sound
    await audio.unlock();

    expect(howler.howls).toHaveLength(CUE_IDS.length);
    for (const id of CUE_IDS) {
      const player = howler.forCue(id);
      expect(player?.options.src).toEqual([`/audio/${id}.ogg`, `/audio/${id}.mp3`]);
      expect(player?.options.preload).toBe(true);
      expect(player?.options.loop).toBe(CUES[id].loop);
      expect(player?.options.volume).toBe(CUES[id].gain);
    }
  });

  it('does not let Howler suspend the context in a quiet moment of the lesson', async () => {
    expect(howler.autoSuspend).toBe(true);
    await unlocked();
    expect(howler.autoSuspend).toBe(false);
  });

  it('plays an effect once, at the level the registry gives it, only when sound is on', async () => {
    const { audio, howl } = setup();
    expect(audio.playCue('sfx-lock')).toBe(false); // locked
    await audio.unlock();
    audio.setMuted(true);
    expect(audio.playCue('sfx-lock')).toBe(false); // muted
    audio.setMuted(false);

    expect(audio.playCue('sfx-lock')).toBe(true);
    expect(howl('sfx-lock').played).toBe(1);
    expect(howl('sfx-lock').soundVolumes).toEqual([]); // the Howl's own level is already the registry's
    expect(howl('sfx-lock').rates).toEqual([]);
  });

  it('plays an effect faster and quieter on request (the answer ticks climb in pitch)', async () => {
    const { audio, howl } = await unlocked();
    audio.playCue('sfx-answer-in', { rate: 1.25, volume: 0.5 });
    expect(howl('sfx-answer-in').rates).toEqual([1.25]);
    expect(howl('sfx-answer-in').soundVolumes).toEqual([CUES['sfx-answer-in'].gain * 0.5]);
  });

  it('keeps one ambience running however often it is asked for, and fades it out on request', async () => {
    const { audio, howl, timers } = await unlocked();
    expect(audio.playCue('amb-wind')).toBe(true);
    expect(audio.playCue('amb-wind')).toBe(true);
    expect(howl('amb-wind').played).toBe(1);

    audio.stopCue('amb-wind', 800);
    expect(howl('amb-wind').fades.at(-1)).toEqual({ from: CUES['amb-wind'].gain, to: 0, ms: 800 });
    expect(howl('amb-wind').stopped).toBe(0);
    timers.advance(900);
    expect(howl('amb-wind').stopped).toBe(1);

    // After a fade-out it comes back at its full level.
    audio.playCue('amb-wind');
    expect(howl('amb-wind').level).toBe(CUES['amb-wind'].gain);
    expect(howl('amb-wind').played).toBe(2);
  });

  it('stops an effect at once, and ignores stopping one that is not playing', async () => {
    const { audio, howl } = await unlocked();
    audio.stopCue('sfx-reveal');
    expect(howl('sfx-reveal').stopped).toBe(0);
    audio.playCue('sfx-reveal');
    audio.stopCue('sfx-reveal');
    expect(howl('sfx-reveal').stopped).toBe(1);
  });

  it('counts a file that cannot be loaded, warns once, and carries on', async () => {
    const { audio, howl } = await unlocked();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const listener = vi.fn();
    audio.subscribe(listener);

    howl('sfx-hit').emit('loaderror');
    howl('sfx-hit').emit('loaderror');
    howl('music-boss').emit('loaderror');

    expect(audio.getSnapshot().loadErrors).toBe(2);
    expect(audio.failedCues).toEqual(['sfx-hit', 'music-boss']);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalled();
    expect(audio.playCue('sfx-hit')).toBe(true); // asking for it is still harmless
    warn.mockRestore();
  });
});

describe('the music', () => {
  it('remembers music asked for while sound is locked and starts it the moment sound is unlocked', async () => {
    const { audio, howl } = setup();
    audio.startMusic('music-lobby');
    expect(audio.getSnapshot().music).toBeNull();

    await audio.unlock();
    expect(audio.getSnapshot().music).toBe('music-lobby');
    expect(howl('music-lobby').played).toBe(1);
    expect(howl('music-lobby').fades.at(-1)).toEqual({
      from: 0,
      to: CUES['music-lobby'].gain,
      ms: MUSIC_FADE_MS,
    });
  });

  it('tells subscribers which loop is the music', async () => {
    const { audio } = await unlocked();
    const seen: (string | null)[] = [];
    audio.subscribe(() => seen.push(audio.getSnapshot().music));
    audio.startMusic('music-quiz');
    audio.startMusic('music-race');
    audio.startMusic(null);
    expect(seen).toEqual(['music-quiz', 'music-race', null]);
  });

  it('does not restart the loop that already plays', async () => {
    const { audio, howl } = await unlocked();
    audio.startMusic('music-quiz');
    audio.startMusic('music-quiz');
    audio.startMusic('music-quiz');
    expect(howl('music-quiz').played).toBe(1);
  });

  it('blends into the next loop and lets the old one go once it is silent', async () => {
    const { audio, howl, timers } = await unlocked();
    audio.startMusic('music-quiz');
    audio.startMusic('music-race', { fadeMs: 2000 });

    expect(audio.getSnapshot().music).toBe('music-race');
    expect(howl('music-quiz').fades.at(-1)).toEqual({
      from: CUES['music-quiz'].gain,
      to: 0,
      ms: 2000,
    });
    expect(howl('music-race').fades.at(-1)).toEqual({
      from: 0,
      to: CUES['music-race'].gain,
      ms: 2000,
    });
    timers.advance(2100);
    expect(howl('music-quiz').stopped).toBe(1);
    expect(howl('music-race').stopped).toBe(0);
  });

  it('fades to silence when told there is no music', async () => {
    const { audio, howl, timers } = await unlocked();
    audio.startMusic('music-victory');
    audio.startMusic(null, { fadeMs: 500 });
    expect(audio.getSnapshot().music).toBeNull();
    timers.advance(600);
    expect(howl('music-victory').stopped).toBe(1);
  });

  it('has a music switch of its own that is remembered and leaves effects alone', async () => {
    const store = createMemoryStore();
    const { audio, howl, timers } = await unlocked(store);
    audio.startMusic('music-race');

    audio.setMusicOn(false);
    expect(audio.getSnapshot()).toMatchObject({ musicOn: false, music: null });
    timers.advance(1500);
    expect(howl('music-race').stopped).toBe(1);
    audio.startMusic('music-boss'); // wanted, but the switch is off
    expect(howl('music-boss').played).toBe(0);
    expect(audio.playCue('sfx-lock')).toBe(true); // effects are not music

    audio.setMusicOn(true);
    expect(audio.getSnapshot().music).toBe('music-boss');
    expect(howl('music-boss').played).toBe(1);

    const next = setup(store);
    expect(next.audio.getSnapshot().musicOn).toBe(true);
    audio.setMusicOn(false);
    expect(setup(store).audio.getSnapshot().musicOn).toBe(false);
  });

  it('keeps playing under a mute, so unmuting brings it back without a restart', async () => {
    const { audio, howl } = await unlocked();
    audio.startMusic('music-ending');
    audio.setMuted(true);
    audio.setMuted(false);
    expect(audio.getSnapshot().music).toBe('music-ending');
    expect(howl('music-ending').played).toBe(1);
  });

  it('follows the audio context: silent while the browser suspends it, back when it resumes', async () => {
    const { audio, ctx, howl, timers } = await unlocked();
    audio.startMusic('music-lobby');
    ctx.setState('suspended');
    expect(audio.getSnapshot().music).toBeNull();
    ctx.setState('running');
    timers.advance(10);
    expect(audio.getSnapshot().music).toBe('music-lobby');
    expect(howl('music-lobby').played).toBe(1); // it never stopped, so it was not restarted
  });

  it('goes quiet while the lesson is paused and returns when it resumes', async () => {
    const { audio, howl } = await unlocked();
    audio.startMusic('music-boss');
    audio.setPaused(true);
    expect(howl('music-boss').fades.at(-1)?.to).toBe(0);
    audio.setPaused(false);
    expect(howl('music-boss').fades.at(-1)?.to).toBe(CUES['music-boss'].gain);
  });

  it('stopAll silences the music and forgets what was wanted', async () => {
    const { audio, howl, timers } = await unlocked();
    audio.startMusic('music-quiz');
    audio.stopAll();
    expect(audio.getSnapshot().music).toBeNull();
    expect(howl('music-quiz').stopped).toBe(1);
    audio.setMusicOn(false);
    audio.setMusicOn(true);
    timers.advance(2000);
    expect(audio.getSnapshot().music).toBeNull(); // nothing is wanted any more
  });
});

describe('ducking under speech', () => {
  const level = (howl: { fades: { to: number }[] }) => howl.fades.at(-1)?.to;

  it('turns the music down while words are spoken and back up when the last one ends', async () => {
    const { audio, howl, speech } = await unlocked();
    audio.startMusic('music-quiz');
    const normal = CUES['music-quiz'].gain;

    audio.pronounce(['Gift', 'Candle']);
    expect(level(howl('music-quiz'))).toBeCloseTo(normal * 0.15, 9);

    speech.finish(1);
    expect(level(howl('music-quiz'))).toBeCloseTo(normal * 0.15, 9); // one word still to come
    speech.finish(1);
    expect(level(howl('music-quiz'))).toBeCloseTo(normal, 9);
  });

  it('is not fooled by the end of a word that was cut off by the next request', async () => {
    const { audio, howl, speech } = await unlocked();
    audio.startMusic('music-quiz');
    const normal = CUES['music-quiz'].gain;

    audio.pronounce(['Gift', 'Candle']);
    audio.pronounce(['Bell']);
    speech.finish(2); // the browser reports the two that were cut off
    expect(level(howl('music-quiz'))).toBeCloseTo(normal * 0.15, 9);
    speech.finish(1); // and now the one that was really spoken
    expect(level(howl('music-quiz'))).toBeCloseTo(normal, 9);
  });

  it('brings the music back at once when speech is cancelled', async () => {
    const { audio, howl } = await unlocked();
    audio.startMusic('music-quiz');
    audio.pronounce(['Gift']);
    audio.cancelSpeech();
    expect(level(howl('music-quiz'))).toBeCloseTo(CUES['music-quiz'].gain, 9);
  });

  it('brings the music back by itself if the browser never says the words have ended', async () => {
    const { audio, howl, timers } = await unlocked();
    audio.startMusic('music-quiz');
    audio.pronounce(['Gift', 'Candle']);
    timers.advance(1500 + 2 * 4000 - 1);
    expect(level(howl('music-quiz'))).toBeCloseTo(CUES['music-quiz'].gain * 0.15, 9);
    timers.advance(2);
    expect(level(howl('music-quiz'))).toBeCloseTo(CUES['music-quiz'].gain, 9);
  });

  it('does not duck for words that are never spoken', async () => {
    const { audio, howl } = setup();
    audio.startMusic('music-quiz');
    expect(audio.pronounce(['Gift'])).toBe('sound-off');
    await audio.unlock();
    const before = howl('music-quiz').fades.length;
    audio.pronounce(['  ']); // nothing to say
    expect(howl('music-quiz').fades).toHaveLength(before);
  });

  it('lets the pause win over the speech, whichever ends first', async () => {
    const { audio, howl, speech } = await unlocked();
    audio.startMusic('music-quiz');
    audio.setPaused(true);
    audio.pronounce(['Gift']);
    speech.finishAll();
    expect(level(howl('music-quiz'))).toBe(0); // still paused
    audio.setPaused(false);
    expect(level(howl('music-quiz'))).toBeCloseTo(CUES['music-quiz'].gain, 9);
  });
});
