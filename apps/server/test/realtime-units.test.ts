import { describe, expect, it } from 'vitest';
import type { Presence } from '@reindeer/shared';
import { PresenceTracker } from '../src/realtime/presence';
import { TokenBucket } from '../src/realtime/rate-limit';

describe('TokenBucket', () => {
  it('allows a burst up to capacity, then refills at the configured rate', () => {
    let now = 0;
    const bucket = new TokenBucket(5, 2, () => now);
    for (let i = 0; i < 5; i += 1) expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
    now += 499; // 0.998 tokens
    expect(bucket.take()).toBe(false);
    now += 1; // exactly one token
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
    now += 60_000; // never exceeds capacity
    for (let i = 0; i < 5; i += 1) expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
  });

  it('survives a clock that moves backwards', () => {
    let now = 10_000;
    const bucket = new TokenBucket(1, 1, () => now);
    expect(bucket.take()).toBe(true);
    now = 0;
    expect(bucket.take()).toBe(false);
  });
});

describe('PresenceTracker', () => {
  it('counts sockets per role per session and reports every change', () => {
    const seen: Array<[string, Presence]> = [];
    const tracker = new PresenceTracker((id, p) => seen.push([id, p]));
    tracker.join('s1', 'teacher');
    tracker.join('s1', 'display');
    tracker.join('s1', 'display');
    tracker.join('s2', 'scanner');
    expect(tracker.get('s1')).toEqual({ teacher: 1, display: 2, scanner: 0 });
    expect(tracker.get('s2')).toEqual({ teacher: 0, display: 0, scanner: 1 });
    tracker.leave('s1', 'display');
    expect(tracker.get('s1')).toEqual({ teacher: 1, display: 1, scanner: 0 });
    expect(seen).toHaveLength(5);
    expect(seen.at(-1)).toEqual(['s1', { teacher: 1, display: 1, scanner: 0 }]);
  });

  it('never goes negative and forgets empty sessions', () => {
    const tracker = new PresenceTracker(() => undefined);
    tracker.leave('ghost', 'teacher');
    expect(tracker.get('ghost')).toEqual({ teacher: 0, display: 0, scanner: 0 });
    tracker.join('s1', 'scanner');
    tracker.leave('s1', 'scanner');
    tracker.leave('s1', 'scanner');
    expect(tracker.get('s1')).toEqual({ teacher: 0, display: 0, scanner: 0 });
  });

  it('hands out copies, not internal state', () => {
    const tracker = new PresenceTracker(() => undefined);
    tracker.join('s1', 'teacher');
    const view = tracker.get('s1');
    view.teacher = 99;
    expect(tracker.get('s1').teacher).toBe(1);
  });
});
