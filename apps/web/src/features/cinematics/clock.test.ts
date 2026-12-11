import { describe, expect, it } from 'vitest';
import { StoryClock } from './clock';

function setup() {
  let now = 5_000;
  const clock = new StoryClock(() => now);
  return {
    clock,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('StoryClock', () => {
  it('stands still at 0 until it is started', () => {
    const { clock, advance } = setup();
    advance(4_000);
    expect(clock.seconds).toBe(0);
    expect(clock.running).toBe(false);
  });

  it('counts the seconds since it was started', () => {
    const { clock, advance } = setup();
    clock.start();
    advance(2_500);
    expect(clock.seconds).toBeCloseTo(2.5, 9);
    expect(clock.running).toBe(true);
  });

  it('does not count the time it was paused', () => {
    const { clock, advance } = setup();
    clock.start();
    advance(3_000);
    clock.pause();
    advance(60_000);
    expect(clock.seconds).toBeCloseTo(3, 9);
    clock.start();
    advance(1_000);
    expect(clock.seconds).toBeCloseTo(4, 9);
  });

  it('starting twice does not restart it', () => {
    const { clock, advance } = setup();
    clock.start();
    advance(1_000);
    clock.start();
    advance(1_000);
    expect(clock.seconds).toBeCloseTo(2, 9);
  });

  it('pausing a clock that is not running changes nothing', () => {
    const { clock } = setup();
    clock.pause();
    expect(clock.seconds).toBe(0);
  });

  it('jumps to a moment, running or not', () => {
    const { clock, advance } = setup();
    clock.seek(12);
    expect(clock.seconds).toBe(12);
    clock.start();
    advance(500);
    expect(clock.seconds).toBeCloseTo(12.5, 9);
    clock.seek(3);
    advance(250);
    expect(clock.seconds).toBeCloseTo(3.25, 9);
  });

  it('never goes before the start of the film', () => {
    const { clock } = setup();
    clock.seek(-4);
    expect(clock.seconds).toBe(0);
  });
});
