import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AnswerRecord,
  AnswerWrite,
  AuditEventRecord,
  PersistInput,
  SessionSnapshot,
} from '../src/db/repositories/types';
import { PersistenceQueue, type PersistenceHealth } from '../src/game/persistence-queue';
import { createSilentLogger } from '../src/logging/logger';

const snapshot = (version: number): SessionSnapshot => ({
  sessionId: 's1',
  status: 'active',
  phase: 'intro',
  paused: false,
  version,
  deviceEpoch: 0,
  engineState: { v: version },
  updatedAt: '2026-12-10T09:00:00.000Z',
  startedAt: null,
  finishedAt: null,
  teams: [],
});

const event = (type: string, version = 1): AuditEventRecord => ({
  type,
  actorRole: 'teacher',
  actorId: 't',
  version,
  data: {},
  at: '2026-12-10T09:00:00.000Z',
});

const answer = (id: string, teamId = 'team-1'): AnswerRecord => ({
  id,
  teamId,
  activity: 'emoji_challenge',
  position: 1,
  option: 'B',
  isCorrect: true,
  pointsAwarded: 10,
  bossDamage: 0,
  source: 'scanner',
  scanMeta: null,
  submittedAt: '2026-12-10T09:00:00.000Z',
});
const insert = (id: string, teamId?: string): AnswerWrite => ({
  kind: 'insert',
  answer: answer(id, teamId),
});
const voidWrite = (answerId: string): AnswerWrite => ({
  kind: 'void',
  answerId,
  voidedAt: '2026-12-10T09:01:00.000Z',
  voidedBy: null,
  reason: 'reopened by the teacher',
});
const writeIds = (input: PersistInput | undefined): string[] =>
  (input?.answerWrites ?? []).map((w) =>
    w.kind === 'insert' ? `+${w.answer.id}` : `-${w.answerId}`,
  );

interface Harness {
  queue: PersistenceQueue;
  writes: PersistInput[];
  /** Every call of persist(), failed or not. */
  attempts(): number;
  health: PersistenceHealth[];
  failNext(count: number): void;
  setOutcome(outcome: 'written' | 'stale'): void;
}

function harness(): Harness {
  const writes: PersistInput[] = [];
  const health: PersistenceHealth[] = [];
  let failures = 0;
  let attempts = 0;
  let outcome: 'written' | 'stale' = 'written';
  const queue = new PersistenceQueue({
    sessions: {
      persist: (input) => {
        attempts += 1;
        if (failures > 0) {
          failures -= 1;
          return Promise.reject(new Error('database unavailable'));
        }
        writes.push(input);
        return Promise.resolve(outcome);
      },
    },
    logger: createSilentLogger(),
    baseDelayMs: 100,
    maxDelayMs: 1_000,
    random: () => 1, // no jitter: delays are exactly base * 2^n
  });
  queue.onHealthChange((h) => health.push(h));
  return {
    queue,
    writes,
    attempts: () => attempts,
    health,
    failNext: (n) => {
      failures = n;
    },
    setOutcome: (o) => {
      outcome = o;
    },
  };
}

describe('PersistenceQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces changes made in the same tick into one transaction with the newest snapshot', async () => {
    const h = harness();
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [event('a', 1)] });
    h.queue.enqueue('s1', { snapshot: snapshot(2), events: [event('b', 2)] });
    h.queue.enqueue('s1', { snapshot: snapshot(3), events: [event('c', 3)] });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]!.snapshot?.version).toBe(3);
    expect(h.writes[0]!.events.map((e) => e.type)).toEqual(['a', 'b', 'c']);
    expect(h.queue.health()).toBe('ok');
    expect(h.queue.pendingSessions).toBe(0);
  });

  it('keeps every answer write, in the order they happened, when changes are coalesced', async () => {
    const h = harness();
    h.queue.enqueue('s1', {
      snapshot: snapshot(1),
      events: [event('answer_accepted', 1)],
      answerWrites: [insert('a1')],
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(2),
      events: [event('answer_reopened', 2)],
      answerWrites: [voidWrite('a1')],
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(3),
      events: [event('answer_accepted', 3)],
      answerWrites: [insert('a2'), insert('a3', 'team-2')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.writes).toHaveLength(1);
    // one transaction: the newest snapshot, all three events, and the writes — insert, void, then the new answers
    expect(h.writes[0]!.snapshot?.version).toBe(3);
    expect(writeIds(h.writes[0])).toEqual(['+a1', '-a1', '+a2', '+a3']);
  });

  it('an answer-only change (no new snapshot) is still written', async () => {
    const h = harness();
    h.queue.enqueue('s1', { events: [], answerWrites: [insert('a1')] });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.writes[0]!.snapshot).toBeUndefined();
    expect(writeIds(h.writes[0])).toEqual(['+a1']);
  });

  it('a change without answers sends no answer writes at all', async () => {
    const h = harness();
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [event('paused', 1)] });
    await vi.advanceTimersByTimeAsync(1);
    expect(writeIds(h.writes[0])).toEqual([]);
  });

  it('answers made while the database is down are written, once and in order, when it recovers', async () => {
    const h = harness();
    h.failNext(2);
    h.queue.enqueue('s1', {
      snapshot: snapshot(1),
      events: [event('answer_accepted', 1)],
      answerWrites: [insert('a1')],
    });
    await vi.advanceTimersByTimeAsync(10); // attempt 1 fails
    expect(h.queue.health()).toBe('degraded');

    h.queue.enqueue('s1', {
      snapshot: snapshot(2),
      events: [event('answer_reopened', 2)],
      answerWrites: [voidWrite('a1')],
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(3),
      events: [event('answer_accepted', 3)],
      answerWrites: [insert('a2')],
    });
    await vi.advanceTimersByTimeAsync(1_000); // attempt 2 fails, attempt 3 succeeds
    expect(h.writes).toHaveLength(1);
    expect(writeIds(h.writes[0])).toEqual(['+a1', '-a1', '+a2']);
    expect(h.writes[0]!.events.map((e) => e.type)).toEqual([
      'answer_accepted',
      'answer_reopened',
      'answer_accepted',
    ]);
    expect(h.queue.health()).toBe('ok');
    expect(h.queue.pendingSessions).toBe(0);
  });

  it('a stale snapshot outcome still counts the answer writes as done (they were applied)', async () => {
    const h = harness();
    h.setOutcome('stale');
    h.queue.enqueue('s1', {
      snapshot: snapshot(1),
      events: [],
      answerWrites: [insert('a1')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.writes).toHaveLength(1);
    expect(h.queue.pendingSessions).toBe(0);
    expect(h.queue.health()).toBe('ok');
  });

  it('keeps the higher-version snapshot even if an older one arrives later', async () => {
    const h = harness();
    h.queue.enqueue('s1', { snapshot: snapshot(5), events: [] });
    h.queue.enqueue('s1', { snapshot: snapshot(4), events: [] });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.writes[0]!.snapshot?.version).toBe(5);
  });

  it('audit-only changes write events without a snapshot', async () => {
    const h = harness();
    h.queue.enqueue('s1', { events: [event('device_paired', 0)] });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.writes[0]!.snapshot).toBeUndefined();
    expect(h.writes[0]!.events).toHaveLength(1);
  });

  it('writes different sessions independently', async () => {
    const h = harness();
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [] });
    h.queue.enqueue('s2', { snapshot: { ...snapshot(1), sessionId: 's2' }, events: [] });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.writes.map((w) => w.sessionId).sort()).toEqual(['s1', 's2']);
  });

  it('retries with exponential back-off, reports degraded, then recovers without losing or duplicating data', async () => {
    const h = harness();
    h.failNext(3);
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [event('first', 1)] });
    await vi.advanceTimersByTimeAsync(10); // attempt 1 fails at t≈0; next retry after 100 ms
    expect(h.attempts()).toBe(1);
    expect(h.queue.health()).toBe('degraded');
    expect(h.writes).toHaveLength(0);

    // new work arrives while the database is down: merged behind the failed events, no extra attempt
    h.queue.enqueue('s1', { snapshot: snapshot(2), events: [event('second', 2)] });
    await vi.advanceTimersByTimeAsync(50); // t≈60: still inside the first back-off
    expect(h.attempts()).toBe(1);

    await vi.advanceTimersByTimeAsync(90); // t≈150: attempt 2 (fails), next retry after 200 ms (≈300)
    expect(h.attempts()).toBe(2);
    await vi.advanceTimersByTimeAsync(100); // t≈250: waiting
    expect(h.attempts()).toBe(2);

    await vi.advanceTimersByTimeAsync(100); // t≈350: attempt 3 (fails), next retry after 400 ms (≈700)
    expect(h.attempts()).toBe(3);
    await vi.advanceTimersByTimeAsync(300); // t≈650: waiting
    expect(h.attempts()).toBe(3);
    expect(h.writes).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(100); // t≈750: attempt 4 succeeds
    expect(h.attempts()).toBe(4);
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]!.snapshot?.version).toBe(2);
    expect(h.writes[0]!.events.map((e) => e.type)).toEqual(['first', 'second']);
    expect(h.queue.health()).toBe('ok');
    expect(h.health).toEqual(['degraded', 'ok']);
  });

  it('caps the back-off delay', async () => {
    const h = harness();
    h.failNext(50);
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [] });
    await vi.advanceTimersByTimeAsync(1);
    // delays: 100, 200, 400, 800, then capped at 1000
    for (const delay of [100, 200, 400, 800, 1000, 1000, 1000]) {
      await vi.advanceTimersByTimeAsync(delay);
    }
    expect(h.queue.health()).toBe('degraded');
    h.failNext(0);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.writes).toHaveLength(1);
    expect(h.queue.health()).toBe('ok');
  });

  it('a failing session does not stop other sessions from being written', async () => {
    const written: string[] = [];
    const queue = new PersistenceQueue({
      sessions: {
        persist: ({ sessionId }) => {
          if (sessionId === 'bad') return Promise.reject(new Error('constraint violation'));
          written.push(sessionId);
          return Promise.resolve('written');
        },
      },
      logger: createSilentLogger(),
      baseDelayMs: 100,
      random: () => 1,
    });
    queue.enqueue('bad', { snapshot: snapshot(1), events: [] });
    queue.enqueue('good', { snapshot: { ...snapshot(1), sessionId: 'good' }, events: [] });
    await vi.advanceTimersByTimeAsync(1);
    expect(written).toEqual(['good']);
    expect(queue.health()).toBe('degraded');
    expect(queue.isPending('bad')).toBe(true);
    expect(queue.isPending('good')).toBe(false);
  });

  it('treats a stale outcome (a newer snapshot is already stored) as done', async () => {
    const h = harness();
    h.setOutcome('stale');
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [] });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.queue.pendingSessions).toBe(0);
    expect(h.queue.health()).toBe('ok');
  });

  it('drain() flushes pending work immediately, skipping a back-off wait', async () => {
    const h = harness();
    h.failNext(1);
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [event('x')] });
    await vi.advanceTimersByTimeAsync(1); // fails, back-off armed (100 ms)
    const drained = h.queue.drain(5_000);
    await vi.advanceTimersByTimeAsync(300);
    expect(await drained).toBe(true);
    expect(h.writes).toHaveLength(1);
    expect(h.queue.pendingSessions).toBe(0);
  });

  it('drain() gives up at the timeout when the database stays down', async () => {
    const h = harness();
    h.failNext(1_000);
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [] });
    await vi.advanceTimersByTimeAsync(1);
    const drained = h.queue.drain(1_000);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(await drained).toBe(false);
    expect(h.queue.pendingSessions).toBe(1);
  });

  it('ignores work after close()', async () => {
    const h = harness();
    h.queue.close();
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [] });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.writes).toHaveLength(0);
  });

  it('a throwing health listener does not break the queue', async () => {
    const h = harness();
    h.queue.onHealthChange(() => {
      throw new Error('listener bug');
    });
    h.failNext(1);
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [] });
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(h.writes).toHaveLength(1);
  });
});
