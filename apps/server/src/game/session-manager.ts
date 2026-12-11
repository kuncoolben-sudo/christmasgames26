import type { SessionSummary } from '@reindeer/shared';
import type { SessionRecord, Store } from '../db/repositories/types';
import type { LoadedContent } from '../content/loader';
import { AppError } from '../errors';
import type { Logger } from '../logging/logger';
import type { Clock, IdGenerator } from '../util/clock';
import { isUuid } from '../util/uuid';
import { GameEngine, type EngineChange } from './engine';
import type { PersistenceQueue } from './persistence-queue';
import { QuestionManager } from './question-manager';
import { stateFromStored, toSessionSnapshot, toStoredSession } from './snapshot';
import { createInitialState, type EngineState } from './state';
import { createTeams } from './team-manager';
import { RECENT_EVENT_LIMIT } from './engine';

export type SessionChangeListener = (engine: GameEngine, change: EngineChange) => void;

export interface SessionManagerDeps {
  store: Store;
  queue: PersistenceQueue;
  content: LoadedContent;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
}

interface Live {
  engine: GameEngine;
  unsubscribe: () => void;
}

export function summarizeState(state: EngineState): SessionSummary {
  return {
    id: state.sessionId,
    title: state.title,
    status: state.status,
    phase: state.phase,
    paused: state.paused,
    version: state.version,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
  };
}

function summarizeRecord(record: SessionRecord): SessionSummary {
  return {
    id: record.id,
    title: record.title,
    status: record.status,
    phase: record.phase,
    paused: record.paused,
    version: record.version,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/**
 * Game Session Manager — owns the live engines of the process.
 *
 *  - `create` builds a session (10 teams + the 25-question snapshot) and stores it atomically.
 *  - `get` returns the live engine, rehydrating it from the database on first use (concurrent callers share one load).
 *  - every engine change is persisted through the write-behind queue and announced to change listeners
 *    (the realtime layer broadcasts from there).
 */
export class SessionManager {
  private readonly live = new Map<string, Live>();
  private readonly loading = new Map<string, Promise<GameEngine | null>>();
  private readonly listeners = new Set<SessionChangeListener>();

  constructor(private readonly deps: SessionManagerDeps) {}

  /** Subscribes to every change of every live session. */
  onChange(listener: SessionChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  liveEngines(): GameEngine[] {
    return [...this.live.values()].map((l) => l.engine);
  }

  /** Synchronous lookup of an already-loaded engine (no database access). */
  peek(sessionId: string): GameEngine | null {
    return this.live.get(sessionId)?.engine ?? null;
  }

  async create(teacherId: string, title: string): Promise<SessionSummary> {
    const { content, clock, ids, store, logger } = this.deps;
    const questions = new QuestionManager(content.questions);
    const teams = createTeams(content.teams, ids);
    const state = createInitialState({
      sessionId: ids.uuid(),
      teacherId,
      title,
      contentVersion: content.version,
      teams,
      now: clock.now(),
    });

    await store.sessions.create(toStoredSession(state, questions.toRecords(ids)));

    const engine = this.register(new GameEngine({ state, questions, clock, ids, logger }));
    engine.audit(
      'session_created',
      { contentVersion: content.version, contentStatus: content.status },
      { role: 'teacher', id: teacherId },
    );
    logger.info({ sessionId: state.sessionId }, 'session created');
    return summarizeState(engine.state);
  }

  /** The live engine of a session, loading it from the database when needed. `null` if it does not exist. */
  async get(sessionId: string): Promise<GameEngine | null> {
    if (!isUuid(sessionId)) return null;
    const existing = this.live.get(sessionId);
    if (existing) return existing.engine;

    const inFlight = this.loading.get(sessionId);
    if (inFlight) return inFlight;

    const load = this.load(sessionId).finally(() => {
      this.loading.delete(sessionId);
    });
    this.loading.set(sessionId, load);
    return load;
  }

  /** Like `get`, but also requires that the teacher owns the session. Missing and foreign sessions look the same. */
  async getOwned(sessionId: string, teacherId: string): Promise<GameEngine> {
    const engine = await this.get(sessionId);
    if (!engine || engine.state.teacherId !== teacherId) {
      throw new AppError('NOT_FOUND', 'Session not found');
    }
    return engine;
  }

  async list(teacherId: string): Promise<SessionSummary[]> {
    const rows = await this.deps.store.sessions.listByTeacher(teacherId);
    // Live engines are ahead of the write-behind copy in the database, so they win.
    return rows.map((row) => {
      const live = this.live.get(row.id);
      return live ? summarizeState(live.engine.state) : summarizeRecord(row);
    });
  }

  /**
   * Drops finished/aborted sessions that have been idle for `idleMs` and have nothing left to write.
   * They are rehydrated on demand, so this only frees memory. Active sessions are never evicted.
   */
  evictClosed(idleMs: number): number {
    const now = this.deps.clock.now().getTime();
    let evicted = 0;
    for (const [id, entry] of this.live) {
      const state = entry.engine.state;
      if (state.status === 'active') continue;
      if (now - Date.parse(state.updatedAt) < idleMs) continue;
      if (this.deps.queue.isPending(id)) continue;
      entry.unsubscribe();
      this.live.delete(id);
      evicted += 1;
    }
    return evicted;
  }

  /** Flushes the write-behind queue. Returns `true` when nothing is left unwritten. */
  async flush(timeoutMs?: number): Promise<boolean> {
    return this.deps.queue.drain(timeoutMs);
  }

  private async load(sessionId: string): Promise<GameEngine | null> {
    const { store, clock, ids, logger } = this.deps;
    const stored = await store.sessions.load(sessionId);
    if (!stored) return null;
    try {
      const questions = QuestionManager.fromRecords(stored.questions);
      const state = stateFromStored(stored, questions.counts());
      const recentEvents = await store.sessions.recentEvents(sessionId, RECENT_EVENT_LIMIT);
      logger.info({ sessionId, version: state.version, phase: state.phase }, 'session restored');
      return this.register(new GameEngine({ state, questions, clock, ids, logger, recentEvents }));
    } catch (error) {
      logger.error({ err: error, sessionId }, 'stored session is invalid and was not loaded');
      throw new AppError('INTERNAL', 'The session could not be restored', { cause: error });
    }
  }

  private register(engine: GameEngine): GameEngine {
    const unsubscribe = engine.subscribe((change) => {
      this.deps.queue.enqueue(engine.sessionId, {
        snapshot: change.stateChanged ? toSessionSnapshot(change.state) : undefined,
        events: change.events,
        answerWrites: change.answerWrites,
      });
      for (const listener of [...this.listeners]) {
        try {
          listener(engine, change);
        } catch (error) {
          this.deps.logger.error(
            { err: error, sessionId: engine.sessionId },
            'session listener failed',
          );
        }
      }
    });
    this.live.set(engine.sessionId, { engine, unsubscribe });
    return engine;
  }
}
