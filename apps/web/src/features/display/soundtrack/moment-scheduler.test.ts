import { describe, expect, it } from 'vitest';
import { ManualTimers } from '../../audio/testing/fakes';
import { MomentScheduler } from './moment-scheduler';
import type { SoundMoment } from './moments';

function setup() {
  const timers = new ManualTimers();
  const played: string[] = [];
  const scheduler = new MomentScheduler(
    (moment) => played.push(`${moment.cue}@${timers.time}`),
    timers,
  );
  return { scheduler, timers, played };
}

const moment = (cue: SoundMoment['cue'], delayMs: number): SoundMoment => ({ cue, delayMs });

describe('MomentScheduler', () => {
  it('plays what is due at once and the rest at their time', () => {
    const { scheduler, timers, played } = setup();
    scheduler.schedule([moment('sfx-lock', 0), moment('sfx-hit', 400), moment('sfx-throw', 150)]);
    expect(played).toEqual(['sfx-lock@0']);
    expect(scheduler.waiting).toBe(2);

    timers.advance(1000);
    expect(played).toEqual(['sfx-lock@0', 'sfx-throw@150', 'sfx-hit@400']);
    expect(scheduler.waiting).toBe(0);
  });

  it('counts delays from the moment a show began when it is already under way', () => {
    const { scheduler, timers, played } = setup();
    scheduler.schedule([moment('sfx-throw', 500), moment('sfx-hit', 1350)], 600);
    expect(played).toEqual(['sfx-throw@0']); // already due
    timers.advance(1000);
    expect(played).toEqual(['sfx-throw@0', 'sfx-hit@750']);
  });

  it('drops every sound that has not played yet when cancelled', () => {
    const { scheduler, timers, played } = setup();
    scheduler.schedule([moment('sfx-hit', 400), moment('sfx-boss-down', 900)]);
    timers.advance(500);
    scheduler.cancel();
    timers.advance(2000);
    expect(played).toEqual(['sfx-hit@400']);
    expect(scheduler.waiting).toBe(0);
    expect(timers.count).toBe(0);
  });

  it('can be used again after a cancel', () => {
    const { scheduler, timers, played } = setup();
    scheduler.schedule([moment('sfx-hit', 100)]);
    scheduler.cancel();
    scheduler.schedule([moment('sfx-lock', 100)]);
    timers.advance(200);
    expect(played).toEqual(['sfx-lock@100']);
  });
});
