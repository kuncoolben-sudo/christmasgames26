import { describe, expect, it } from 'vitest';
import type { OptionKey } from '@reindeer/shared';
import { CardTracker, DEFAULT_TRACKER_CONFIG, type TrackerEvent } from '../src/tracker';
import type { CardDetection, FrameAnalysis, Quad, RejectedSymbol } from '../src/types';

const QUAD: Quad = {
  tl: { x: 10, y: 10 },
  tr: { x: 110, y: 10 },
  br: { x: 110, y: 110 },
  bl: { x: 10, y: 110 },
};

function detection(
  teamNo: number,
  option: OptionKey | null,
  extra: Partial<CardDetection> = {},
): CardDetection {
  const cardCode = `T${String(teamNo).padStart(2, '0')}`;
  return {
    payload: `RR1-${cardCode}-X`,
    cardCode,
    teamNo,
    quad: QUAD,
    center: { x: 60, y: 60 },
    angleDeg: 0,
    reading: { status: 'ok', option: option ?? 'A', angleDeg: 0, deviationDeg: 0 },
    option,
    moduleSizePx: 6,
    skew: 0.05,
    marker: { status: 'confirmed', score: 1, sampled: 16 },
    decoder: 'zxing',
    ...extra,
  };
}

function frame(detections: CardDetection[], rejected: RejectedSymbol[] = []): FrameAnalysis {
  return {
    width: 1280,
    height: 720,
    detections,
    rejected,
    timings: { decodeMs: 5, totalMs: 6 },
    decoder: detections.length > 0 ? 'zxing' : null,
    enhancement: null,
  };
}

/** Feeds `option` for card T04 once every `stepMs`, `count` times, starting at `startMs`. */
function feed(
  tracker: CardTracker,
  option: OptionKey | null,
  count: number,
  startMs: number,
  stepMs = 50,
): { events: TrackerEvent[]; lastMs: number } {
  const events: TrackerEvent[] = [];
  let t = startMs;
  for (let i = 0; i < count; i += 1) {
    events.push(...tracker.update(frame([detection(4, option)]), t).events);
    t += stepMs;
  }
  return { events, lastMs: t - stepMs };
}

describe('CardTracker', () => {
  it('does not call a letter steady before it has been read enough times and for long enough', () => {
    const t = new CardTracker();
    // two readings 50 ms apart: not enough readings
    expect(feed(t, 'B', 2, 0).events).toEqual([]);
    // many readings in a very short time: not enough dwell (the card is sweeping past)
    const fast = new CardTracker();
    const quick = feed(fast, 'B', 6, 0, 10);
    expect(quick.events).toEqual([]);
    expect(fast.update(frame([detection(4, 'B')]), 60).cards[0]?.state).toBe('settling');
  });

  it('becomes steady after minReadings readings spanning minDwellMs, and says so once', () => {
    const t = new CardTracker();
    const { events } = feed(t, 'C', 10, 0, 50);
    const steady = events.filter((e) => e.type === 'steady');
    expect(steady).toHaveLength(1);
    expect(steady[0]?.card.option).toBe('C');
    // 3rd reading is at 100 ms, but the dwell of 350 ms is what makes it steady: the 8th reading (t = 350 ms)
    const check = new CardTracker();
    const at = (ms: number): ReturnType<CardTracker['update']> =>
      check.update(frame([detection(4, 'C')]), ms);
    for (const ms of [0, 50, 100, 150, 200, 250, 300]) expect(at(ms).cards[0]?.option).toBeNull();
    expect(at(350).cards[0]?.option).toBe('C');
  });

  it('never reports a letter the card only passes through on the way to another', () => {
    const t = new CardTracker();
    const events: TrackerEvent[] = [];
    // A for a while (steady) …
    events.push(...feed(t, 'A', 10, 0).events);
    // … then turned to C via D: a few quick readings of D, a few ambiguous, then C held
    let ms = 600;
    for (const option of ['D', 'D', 'D', null, null, null] as const) {
      events.push(...t.update(frame([detection(4, option)]), ms).events);
      ms += 30;
    }
    events.push(...feed(t, 'C', 12, ms).events);
    const steadyOptions = events.filter((e) => e.type === 'steady').map((e) => e.card.option);
    expect(steadyOptions).toEqual(['A', 'C']);
    expect(steadyOptions).not.toContain('D');
  });

  it('stays steady through a single stray reading or an ambiguous frame', () => {
    const t = new CardTracker();
    feed(t, 'B', 10, 0);
    let ms = 600;
    const states: (string | undefined)[] = [];
    for (const option of [null, 'B', 'D', 'B', 'B'] as const) {
      const update = t.update(frame([detection(4, option)]), ms);
      states.push(update.cards[0]?.state);
      expect(update.events).toEqual([]);
      ms += 50;
    }
    expect(states).toEqual(['steady', 'steady', 'steady', 'steady', 'steady']);
  });

  it('gives up the steady letter after changeReadings consecutive readings of another, then settles on the new one', () => {
    const t = new CardTracker();
    feed(t, 'A', 10, 0);
    const events: TrackerEvent[] = [];
    let ms = 600;
    for (let i = 0; i < 12; i += 1) {
      events.push(...t.update(frame([detection(4, 'D')]), ms).events);
      ms += 50;
    }
    expect(events.map((e) => e.type)).toEqual(['unsteady', 'steady']);
    expect(events[0]).toMatchObject({ type: 'unsteady', from: 'A' });
    expect(events[1]?.card.option).toBe('D');
    // the dwell clock started at the first reading of D, not at the moment the old letter was given up
    expect(events[1]?.type === 'steady' && events[1].card.lastSeenMs).toBeLessThanOrEqual(
      600 + 50 * 7,
    );
  });

  it('marks a card with no clear letter as ambiguous and offers no letter', () => {
    const t = new CardTracker();
    const update = t.update(frame([detection(4, null)]), 0);
    expect(update.cards[0]).toMatchObject({ state: 'ambiguous', option: null, latest: null });
  });

  it('keeps a card that goes out of view for holdMs, then forgets it and says so', () => {
    const t = new CardTracker();
    feed(t, 'B', 10, 0);
    const gone = t.update(frame([]), 800);
    expect(gone.cards[0]).toMatchObject({ visible: false, option: 'B' });
    expect(gone.events).toEqual([]);
    const forgotten = t.update(frame([]), 450 + DEFAULT_TRACKER_CONFIG.holdMs + 1);
    expect(forgotten.cards).toEqual([]);
    expect(forgotten.events.map((e) => e.type)).toEqual(['lost']);
  });

  it('tracks every team independently and lists them in team order', () => {
    const t = new CardTracker();
    for (let i = 0; i < 10; i += 1) {
      t.update(frame([detection(7, 'D'), detection(2, 'A'), detection(10, 'C')]), i * 50);
    }
    const { cards } = t.update(
      frame([detection(7, 'D'), detection(2, 'A'), detection(10, 'C')]),
      500,
    );
    expect(cards.map((c) => [c.teamNo, c.option])).toEqual([
      [2, 'A'],
      [7, 'D'],
      [10, 'C'],
    ]);
  });

  it('reports frame-level hints from rejected symbols and per-card hints from the detection', () => {
    const t = new CardTracker();
    const update = t.update(
      frame(
        [
          detection(4, null, {
            moduleSizePx: 2.8,
            skew: 0.6,
            marker: { status: 'unverified', score: 0, sampled: 0 },
          }),
        ],
        [
          { reason: 'not-a-card', quad: QUAD },
          { reason: 'mirrored', quad: QUAD },
          { reason: 'marker-mismatch', quad: QUAD, cardCode: 'T05' },
          { reason: 'duplicate', quad: QUAD },
        ],
      ),
      0,
    );
    expect([...update.frameHints].sort()).toEqual(['mirrored', 'misprinted', 'not-a-card']);
    expect([...(update.cards[0]?.hints ?? [])].sort()).toEqual([
      'far',
      'markers-hidden',
      'tilted',
      'turn-straighter',
    ]);
  });

  it('can be reset', () => {
    const t = new CardTracker();
    feed(t, 'A', 10, 0);
    t.reset();
    expect(t.update(frame([]), 1000).cards).toEqual([]);
  });
});
