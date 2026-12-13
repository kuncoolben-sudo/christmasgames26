import { describe, expect, it, vi } from 'vitest';
import type { SpeechOptions } from './audio-manager';
import { normalizeSpeechText, recordedSpeech, type SpeechManifest } from './recorded-speech';
import { FakeSpeech } from './testing/fakes';

/** An audio element a test plays by hand: `end()` says the file finished, `fail()` that it could not play. */
class FakeAudio {
  src = '';
  volume = 1;
  currentTime = 0;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readonly played: string[] = [];
  paused = 0;
  rejectPlay = false;

  play(): Promise<void> {
    this.played.push(this.src);
    return this.rejectPlay ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve();
  }
  pause(): void {
    this.paused += 1;
  }
  end(): void {
    this.onended?.();
  }
  fail(): void {
    this.onerror?.();
  }
}

const OPTIONS: SpeechOptions = { lang: 'en-US', volume: 0.7, rate: 0.85 };

async function setup(manifest: SpeechManifest = { gift: 'g1.mp3', 'christmas tree': 'ct.mp3' }) {
  const fallback = new FakeSpeech();
  const audio = new FakeAudio();
  const amplify = vi.fn();
  const speech = recordedSpeech(fallback, {
    loadManifest: () => Promise.resolve(manifest),
    createAudio: () => audio as unknown as HTMLAudioElement,
    amplify,
    baseUrl: '/speech/',
  });
  await Promise.resolve(); // the manifest has loaded
  return { speech, fallback, audio, amplify };
}

describe('normalizeSpeechText', () => {
  it('trims, lower-cases and collapses spaces, like the build script', () => {
    expect(normalizeSpeechText('  Christmas   Tree ')).toBe('christmas tree');
  });
});

describe('recordedSpeech', () => {
  it('plays a word that has a recording from its file, at the volume it was asked for', async () => {
    const { speech, fallback, audio } = await setup();
    const onEnd = vi.fn();
    speech.speak('Gift', { ...OPTIONS, onEnd });
    expect(audio.played).toEqual(['/speech/g1.mp3']);
    expect(audio.volume).toBe(0.7);
    expect(fallback.log).toEqual([]);
    audio.end();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('tells when a recorded word starts to be heard, and makes the one audio element louder once', async () => {
    const { speech, audio, amplify } = await setup();
    const onStart = vi.fn();
    speech.speak('Gift', { ...OPTIONS, onStart });
    expect(onStart).not.toHaveBeenCalled(); // not until the browser has really started playing
    await Promise.resolve();
    await Promise.resolve();
    expect(onStart).toHaveBeenCalledTimes(1);

    audio.end();
    speech.speak('Christmas tree', OPTIONS);
    expect(amplify).toHaveBeenCalledTimes(1);
  });

  it('passes the start of a word the browser voice says on to the caller', async () => {
    const { speech, fallback } = await setup();
    const onStart = vi.fn();
    speech.speak('Candle', { ...OPTIONS, onStart });
    fallback.start();
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('says a word without a recording with the browser voice', async () => {
    const { speech, fallback, audio } = await setup();
    const onEnd = vi.fn();
    speech.speak('Candle', { ...OPTIONS, onEnd });
    expect(audio.played).toEqual([]);
    expect(fallback.spoken.map((s) => s.text)).toEqual(['Candle']);
    fallback.finish();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('says everything with the browser voice while the manifest is missing or not loaded yet', async () => {
    const { speech, fallback, audio } = await setup({});
    speech.speak('Gift', OPTIONS);
    expect(audio.played).toEqual([]);
    expect(fallback.spoken).toHaveLength(1);
  });

  it('says several words one after the other, recordings and browser voice mixed', async () => {
    const { speech, fallback, audio } = await setup();
    const ends: string[] = [];
    for (const word of ['Gift', 'Candle', 'Christmas tree']) {
      speech.speak(word, { ...OPTIONS, onEnd: () => ends.push(word) });
    }
    // Only the first word has started; the others wait their turn.
    expect(audio.played).toEqual(['/speech/g1.mp3']);
    expect(fallback.log).toEqual([]);

    audio.end();
    expect(fallback.log).toEqual(['say:Candle']);
    expect(audio.played).toHaveLength(1);

    fallback.finish();
    expect(audio.played).toEqual(['/speech/g1.mp3', '/speech/ct.mp3']);
    audio.end();
    expect(ends).toEqual(['Gift', 'Candle', 'Christmas tree']);
  });

  it('falls back to the browser voice when the file cannot be played', async () => {
    const { speech, fallback, audio } = await setup();
    audio.rejectPlay = true;
    const onEnd = vi.fn();
    speech.speak('Gift', { ...OPTIONS, onEnd });
    await Promise.resolve();
    await Promise.resolve();
    expect(fallback.spoken.map((s) => s.text)).toEqual(['Gift']);
    fallback.finish();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('falls back when the file fails to load, once', async () => {
    const { speech, fallback, audio } = await setup();
    speech.speak('Gift', OPTIONS);
    audio.fail();
    audio.fail();
    expect(fallback.spoken).toHaveLength(1);
  });

  it('cancel stops the file, clears the queue and cuts off the browser voice', async () => {
    const { speech, fallback, audio } = await setup();
    const onEnd = vi.fn();
    speech.speak('Gift', { ...OPTIONS, onEnd });
    speech.speak('Candle', { ...OPTIONS, onEnd });
    speech.cancel();
    expect(audio.paused).toBe(1);
    expect(fallback.log).toContain('cancel');

    // What the cut-off word reports afterwards is ignored: the queue does not move on by itself.
    audio.end();
    expect(onEnd).not.toHaveBeenCalled();
    expect(fallback.spoken).toHaveLength(0);

    // The next words play normally.
    speech.speak('Christmas tree', OPTIONS);
    expect(audio.played).toEqual(['/speech/g1.mp3', '/speech/ct.mp3']);
  });
});
