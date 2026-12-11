import { describe, expect, it, vi } from 'vitest';
import { StoryClock } from './clock';
import { LATE_SECONDS, StoryDirector, type StoryAudio } from './director';
import type { CinematicScript, Shot } from './script';

const caption = (n: number) => ({ en: `English ${n}`, th: `ไทย ${n}` });

function shot(id: string, seconds: number, extra: Partial<Shot> = {}): Shot {
  return {
    id,
    summary: id,
    seconds,
    still: 1,
    captions: [{ at: 0, caption: caption(1) }],
    sounds: [],
    ...extra,
  };
}

/** Three shots of 4, 5 and 6 seconds with sounds in each. */
const SCRIPT: CinematicScript = {
  id: 'intro',
  shots: [
    shot('one', 4, {
      captions: [
        { at: 0, caption: caption(1) },
        { at: 2, caption: caption(2) },
      ],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-lobby' } },
        { at: 0.5, action: { kind: 'cue', id: 'amb-wind' } },
        { at: 1, action: { kind: 'cue', id: 'sfx-sleigh-bells', rate: 1.1 } },
      ],
    }),
    shot('two', 5, {
      captions: [{ at: 0.2, caption: caption(3) }],
      sounds: [
        { at: 0, action: { kind: 'music', id: 'music-story-dark', fadeMs: 800 } },
        { at: 1, action: { kind: 'cue', id: 'sfx-sneer', volume: 0.8 } },
        { at: 3, action: { kind: 'stop', id: 'amb-wind', fadeMs: 200 } },
      ],
    }),
    shot('three', 6, {
      captions: [{ at: 0, caption: caption(4) }],
      sounds: [{ at: 2, action: { kind: 'cue', id: 'sfx-crash' } }],
    }),
  ],
};

function setup(script: CinematicScript = SCRIPT) {
  let now = 1_000;
  const audio = {
    playCue: vi.fn<StoryAudio['playCue']>(),
    stopCue: vi.fn<StoryAudio['stopCue']>(),
    startMusic: vi.fn<StoryAudio['startMusic']>(),
  };
  const director = new StoryDirector(script, audio, new StoryClock(() => now));
  const advance = (seconds: number) => {
    now += seconds * 1000;
    director.update();
  };
  return { director, audio, advance };
}

describe('StoryDirector', () => {
  it('does nothing until the film is started', () => {
    const { director, audio, advance } = setup();
    advance(10);
    expect(director.getSnapshot()).toMatchObject({ started: false, caption: null });
    expect(audio.playCue).not.toHaveBeenCalled();
    expect(audio.startMusic).not.toHaveBeenCalled();
  });

  it('knows how long the film is, and holds at its end', () => {
    const { director, advance } = setup();
    expect(director.total).toBe(15);
    director.start();
    advance(40);
    expect(director.seconds).toBe(15);
  });

  it('starts on the first shot with its first caption and plays what is due at 0', () => {
    const { director, audio } = setup();
    director.start();
    expect(director.getSnapshot()).toMatchObject({
      started: true,
      shot: 0,
      shotId: 'one',
      finished: false,
      caption: caption(1),
    });
    expect(audio.startMusic).toHaveBeenCalledWith('music-lobby', undefined);
  });

  it('plays each sound once, at its time, with its options', () => {
    const { director, audio, advance } = setup();
    director.start();
    advance(0.4);
    expect(audio.playCue).not.toHaveBeenCalled();
    advance(0.2);
    expect(audio.playCue).toHaveBeenCalledWith('amb-wind', { rate: undefined, volume: undefined });
    advance(0.5);
    expect(audio.playCue).toHaveBeenCalledWith('sfx-sleigh-bells', {
      rate: 1.1,
      volume: undefined,
    });
    advance(0.01);
    advance(0.01);
    expect(audio.playCue).toHaveBeenCalledTimes(2);
  });

  it('crossfades the music at the start of the next shot, with the fade the script gives', () => {
    const { director, audio, advance } = setup();
    director.start();
    advance(4.1);
    expect(audio.startMusic).toHaveBeenLastCalledWith('music-story-dark', { fadeMs: 800 });
    expect(director.getSnapshot()).toMatchObject({ shot: 1, shotId: 'two' });
  });

  it('stops a loop when the script says so, with its fade', () => {
    const { director, audio, advance } = setup();
    director.start();
    advance(7.5);
    expect(audio.stopCue).toHaveBeenCalledWith('amb-wind', 200);
  });

  it('moves the caption inside a shot and across shots', () => {
    const { director, advance } = setup();
    director.start();
    advance(2.5);
    expect(director.getSnapshot().caption).toEqual(caption(2));
    advance(2);
    // Shot two starts at 4 s; its first caption comes at 0.2 s.
    expect(director.getSnapshot()).toMatchObject({ shotId: 'two', caption: caption(3) });
    advance(5);
    expect(director.getSnapshot()).toMatchObject({ shotId: 'three', caption: caption(4) });
  });

  it('holds the last picture and says it is finished', () => {
    const { director, advance } = setup();
    director.start();
    advance(100);
    expect(director.getSnapshot()).toMatchObject({
      finished: true,
      shotId: 'three',
      caption: caption(4),
    });
  });

  it('tells subscribers only when the picture, the caption or the play state changes', () => {
    const { director, advance } = setup();
    const listener = vi.fn();
    director.subscribe(listener);
    director.start();
    expect(listener).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 10; i += 1) advance(0.1);
    expect(listener).toHaveBeenCalledTimes(1);
    advance(1.1);
    expect(listener).toHaveBeenCalledTimes(2); // the second caption of shot one, at 2 s
    director.setPaused(true);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('keeps the snapshot object while nothing changes (a store needs that)', () => {
    const { director, advance } = setup();
    director.start();
    const first = director.getSnapshot();
    advance(0.3);
    expect(director.getSnapshot()).toBe(first);
  });

  describe('pause', () => {
    it('holds the film where it is and carries on from there', () => {
      const { director, audio, advance } = setup();
      director.start();
      advance(1.5);
      director.setPaused(true);
      advance(30);
      expect(director.seconds).toBeCloseTo(1.5, 6);
      expect(director.getSnapshot().paused).toBe(true);
      // The sleigh bells (at 1 s) had played; nothing new came due while paused.
      expect(audio.playCue).toHaveBeenCalledTimes(2);
      director.setPaused(false);
      advance(0.6);
      expect(director.seconds).toBeCloseTo(2.1, 6);
      expect(director.getSnapshot().caption).toEqual(caption(2));
    });

    it('is remembered if it is set before the film starts', () => {
      const { director, advance } = setup();
      director.setPaused(true);
      director.start();
      advance(5);
      expect(director.seconds).toBe(0);
      director.setPaused(false);
      advance(1);
      expect(director.seconds).toBeCloseTo(1, 6);
    });
  });

  describe('a stall', () => {
    it('drops a one-shot sound that is long overdue, but still applies the music and the loops', () => {
      const { director, audio, advance } = setup();
      director.start();
      audio.playCue.mockClear();
      audio.startMusic.mockClear();
      // The page was hidden for 9 s: shot two (4 – 9 s) is now over, and shot three's crash (at 11 s) is not due yet.
      advance(9.5);
      const cues = audio.playCue.mock.calls.map(([id]) => id);
      expect(cues).not.toContain('sfx-sleigh-bells'); // 1 s: 8.5 s late
      expect(cues).not.toContain('sfx-sneer'); // 5 s: 4.5 s late
      expect(cues).toContain('amb-wind'); // 0.5 s: a loop still belongs to the picture
      expect(audio.stopCue).toHaveBeenCalledWith('amb-wind', 200); // and it was stopped at 7 s
      // Of the two music changes that came due, only the one that applies now is heard.
      expect(audio.startMusic).toHaveBeenCalledTimes(1);
      expect(audio.startMusic).toHaveBeenCalledWith('music-story-dark', { fadeMs: 800 });
    });

    it('plays a sound that is only a little late', () => {
      const { director, audio, advance } = setup();
      director.start();
      advance(1 + LATE_SECONDS - 0.05);
      expect(audio.playCue).toHaveBeenCalledWith('sfx-sleigh-bells', expect.anything());
    });
  });

  describe('seek', () => {
    it('shows the moment, with the music and the loops that belong to it, and no old one-shots', () => {
      const { director, audio, advance } = setup();
      director.start();
      advance(0.2);
      audio.playCue.mockClear();
      audio.startMusic.mockClear();
      director.seek(5);
      expect(director.getSnapshot()).toMatchObject({ shotId: 'two', caption: caption(3) });
      expect(audio.startMusic).toHaveBeenCalledWith('music-story-dark', { fadeMs: 800 });
      expect(audio.playCue).not.toHaveBeenCalledWith('sfx-sleigh-bells', expect.anything());
      // The wind started in shot one and is still blowing at 5 s.
      expect(director.seconds).toBeCloseTo(5, 6);
    });

    it('plays what comes after the moment it jumped to', () => {
      const { director, audio, advance } = setup();
      director.start();
      director.seek(8);
      audio.playCue.mockClear();
      advance(3.2); // 11.2 s: the crash at 11 s
      expect(audio.playCue).toHaveBeenCalledWith('sfx-crash', expect.anything());
    });

    it('stops loops that would not be playing at the new moment, and starts those that would', () => {
      const { director, audio } = setup();
      director.start();
      director.seek(1); // the wind blows
      director.seek(8); // it stopped at 7 s
      expect(audio.stopCue).toHaveBeenCalledWith('amb-wind', 0);
      audio.playCue.mockClear();
      director.seek(2); // back inside shot one: it blows again
      expect(audio.playCue).toHaveBeenCalledWith('amb-wind', expect.anything());
    });

    it('can jump back to the start and play the film again', () => {
      const { director, audio, advance } = setup();
      director.start();
      advance(6);
      audio.playCue.mockClear();
      director.seek(0);
      advance(1.1);
      expect(audio.playCue).toHaveBeenCalledWith('sfx-sleigh-bells', expect.anything());
    });

    it('clamps to the film', () => {
      const { director } = setup();
      director.start();
      director.seek(500);
      expect(director.seconds).toBe(15);
      expect(director.getSnapshot().finished).toBe(true);
      director.seek(-5);
      expect(director.seconds).toBe(0);
    });
  });

  describe('dispose', () => {
    it('stops the loops that are playing and nothing else', () => {
      const { director, audio, advance } = setup();
      director.start();
      advance(1.2);
      audio.stopCue.mockClear();
      director.dispose();
      expect(audio.stopCue).toHaveBeenCalledTimes(1);
      expect(audio.stopCue).toHaveBeenCalledWith('amb-wind', 500);
    });

    it('is safe to repeat, and the director is silent afterwards', () => {
      const { director, audio, advance } = setup();
      director.start();
      director.dispose();
      director.dispose();
      audio.playCue.mockClear();
      advance(20);
      director.seek(3);
      director.setPaused(true);
      expect(audio.playCue).not.toHaveBeenCalled();
    });

    it('does not tell listeners about anything afterwards', () => {
      const { director } = setup();
      const listener = vi.fn();
      director.subscribe(listener);
      director.start();
      listener.mockClear();
      director.dispose();
      director.setPaused(true);
      expect(listener).not.toHaveBeenCalled();
    });
  });
});
