import { describe, expect, it } from 'vitest';
import type { MusicId } from '@reindeer/sound';
import { MusicChannel, type Playable } from './music-channel';
import { ManualTimers } from './testing/fakes';

/** A loop that records what it was told. A fade jumps straight to its target. */
class FakeLoop implements Playable {
  plays = 0;
  stops = 0;
  isPlaying = false;
  level = 1;
  readonly fades: { from: number; to: number; ms: number }[] = [];

  play(): number {
    this.plays += 1;
    this.isPlaying = true;
    return this.plays;
  }
  stop(): this {
    this.stops += 1;
    this.isPlaying = false;
    return this;
  }
  playing(): boolean {
    return this.isPlaying;
  }
  volume(): number;
  volume(level: number): this;
  volume(level?: number): number | this {
    if (level === undefined) return this.level;
    this.level = level;
    return this;
  }
  fade(from: number, to: number, ms: number): this {
    this.fades.push({ from, to, ms });
    this.level = to;
    return this;
  }
}

function channel() {
  const timers = new ManualTimers();
  const loops = new Map<MusicId, FakeLoop>();
  const music = new MusicChannel(
    (id) => {
      let loop = loops.get(id);
      if (!loop) {
        loop = new FakeLoop();
        loops.set(id, loop);
      }
      return loop;
    },
    { setTimer: timers.setTimer, clearTimer: timers.clearTimer },
  );
  const loop = (id: MusicId): FakeLoop => {
    const found = loops.get(id);
    if (!found) throw new Error(`${id} was never used`);
    return found;
  };
  return { music, timers, loop };
}

describe('MusicChannel', () => {
  it('starts a loop silent and fades it up to its level', () => {
    const { music, loop } = channel();
    music.start('music-lobby', 0.5, 1200);
    expect(music.current).toBe('music-lobby');
    expect(loop('music-lobby').plays).toBe(1);
    expect(loop('music-lobby').fades).toEqual([{ from: 0, to: 0.5, ms: 1200 }]);
  });

  it('does not restart a loop that is already the music, it only eases its level', () => {
    const { music, loop } = channel();
    music.start('music-race', 0.5, 1000);
    music.start('music-race', 0.4, 300);
    expect(loop('music-race').plays).toBe(1);
    expect(loop('music-race').stops).toBe(0);
    expect(loop('music-race').fades.at(-1)).toEqual({ from: 0.5, to: 0.4, ms: 300 });
  });

  it('blends one loop into the next: the old fades out and is stopped when the fade is over', () => {
    const { music, timers, loop } = channel();
    music.start('music-quiz', 0.28, 1200);
    music.start('music-race', 0.5, 1200);

    expect(music.current).toBe('music-race');
    expect(loop('music-quiz').fades.at(-1)).toEqual({ from: 0.28, to: 0, ms: 1200 });
    expect(loop('music-race').fades.at(-1)).toEqual({ from: 0, to: 0.5, ms: 1200 });
    expect(loop('music-quiz').stops).toBe(0); // still audible, fading

    timers.advance(1200); // the fade is over, the loop is let go a moment after
    expect(loop('music-quiz').stops).toBe(0);
    timers.advance(100);
    expect(loop('music-quiz').stops).toBe(1);
    expect(loop('music-race').stops).toBe(0);
  });

  it('brings a loop back without a jump if it is wanted again while it fades out', () => {
    const { music, timers, loop } = channel();
    music.start('music-quiz', 0.28, 1000);
    music.start('music-race', 0.5, 1000);
    timers.advance(300);
    music.start('music-quiz', 0.28, 1000);

    timers.advance(5000);
    expect(loop('music-quiz').plays).toBe(1); // never restarted
    expect(loop('music-quiz').stops).toBe(0); // its stop was cancelled
    expect(loop('music-quiz').fades.at(-1)?.to).toBe(0.28);
    expect(music.current).toBe('music-quiz');
    // The loop that was pushed out in turn fades away and stops.
    expect(loop('music-race').stops).toBe(1);
  });

  it('fades out and stops on request, and has no music afterwards', () => {
    const { music, timers, loop } = channel();
    music.start('music-boss', 0.5, 500);
    music.stop(800);
    expect(music.current).toBeNull();
    expect(loop('music-boss').fades.at(-1)).toEqual({ from: 0.5, to: 0, ms: 800 });
    timers.advance(860);
    expect(loop('music-boss').stops).toBe(1);
    expect(() => music.stop(100)).not.toThrow(); // nothing to stop
  });

  it('eases the level of the current music, and does nothing without any', () => {
    const { music, loop } = channel();
    expect(() => music.setLevel(0.1, 200)).not.toThrow();
    music.start('music-ending', 0.5, 500);
    music.setLevel(0.15, 250);
    expect(loop('music-ending').fades.at(-1)).toEqual({ from: 0.5, to: 0.15, ms: 250 });
  });

  it('starts again after a stop that has completed', () => {
    const { music, timers, loop } = channel();
    music.start('music-victory', 0.55, 100);
    music.stop(100);
    timers.advance(200);
    music.start('music-victory', 0.55, 100);
    expect(loop('music-victory').plays).toBe(2);
    expect(music.current).toBe('music-victory');
  });

  it('stops everything and forgets its timers when disposed', () => {
    const { music, timers, loop } = channel();
    music.start('music-quiz', 0.28, 500);
    music.start('music-race', 0.5, 500);
    music.dispose();
    expect(timers.count).toBe(0);
    expect(loop('music-quiz').stops).toBe(1);
    expect(loop('music-race').stops).toBe(1);
    expect(music.current).toBeNull();
  });
});
