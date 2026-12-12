import {
  isPermanentWriteError,
  type AnswerWrite,
  type AuditEventRecord,
  type PersistInput,
  type SessionRepository,
  type SessionSnapshot,
} from '../db/repositories/types';
import type { Logger } from '../logging/logger';

/**
 * Write-behind persistence (docs/DATABASE.md §6).
 *
 * The in-memory engine is authoritative while a session is live; this queue makes the durable copy follow it.
 *  - Changes are coalesced: per session only the newest snapshot is kept; audit events and answer writes are kept
 *    in full and in order (they are facts that happened, not state a newer snapshot replaces).
 *  - A session's snapshot and events are written in one transaction.
 *  - A failed write is retried with exponential back-off + jitter and never blocks the game; while anything is
 *    failing the queue reports `degraded` (shown on the teacher's dashboard).
 *  - A write the database REFUSES (it contradicts what is stored) is not retried: retrying would fail the same way
 *    for ever and hold back the snapshot, the events and every other answer queued behind it. It is split off,
 *    logged as an error and dropped; everything else in the batch is written (see `writeAroundRefusals`).
 *  - `drain()` flushes on graceful shutdown.
 */

export type PersistenceHealth = 'ok' | 'degraded';

export interface PersistenceQueueOptions {
  sessions: Pick<SessionRepository, 'persist'>;
  logger: Logger;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Injectable for deterministic jitter in tests. */
  random?: () => number;
}

interface Pending {
  snapshot: SessionSnapshot | undefined;
  events: AuditEventRecord[];
  answerWrites: AnswerWrite[];
}

export interface QueuedChange {
  snapshot?: SessionSnapshot | undefined;
  events: AuditEventRecord[];
  answerWrites?: AnswerWrite[] | undefined;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class PersistenceQueue {
  private readonly pending = new Map<string, Pending>();
  private readonly healthListeners = new Set<(health: PersistenceHealth) => void>();
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private failedRounds = 0;
  private status: PersistenceHealth = 'ok';
  private closed = false;

  private readonly sessions: Pick<SessionRepository, 'persist'>;
  private readonly logger: Logger;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly random: () => number;

  constructor(options: PersistenceQueueOptions) {
    this.sessions = options.sessions;
    this.logger = options.logger;
    this.baseDelayMs = options.baseDelayMs ?? 500;
    this.maxDelayMs = options.maxDelayMs ?? 15_000;
    this.random = options.random ?? Math.random;
  }

  health(): PersistenceHealth {
    return this.status;
  }

  onHealthChange(listener: (health: PersistenceHealth) => void): () => void {
    this.healthListeners.add(listener);
    return () => {
      this.healthListeners.delete(listener);
    };
  }

  /** Number of sessions with unwritten changes. */
  get pendingSessions(): number {
    return this.pending.size;
  }

  isPending(sessionId: string): boolean {
    return this.pending.has(sessionId);
  }

  enqueue(sessionId: string, change: QueuedChange): void {
    if (this.closed) return;
    this.pending.set(sessionId, mergePending(this.pending.get(sessionId), change));
    this.schedule();
  }

  /** Writes everything that is pending. Resolves `true` when the queue is empty, `false` on timeout. */
  async drain(timeoutMs = 5_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while ((this.pending.size > 0 || this.running) && Date.now() < deadline) {
      if (this.timer) {
        clearTimeout(this.timer); // do not wait for a back-off while shutting down
        this.timer = null;
      }
      this.kick();
      const remaining = Math.max(0, deadline - Date.now());
      await Promise.race([this.running ?? Promise.resolve(), sleep(remaining)]);
      if (this.pending.size > 0) await sleep(Math.min(200, Math.max(0, deadline - Date.now())));
    }
    return this.pending.size === 0 && this.running === null;
  }

  /** Stops timers. Pending data is dropped — call `drain()` first when it matters. */
  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    if (this.closed || this.running || this.timer) return;
    // A zero delay lets several changes made in the same tick share one transaction.
    this.timer = setTimeout(() => {
      this.timer = null;
      this.kick();
    }, 0);
    this.timer.unref();
  }

  private kick(): void {
    if (this.running || this.closed) return;
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.pending.size > 0 && !this.timer && !this.closed) this.schedule();
    });
  }

  private async run(): Promise<void> {
    while (this.pending.size > 0) {
      const batch = [...this.pending.entries()];
      this.pending.clear();
      let failed = false;

      for (const [sessionId, entry] of batch) {
        try {
          const input: PersistInput = {
            sessionId,
            snapshot: entry.snapshot,
            events: entry.events,
            answerWrites: entry.answerWrites,
          };
          const outcome = await this.sessions.persist(input);
          if (outcome === 'stale') {
            this.logger.warn(
              { sessionId },
              'a newer snapshot is already stored; older one skipped',
            );
          }
        } catch (error) {
          let remainder: Pending = entry;
          if (entry.answerWrites.length > 0 && isPermanentWriteError(error)) {
            this.logger.error(
              { err: error, sessionId, answerWrites: entry.answerWrites.length },
              'the database refuses part of this batch; writing it piece by piece',
            );
            remainder = await this.writeAroundRefusals(sessionId, entry);
          }
          if (
            remainder.snapshot ||
            remainder.events.length > 0 ||
            remainder.answerWrites.length > 0
          ) {
            failed = true;
            this.pending.set(sessionId, mergePending(remainder, this.pending.get(sessionId)));
            this.logger.warn(
              { err: error, sessionId, failedRounds: this.failedRounds + 1 },
              'persisting session failed; will retry',
            );
          }
        }
      }

      if (failed) {
        this.failedRounds += 1;
        this.setHealth('degraded');
        this.armRetry();
        return;
      }
      this.failedRounds = 0;
    }
    this.setHealth('ok');
  }

  /**
   * The batch was refused for what it contains, so the same batch can never be written. Write it in pieces: the
   * snapshot and the events first (they are what the dashboard and the next start read), then each answer change in
   * a transaction of its own, dropping the ones the database refuses. Returns what is still to write — nothing when
   * every piece was written or dropped; the unwritten rest when the database goes away part-way (a connection
   * error is NOT a refusal, so the rest is tried again later, in order).
   *
   * Events are appended, not upserted, so once they are written they must not be sent again: the remainder never
   * carries them.
   */
  private async writeAroundRefusals(sessionId: string, entry: Pending): Promise<Pending> {
    try {
      await this.sessions.persist({
        sessionId,
        snapshot: entry.snapshot,
        events: entry.events,
        answerWrites: [],
      });
    } catch {
      // Nothing was written: keep the whole entry and take the ordinary retry path.
      return entry;
    }
    for (const [index, write] of entry.answerWrites.entries()) {
      try {
        await this.sessions.persist({
          sessionId,
          snapshot: undefined,
          events: [],
          answerWrites: [write],
        });
      } catch (error) {
        if (isPermanentWriteError(error)) {
          this.logger.error(
            { err: error, sessionId, answerWrite: describeWrite(write) },
            'dropped an answer change the database refuses: it contradicts what is stored',
          );
          continue;
        }
        return { snapshot: undefined, events: [], answerWrites: entry.answerWrites.slice(index) };
      }
    }
    return { snapshot: undefined, events: [], answerWrites: [] };
  }

  private armRetry(): void {
    if (this.closed || this.timer) return;
    const exponential = this.baseDelayMs * 2 ** Math.min(this.failedRounds - 1, 10);
    const delay = Math.round(Math.min(this.maxDelayMs, exponential) * (0.5 + this.random() * 0.5));
    this.timer = setTimeout(() => {
      this.timer = null;
      this.kick();
    }, delay);
    this.timer.unref();
  }

  private setHealth(next: PersistenceHealth): void {
    if (next === this.status) return;
    this.status = next;
    if (next === 'degraded') this.logger.error('persistence degraded: writes are failing');
    else this.logger.info('persistence recovered');
    for (const listener of [...this.healthListeners]) {
      try {
        listener(next);
      } catch (error) {
        this.logger.error({ err: error }, 'persistence health listener failed');
      }
    }
  }
}

/** `older` events come first; the snapshot with the higher version wins. */
function mergePending(older: Pending | undefined, newer: QueuedChange | undefined): Pending {
  const a = older?.snapshot;
  const b = newer?.snapshot;
  let snapshot: SessionSnapshot | undefined;
  if (a && b) snapshot = b.version >= a.version ? b : a;
  else snapshot = b ?? a;
  return {
    snapshot,
    events: [...(older?.events ?? []), ...(newer?.events ?? [])],
    answerWrites: [...(older?.answerWrites ?? []), ...(newer?.answerWrites ?? [])],
  };
}

/** Ids only — never the option a team chose or anything else about the answer. */
function describeWrite(write: AnswerWrite): { kind: string; answerId: string } {
  return write.kind === 'insert'
    ? { kind: 'insert', answerId: write.answer.id }
    : { kind: 'void', answerId: write.answerId };
}
