import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isPermanentWriteError,
  PersistRefused,
  type AnswerRecord,
  type AnswerWrite,
  type AuditEventRecord,
  type PersistInput,
  type SessionSnapshot,
} from '../src/db/repositories/types';
import { PersistenceQueue, type PersistenceHealth } from '../src/game/persistence-queue';
import { createLogger } from '../src/logging/logger';

/**
 * Two instances of the server on one database (a rolling deploy that overlaps) can each accept an answer for the
 * same team and question; the second one to reach the database is refused by the unique index. Before this was
 * handled the whole batch was retried for ever: the snapshot and the events behind it were never written and the
 * dashboard showed "persistence degraded" until the process was restarted. These tests pin the way out: a batch the
 * database REFUSES is written in pieces and only the refused answer change is dropped; a failure that is about the
 * environment (a lost connection, a restart, a table that is not there yet) is still retried as a whole.
 */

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
const ids = (input: PersistInput | undefined): string[] =>
  (input?.answerWrites ?? []).map((w) =>
    w.kind === 'insert' ? `+${w.answer.id}` : `-${w.answerId}`,
  );

/** What the database does with one call. Throw to fail it; return to accept it. */
type Rule = (input: PersistInput, attempt: number) => 'written' | 'stale' | void;

const sqlState = (code: string, message = `error ${code}`): Error =>
  Object.assign(new Error(message), { code });

/** The unique index the overlap runs into. */
const uniqueViolation = (): Error =>
  sqlState(
    '23505',
    'duplicate key value violates unique constraint "answers_one_active_per_team_question"',
  );

interface Harness {
  queue: PersistenceQueue;
  /** Every call of persist(), failed or not. */
  calls: PersistInput[];
  /** The calls the database accepted. */
  written: PersistInput[];
  health: PersistenceHealth[];
  /** Every line the queue logged, parsed. */
  logs: Array<Record<string, unknown>>;
}

function harness(rule: Rule): Harness {
  const calls: PersistInput[] = [];
  const written: PersistInput[] = [];
  const health: PersistenceHealth[] = [];
  const logs: Array<Record<string, unknown>> = [];
  const queue = new PersistenceQueue({
    sessions: {
      persist: (input) => {
        calls.push(input);
        try {
          const outcome = rule(input, calls.length);
          written.push(input);
          return Promise.resolve(outcome ?? 'written');
        } catch (error) {
          return Promise.reject(error instanceof Error ? error : new Error(String(error)));
        }
      },
    },
    logger: createLogger({
      level: 'trace',
      destination: {
        write: (line: string) => {
          logs.push(JSON.parse(line) as Record<string, unknown>);
        },
      },
    }),
    baseDelayMs: 100,
    maxDelayMs: 1_000,
    random: () => 1, // no jitter: delays are exactly base * 2^n
  });
  queue.onHealthChange((h) => health.push(h));
  return { queue, calls, written, health, logs };
}

/** A database that refuses any batch that contains an insert of `bad` — as a transaction that rolls back does. */
const refusesInsertOf =
  (
    bad: string,
    error: () => Error = () => new PersistRefused('answers_one_active_per_team_question violated'),
  ): Rule =>
  (input) => {
    if (ids(input).includes(`+${bad}`)) throw error();
  };

const eventTypes = (calls: PersistInput[]): string[] =>
  calls.flatMap((c) => c.events.map((e) => e.type));

describe('PersistenceQueue: a batch the database refuses', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes the snapshot, the events and the other answers, and drops only the refused answer', async () => {
    const h = harness(refusesInsertOf('bad'));
    h.queue.enqueue('s1', {
      snapshot: snapshot(5),
      events: [event('answer_accepted', 4), event('answer_accepted', 5)],
      answerWrites: [
        insert('good-1', 'team-1'),
        insert('bad', 'team-2'),
        insert('good-2', 'team-3'),
      ],
    });
    await vi.advanceTimersByTimeAsync(1);

    // the first attempt (the whole batch) was refused; then the pieces
    expect(ids(h.calls[0])).toEqual(['+good-1', '+bad', '+good-2']);
    expect(h.written).toHaveLength(3);
    expect(h.written[0]!.snapshot?.version).toBe(5);
    expect(h.written[0]!.events.map((e) => e.version)).toEqual([4, 5]);
    expect(ids(h.written[0])).toEqual([]);
    expect(ids(h.written[1])).toEqual(['+good-1']);
    expect(ids(h.written[2])).toEqual(['+good-2']);
    // the snapshot and the events are written exactly once
    expect(h.written.filter((c) => c.snapshot).length).toBe(1);
    expect(eventTypes(h.written)).toEqual(['answer_accepted', 'answer_accepted']);

    // nothing is left to retry and persistence never reported a problem
    expect(h.queue.pendingSessions).toBe(0);
    expect(h.queue.health()).toBe('ok');
    expect(h.health).toEqual([]);
    const callsSoFar = h.calls.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(h.calls).toHaveLength(callsSoFar);
  });

  it('treats a PostgreSQL unique violation (23505) the same way', async () => {
    const h = harness(refusesInsertOf('bad', uniqueViolation));
    h.queue.enqueue('s1', {
      snapshot: snapshot(2),
      events: [event('answer_accepted', 2)],
      answerWrites: [insert('bad'), insert('good', 'team-2')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.written.map(ids)).toEqual([[], ['+good']]);
    expect(h.queue.health()).toBe('ok');
    expect(h.queue.pendingSessions).toBe(0);
  });

  it.each([
    ['23503', 'a foreign key (a team that is not in the session)'],
    ['23502', 'a column that must not be null'],
    ['23514', 'a check constraint'],
    ['22P02', 'text that is not a uuid'],
    ['22003', 'a number out of range'],
  ])('%s (%s) is a refusal too', async (code) => {
    const h = harness(refusesInsertOf('bad', () => sqlState(code)));
    h.queue.enqueue('s1', {
      snapshot: snapshot(2),
      events: [],
      answerWrites: [insert('bad'), insert('good', 'team-2')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.written.map(ids)).toEqual([[], ['+good']]);
    expect(h.queue.health()).toBe('ok');
  });

  it('a void of an answer that was never stored does not wedge the queue either', async () => {
    const h = harness((input) => {
      if (ids(input).includes('-ghost'))
        throw new PersistRefused('cannot void unknown answer ghost');
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(3),
      events: [event('answer_reopened', 3)],
      answerWrites: [voidWrite('ghost')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.written).toHaveLength(1);
    expect(ids(h.written[0])).toEqual([]);
    expect(h.queue.health()).toBe('ok');

    // and the next change goes through as usual
    h.queue.enqueue('s1', {
      snapshot: snapshot(4),
      events: [event('next', 4)],
      answerWrites: [insert('later', 'team-4')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(ids(h.written.at(-1))).toEqual(['+later']);
    expect(h.queue.health()).toBe('ok');
    expect(h.queue.pendingSessions).toBe(0);
  });

  it('an insert and the void that follows it are both dropped when the insert was refused, and later answers still go', async () => {
    const h = harness((input) => {
      if (ids(input).includes('+bad') || ids(input).includes('-bad')) {
        throw new PersistRefused('refused');
      }
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(6),
      events: [],
      answerWrites: [insert('bad'), voidWrite('bad'), insert('fine', 'team-9')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.written.map(ids)).toEqual([[], ['+fine']]);
    expect(h.queue.health()).toBe('ok');
    expect(h.queue.pendingSessions).toBe(0);
  });

  it('logs the dropped change by its ids only — never the option a team chose', async () => {
    const h = harness(refusesInsertOf('bad-answer-id'));
    h.queue.enqueue('s1', {
      snapshot: snapshot(1),
      events: [],
      answerWrites: [insert('bad-answer-id')],
    });
    await vi.advanceTimersByTimeAsync(1);

    const dropped = h.logs.filter((line) =>
      String(line.msg).startsWith('dropped an answer change'),
    );
    expect(dropped).toHaveLength(1);
    expect(dropped[0]).toMatchObject({
      level: 50, // error: it is something an operator must look at
      sessionId: 's1',
      answerWrite: { kind: 'insert', answerId: 'bad-answer-id' },
    });
    const everything = JSON.stringify(h.logs);
    expect(everything).not.toContain('"option"');
    expect(everything).not.toContain('selected');
  });

  it('keeps the unwritten rest, in order and without the events, when the database goes away part-way through the pieces', async () => {
    let lost = true;
    const h = harness((input) => {
      const written = ids(input);
      if (written.includes('+bad')) throw new PersistRefused('refused');
      if (written.includes('+good-2') && lost) {
        lost = false;
        throw new Error('Connection terminated unexpectedly');
      }
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(8),
      events: [event('answer_accepted', 8)],
      answerWrites: [
        insert('good-1', 'team-1'),
        insert('bad', 'team-2'),
        insert('good-2', 'team-3'),
        insert('good-3', 'team-4'),
      ],
    });
    await vi.advanceTimersByTimeAsync(1);

    // the snapshot, the event and the first answer are in; the connection died on the third answer
    expect(h.written.map(ids)).toEqual([[], ['+good-1']]);
    expect(h.queue.health()).toBe('degraded');
    expect(h.queue.isPending('s1')).toBe(true);

    await vi.advanceTimersByTimeAsync(100); // the back-off for the first failed round
    expect(h.written.map(ids)).toEqual([[], ['+good-1'], ['+good-2', '+good-3']]);
    // the retry carries only the unwritten answers: no second snapshot, and no event written twice
    expect(h.written.at(-1)!.snapshot).toBeUndefined();
    expect(h.written.at(-1)!.events).toEqual([]);
    expect(eventTypes(h.written)).toEqual(['answer_accepted']);
    expect(h.queue.health()).toBe('ok');
    expect(h.health).toEqual(['degraded', 'ok']);
    expect(h.queue.pendingSessions).toBe(0);
  });

  it('a change made while the pieces are being written is kept and written after the rest', async () => {
    let enqueued = false;
    const h = harness((input) => {
      if (ids(input).includes('+bad')) throw new PersistRefused('refused');
      if (ids(input).includes('+good-1') && !enqueued) {
        enqueued = true;
        h.queue.enqueue('s1', {
          snapshot: snapshot(10),
          events: [event('next', 10)],
          answerWrites: [insert('during', 'team-7')],
        });
      }
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(9),
      events: [],
      answerWrites: [insert('good-1', 'team-1'), insert('bad', 'team-2')],
    });
    await vi.advanceTimersByTimeAsync(5);
    expect(h.written.map(ids)).toEqual([[], ['+good-1'], ['+during']]);
    expect(h.written.at(-1)!.snapshot?.version).toBe(10);
    expect(h.queue.pendingSessions).toBe(0);
    expect(h.queue.health()).toBe('ok');
  });

  it('does not stop other sessions: each is written, and the refused one is written around', async () => {
    const h = harness((input) => {
      if (ids(input).includes('+bad')) throw new PersistRefused('refused');
    });
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [], answerWrites: [insert('bad')] });
    h.queue.enqueue('s2', {
      snapshot: { ...snapshot(1), sessionId: 's2' },
      events: [event('other', 1)],
      answerWrites: [insert('fine', 'team-5')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.written.map((c) => `${c.sessionId}:${ids(c).join(',')}`)).toEqual(['s1:', 's2:+fine']);
    expect(h.queue.health()).toBe('ok');
  });
});

describe('PersistenceQueue: a failure that is not a refusal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['08006', 'the connection failed'],
    ['57P01', 'the server is shutting down'],
    ['57014', 'the statement timed out and was cancelled'],
    ['40001', 'a serialization failure'],
    ['40P01', 'a deadlock'],
    ['53300', 'too many connections'],
    ['42P01', 'a table that is not there yet (a migration has not run)'],
    ['42703', 'a column that is not there yet'],
    ['42501', 'a privilege that is missing'],
  ])('%s (%s) is retried as one batch, never split and never dropped', async (code) => {
    let failures = 2;
    const h = harness(() => {
      if (failures > 0) {
        failures -= 1;
        throw sqlState(code);
      }
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(1),
      events: [event('answer_accepted', 1)],
      answerWrites: [insert('a1'), insert('a2', 'team-2')],
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.queue.health()).toBe('degraded');
    await vi.advanceTimersByTimeAsync(1_000);

    // two failed attempts and one that went through — every attempt carried the whole batch
    expect(h.calls).toHaveLength(3);
    for (const call of h.calls) {
      expect(ids(call)).toEqual(['+a1', '+a2']);
      expect(call.snapshot?.version).toBe(1);
    }
    expect(h.written).toHaveLength(1);
    expect(h.queue.health()).toBe('ok');
    expect(h.health).toEqual(['degraded', 'ok']);
    expect(h.logs).not.toContainEqual(
      expect.objectContaining({ msg: expect.stringMatching(/^dropped an answer/) }),
    );
  });

  it('a timeout from the driver and a plain error are retried too', async () => {
    let failures = 2;
    const h = harness(() => {
      if (failures > 0) {
        failures -= 1;
        throw new Error(failures === 1 ? 'Query read timeout' : 'Connection terminated');
      }
    });
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [], answerWrites: [insert('a1')] });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.calls.map(ids)).toEqual([['+a1'], ['+a1'], ['+a1']]);
    expect(h.queue.health()).toBe('ok');
  });

  it('a refusal with no answer change in the batch has nothing to split off and is retried like any failure', async () => {
    let failures = 2;
    const h = harness(() => {
      if (failures > 0) {
        failures -= 1;
        throw sqlState('23514', 'new row for relation "game_sessions" violates check constraint');
      }
    });
    h.queue.enqueue('s1', { snapshot: snapshot(1), events: [event('paused', 1)] });
    await vi.advanceTimersByTimeAsync(1);
    expect(h.queue.health()).toBe('degraded');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.calls).toHaveLength(3);
    expect(h.queue.health()).toBe('ok');
  });

  it('when even the snapshot and events cannot be written, nothing is split and the whole batch is retried', async () => {
    let down = true;
    const h = harness((input) => {
      if (ids(input).includes('+bad')) throw new PersistRefused('refused');
      if (down) throw new Error('Connection terminated unexpectedly');
    });
    h.queue.enqueue('s1', {
      snapshot: snapshot(1),
      events: [event('answer_accepted', 1)],
      answerWrites: [insert('good'), insert('bad', 'team-2')],
    });
    await vi.advanceTimersByTimeAsync(1);
    // whole batch refused, then the snapshot+events piece failed (database gone): nothing written, all still pending
    expect(h.written).toEqual([]);
    expect(h.queue.health()).toBe('degraded');
    expect(h.queue.isPending('s1')).toBe(true);

    down = false;
    await vi.advanceTimersByTimeAsync(1_000);
    // the retry meets the refusal again, and this time the pieces go through
    expect(h.written.map(ids)).toEqual([[], ['+good']]);
    expect(eventTypes(h.written)).toEqual(['answer_accepted']);
    expect(h.queue.health()).toBe('ok');
    expect(h.queue.pendingSessions).toBe(0);
  });
});

describe('isPermanentWriteError', () => {
  it('is true for a store refusal and for data and integrity errors', () => {
    expect(isPermanentWriteError(new PersistRefused('x'))).toBe(true);
    for (const code of ['22P02', '22001', '23502', '23503', '23505', '23514']) {
      expect(isPermanentWriteError(sqlState(code))).toBe(true);
    }
  });

  it('is false for everything about the environment, and for anything that is not an error with a SQLSTATE', () => {
    for (const code of [
      '08000',
      '08006',
      '40001',
      '40P01',
      '42P01',
      '42501',
      '53300',
      '57014',
      '57P01',
      '58000',
      'XX000',
    ]) {
      expect(isPermanentWriteError(sqlState(code))).toBe(false);
    }
    expect(isPermanentWriteError(new Error('Connection terminated unexpectedly'))).toBe(false);
    expect(isPermanentWriteError(new Error('Query read timeout'))).toBe(false);
    expect(isPermanentWriteError(Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBe(
      false,
    );
    expect(isPermanentWriteError(Object.assign(new Error('x'), { code: 23505 }))).toBe(false); // a number is not a SQLSTATE
    expect(isPermanentWriteError(Object.assign(new Error('x'), { code: '2350' }))).toBe(false); // wrong length
    expect(isPermanentWriteError(Object.assign(new Error('x'), { code: '23505x' }))).toBe(false);
    expect(isPermanentWriteError(null)).toBe(false);
    expect(isPermanentWriteError(undefined)).toBe(false);
    expect(isPermanentWriteError('23505')).toBe(false);
  });
});
