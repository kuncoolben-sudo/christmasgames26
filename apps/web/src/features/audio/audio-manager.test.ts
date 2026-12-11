import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../../lib/storage';
import { AudioManager, type SpeechPort } from './audio-manager';

/** A stand-in for Howler: records calls, and exposes a controllable Web Audio context. */
const howler = vi.hoisted(() => {
  class MockHowl {
    played = 0;
    stopped = 0;
    unloaded = 0;
    constructor(readonly options: unknown) {
      howler.howls.push(this);
    }
    play(): number {
      this.played += 1;
      return 1;
    }
    stop(): this {
      this.stopped += 1;
      return this;
    }
    unload(): null {
      this.unloaded += 1;
      return null;
    }
  }
  const howler = {
    howls: [] as MockHowl[],
    MockHowl,
    ctx: undefined as unknown,
    masterGain: {} as unknown,
    volumes: [] as number[],
    mutes: [] as boolean[],
  };
  return howler;
});

vi.mock('howler', () => ({
  Howl: howler.MockHowl,
  Howler: {
    get ctx() {
      return howler.ctx;
    },
    get masterGain() {
      return howler.masterGain;
    },
    volume: (value: number) => void howler.volumes.push(value),
    mute: (value: boolean) => void howler.mutes.push(value),
  },
}));

interface Note {
  frequency: number;
  type: string;
  startAt: number | null;
  stopAt: number | null;
}

class FakeAudioContext extends EventTarget {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 10;
  resumeWorks = true;
  stayRunning = true;
  readonly notes: Note[] = [];

  resume(): Promise<void> {
    if (!this.resumeWorks) return Promise.reject(new Error('NotAllowedError'));
    if (this.stayRunning) this.setState('running');
    return Promise.resolve();
  }

  setState(next: 'suspended' | 'running'): void {
    this.state = next;
    this.dispatchEvent(new Event('statechange'));
  }

  createOscillator() {
    const note: Note = { frequency: 0, type: '', startAt: null, stopAt: null };
    this.notes.push(note);
    return {
      set type(value: string) {
        note.type = value;
      },
      frequency: {
        set value(hz: number) {
          note.frequency = hz;
        },
      },
      connect: () => undefined,
      start: (at: number) => {
        note.startAt = at;
      },
      stop: (at: number) => {
        note.stopAt = at;
      },
    };
  }

  createGain() {
    return {
      gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
      connect: () => undefined,
    };
  }
}

/** What the browser's voice was asked to do, in order. */
class FakeSpeech implements SpeechPort {
  readonly log: string[] = [];
  readonly spoken: { text: string; lang: string; volume: number; rate: number }[] = [];
  speak(text: string, options: { lang: string; volume: number; rate: number }): void {
    this.spoken.push({ text, ...options });
    this.log.push(`say:${text}`);
  }
  cancel(): void {
    this.log.push('cancel');
  }
}

function manager(
  store = createMemoryStore(),
  speech: SpeechPort | null = null,
): { audio: AudioManager; ctx: FakeAudioContext } {
  const ctx = new FakeAudioContext();
  howler.ctx = ctx;
  return { audio: new AudioManager(store, speech), ctx };
}

beforeEach(() => {
  howler.howls.length = 0;
  howler.volumes.length = 0;
  howler.mutes.length = 0;
  howler.ctx = undefined;
});

describe('unlock', () => {
  it('starts locked, and unlocking resumes the context and tells subscribers', async () => {
    const { audio, ctx } = manager();
    const listener = vi.fn();
    audio.subscribe(listener);
    expect(audio.getSnapshot().unlocked).toBe(false);

    await expect(audio.unlock()).resolves.toBe(true);

    expect(ctx.state).toBe('running');
    expect(audio.getSnapshot().unlocked).toBe(true);
    expect(listener).toHaveBeenCalled();
  });

  it('applies the saved volume and mute state to Howler', async () => {
    const store = createMemoryStore();
    store.setItem('reindeer.audio.v1', JSON.stringify({ muted: true, volume: 0.3 }));
    const { audio } = manager(store);
    await audio.unlock();
    expect(howler.volumes.at(-1)).toBe(0.3);
    expect(howler.mutes.at(-1)).toBe(true);
  });

  it('reports false when the browser has no Web Audio', async () => {
    const audio = new AudioManager(createMemoryStore());
    howler.ctx = undefined;
    await expect(audio.unlock()).resolves.toBe(false);
  });

  it('reports false when the browser refuses to resume', async () => {
    const { audio, ctx } = manager();
    ctx.resumeWorks = false;
    await expect(audio.unlock()).resolves.toBe(false);
    expect(audio.getSnapshot().unlocked).toBe(false);
  });

  it('reports false when the context stays suspended', async () => {
    const { audio, ctx } = manager();
    ctx.stayRunning = false;
    await expect(audio.unlock()).resolves.toBe(false);
  });

  it('follows the context when the OS suspends it (phone call, app switch)', async () => {
    const { audio, ctx } = manager();
    await audio.unlock();
    ctx.setState('suspended');
    expect(audio.getSnapshot().unlocked).toBe(false);
    ctx.setState('running');
    expect(audio.getSnapshot().unlocked).toBe(true);
  });
});

describe('mute and volume', () => {
  it('pushes changes to Howler and remembers them for the next visit', () => {
    const store = createMemoryStore();
    const { audio } = manager(store);
    audio.setMuted(true);
    audio.setVolume(0.4);

    expect(howler.mutes.at(-1)).toBe(true);
    expect(howler.volumes.at(-1)).toBe(0.4);

    const { audio: next } = manager(store);
    expect(next.getSnapshot()).toMatchObject({ muted: true, volume: 0.4 });
  });

  it('clamps the volume to 0–1 and replaces nonsense with the default', () => {
    const { audio } = manager();
    audio.setVolume(7);
    expect(audio.getSnapshot().volume).toBe(1);
    audio.setVolume(-1);
    expect(audio.getSnapshot().volume).toBe(0);
    audio.setVolume(Number.NaN);
    expect(audio.getSnapshot().volume).toBe(0.8);
  });

  it('ignores corrupt saved preferences', () => {
    const store = createMemoryStore();
    store.setItem('reindeer.audio.v1', '{broken');
    expect(manager(store).audio.getSnapshot()).toMatchObject({ muted: false, volume: 0.8 });

    store.setItem('reindeer.audio.v1', JSON.stringify({ muted: 'yes', volume: 'loud' }));
    expect(manager(store).audio.getSnapshot()).toMatchObject({ muted: false, volume: 0.8 });
  });

  it('keeps working when storage throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => undefined,
    };
    const { audio } = manager(broken);
    expect(() => audio.setMuted(true)).not.toThrow();
    expect(audio.getSnapshot().muted).toBe(true);
  });

  it('does not notify when nothing changed', () => {
    const { audio } = manager();
    const listener = vi.fn();
    audio.subscribe(listener);
    audio.setMuted(false);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('test jingle', () => {
  it('refuses to play while locked, muted or without Web Audio', async () => {
    const { audio } = manager();
    expect(audio.playTestTone()).toBe(false); // locked

    await audio.unlock();
    audio.setMuted(true);
    expect(audio.playTestTone()).toBe(false); // muted

    howler.ctx = undefined;
    audio.setMuted(false);
    expect(audio.playTestTone()).toBe(false); // no Web Audio
  });

  it('plays a four-note C major arpeggio on the master gain', async () => {
    const { audio, ctx } = manager();
    await audio.unlock();
    expect(audio.playTestTone()).toBe(true);

    expect(ctx.notes.map((note) => note.frequency)).toEqual([523.25, 659.25, 783.99, 1046.5]);
    expect(ctx.notes.every((note) => note.type === 'triangle')).toBe(true);
    const starts = ctx.notes.map((note) => note.startAt ?? Number.NaN);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(starts[0]).toBeGreaterThan(ctx.currentTime);
    expect(ctx.notes.every((note) => (note.stopAt ?? 0) > (note.startAt ?? 0))).toBe(true);
  });
});

describe('clips', () => {
  it('registers a clip once per id', () => {
    const { audio } = manager();
    audio.registerClip('bell', ['bell.webm', 'bell.mp3']);
    audio.registerClip('bell', ['other.mp3']);
    expect(howler.howls).toHaveLength(1);
    expect(howler.howls[0]?.options).toEqual({ src: ['bell.webm', 'bell.mp3'], preload: true });
  });

  it('plays only known clips, and only when unlocked and not muted', async () => {
    const { audio } = manager();
    audio.registerClip('bell', ['bell.mp3']);

    expect(audio.play('bell')).toBe(false); // locked
    await audio.unlock();
    expect(audio.play('missing')).toBe(false);
    audio.setMuted(true);
    expect(audio.play('bell')).toBe(false);
    audio.setMuted(false);
    expect(audio.play('bell')).toBe(true);
    expect(howler.howls[0]?.played).toBe(1);
  });

  it('stops and frees clips', () => {
    const { audio } = manager();
    audio.registerClip('a', ['a.mp3']);
    audio.registerClip('b', ['b.mp3']);

    audio.stopAll();
    expect(howler.howls.map((howl) => howl.stopped)).toEqual([1, 1]);

    audio.dispose();
    expect(howler.howls.map((howl) => howl.unloaded)).toEqual([1, 1]);
    audio.registerClip('a', ['a.mp3']); // the registry was emptied
    expect(howler.howls).toHaveLength(3);
  });
});

describe('pronunciation (the browser voice)', () => {
  function speaking(store = createMemoryStore()) {
    const speech = new FakeSpeech();
    return { ...manager(store, speech), speech };
  }

  it('says the words one after the other, slowly, in English, at the master volume', async () => {
    const { audio, speech } = speaking();
    await audio.unlock();
    audio.setVolume(0.6);

    expect(audio.pronounce(['Gift', 'Christmas tree', 'Candle', 'Stocking'])).toBe('ok');

    expect(speech.spoken.map((s) => s.text)).toEqual([
      'Gift',
      'Christmas tree',
      'Candle',
      'Stocking',
    ]);
    expect(speech.spoken.every((s) => s.lang === 'en-US' && s.volume === 0.6)).toBe(true);
    expect(speech.spoken.every((s) => s.rate < 1)).toBe(true);
  });

  it('cuts off what was being said before it starts, so words never pile up', async () => {
    const { audio, speech } = speaking();
    await audio.unlock();
    audio.pronounce(['Gift', 'Candle']);
    audio.pronounce(['Bell']);
    expect(speech.log).toEqual(['cancel', 'say:Gift', 'say:Candle', 'cancel', 'say:Bell']);
  });

  it('takes another language when asked, and skips blank words', async () => {
    const { audio, speech } = speaking();
    await audio.unlock();
    audio.pronounce(['  ', 'สวัสดี'], { lang: 'th-TH' });
    expect(speech.spoken).toEqual([expect.objectContaining({ text: 'สวัสดี', lang: 'th-TH' })]);
  });

  it('stays silent until sound is enabled, and while muted', async () => {
    const { audio, speech } = speaking();
    expect(audio.pronounce(['Gift'])).toBe('sound-off');
    await audio.unlock();
    audio.setMuted(true);
    expect(audio.pronounce(['Gift'])).toBe('sound-off');
    expect(speech.spoken).toEqual([]);
    audio.setMuted(false);
    expect(audio.pronounce(['Gift'])).toBe('ok');
  });

  it('says so when the browser has no voice', async () => {
    const { audio } = manager(createMemoryStore(), null);
    await audio.unlock();
    expect(audio.canSpeak).toBe(false);
    expect(audio.pronounce(['Gift'])).toBe('unsupported');
  });

  it('knows when it can speak', () => {
    expect(speaking().audio.canSpeak).toBe(true);
  });

  it('goes quiet at once when muted, and when everything is stopped', async () => {
    const { audio, speech } = speaking();
    await audio.unlock();
    audio.pronounce(['Gift']);
    speech.log.length = 0;

    audio.setMuted(true);
    expect(speech.log).toEqual(['cancel']);
    audio.setMuted(false);
    speech.log.length = 0;

    audio.stopAll();
    expect(speech.log).toEqual(['cancel']);
    audio.cancelSpeech();
    expect(speech.log).toEqual(['cancel', 'cancel']);
  });

  it('does not touch the voice when unmuting, and is safe to stop without one', () => {
    const { audio, speech } = speaking();
    audio.setMuted(false);
    expect(speech.log).toEqual([]);

    const silent = manager(createMemoryStore(), null).audio;
    expect(() => {
      silent.setMuted(true);
      silent.stopAll();
      silent.cancelSpeech();
    }).not.toThrow();
  });
});
