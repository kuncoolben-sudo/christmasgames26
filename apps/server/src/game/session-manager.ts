import { DEFAULT_GAME_ID, type GameId, type SessionSummary } from '@reindeer/shared';
import type { SessionRecord, Store } from '../db/repositories/types';
import type { ContentLibrary } from '../content/loader';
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
export type SessionDeleteListener = (sessionId: string) => void;

export interface SessionManagerDeps {
  store: Store;
  queue: PersistenceQueue;
  /** The content of every game; a session copies its game's questions when it is created. */
  content: ContentLibrary;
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
    game: state.game,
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
    game: record.game,
    status: record.status,
    phase: record.phase,
    paused: record.paused,
    version: record.version,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export interface EvictionPolicy {
  /** How long a finished or aborted session may go without a change before its memory is freed. */
  closedIdleMs: number;
  /** The same for an active session, which is only ever freed while no device of it is connected. */
  activeIdleMs: number;
  /** True while a teacher, projector or phone of the session is connected. */
  inUse(sessionId: string): boolean;
}

/**
 * Game Session Manager — owns the live engines of the process.
 *
 *  - `create` builds a session of one game (10 teams + that game's questions, 25 or 32) and stores it atomically.
 *  - `get` returns the live engine, rehydrating it from the database on first use (concurrent callers share one load).
 *  - every engine change is persisted through the write-behind queue and announced to change listeners
 *    (the realtime layer broadcasts from there).
 */
export class SessionManager {
  private readonly live = new Map<string, Live>();
  private readonly loading = new Map<string, Promise<GameEngine | null>>();
  private readonly listeners = new Set<SessionChangeListener>();
  private readonly deleteListeners = new Set<SessionDeleteListener>();

  constructor(private readonly deps: SessionManagerDeps) {}

  /** Subscribes to every change of every live session. */
  onChange(listener: SessionChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Subscribes to sessions being deleted (the realtime layer disconnects their sockets). */
  onDelete(listener: SessionDeleteListener): () => void {
    this.deleteListeners.add(listener);
    return () => {
      this.deleteListeners.delete(listener);
    };
  }

  liveEngines(): GameEngine[] {
    return [...this.live.values()].map((l) => l.engine);
  }

  /** Synchronous lookup of an already-loaded engine (no database access). */
  peek(sessionId: string): GameEngine | null {
    return this.live.get(sessionId)?.engine ?? null;
  }

  async create(
    teacherId: string,
    title: string,
    game: GameId = DEFAULT_GAME_ID,
  ): Promise<SessionSummary> {
    const { clock, ids, store, logger } = this.deps;
    const content = this.deps.content[game];
    const questions = new QuestionManager(content.questions, game);
    const teams = createTeams(content.teams, ids);
    const state = createInitialState({
      sessionId: ids.uuid(),
      teacherId,
      title,
      game,
      contentVersion: content.version,
      teams,
      now: clock.now(),
    });

    await store.sessions.create(toStoredSession(state, questions.toRecords(ids)));

    const engine = this.register(new GameEngine({ state, questions, clock, ids, logger }));
    engine.audit(
      'session_created',
      { game, contentVersion: content.version, contentStatus: content.status },
      { role: 'teacher', id: teacherId },
    );
    logger.info({ sessionId: state.sessionId, game }, 'session created');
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
   * Deletes a finished or aborted session of this teacher, with everything stored about it. An active game cannot be
   * deleted: the teacher ends it first (`SESSION_CLOSED` is the wrong word for that, so it is `INVALID_TRANSITION`).
   * Writes the queue still holds for the session are flushed first, so none can land after the delete; if they cannot
   * be written now (the database is struggling), nothing is deleted and the teacher can try again.
   */
  async deleteClosed(sessionId: string, teacherId: string): Promise<void> {
    const engine = await this.getOwned(sessionId, teacherId);
    if (engine.state.status === 'active') {
      throw new AppError('INVALID_TRANSITION', 'End the game before deleting it');
    }
    const { queue, store, logger } = this.deps;
    if (queue.isPending(sessionId)) await queue.drain(5_000);
    if (queue.isPending(sessionId)) {
      throw new AppError('INTERNAL', 'The game is still being saved; try again in a moment');
    }

    const live = this.live.get(sessionId);
    live?.unsubscribe();
    this.live.delete(sessionId);
    const deleted = await store.sessions.deleteClosed(sessionId, teacherId);
    if (!deleted) {
      // The stored copy disagrees with the engine (it should not); keep the engine so nothing is lost.
      if (live) this.live.set(sessionId, live);
      throw new AppError('NOT_FOUND', 'Session not found');
    }
    logger.info({ sessionId }, 'session deleted');
    for (const listener of [...this.deleteListeners]) {
      try {
        listener(sessionId);
      } catch (error) {
        logger.error({ err: error, sessionId }, 'session delete listener failed');
      }
    }
  }

  /**
   * Frees the memory of sessions nobody is using. Everything a session holds is also in the database, so an evicted
   * one is simply loaded again when a device next connects (that is what a server restart does too).
   *
   *  - a finished or aborted session goes after `closedIdleMs` without a change;
   *  - an ACTIVE session goes after `activeIdleMs` without a change, but only while no device of it is connected: a
   *    teacher who made a game and never played it, or closed the laptop for the day, must not keep ~0.6 MB of the
   *    server's memory until the next deploy (measured by `npm run load`; docs/DEPLOYMENT.md §6);
   *  - never while the session has changes the database has not seen yet, and never while persistence is failing: then
   *    the memory may hold the only copy of what happened in the class.
   */
  evictIdle(policy: EvictionPolicy): number {
    if (this.deps.queue.health() !== 'ok') return 0;
    const now = this.deps.clock.now().getTime();
    let evicted = 0;
    for (const [id, entry] of this.live) {
      const state = entry.engine.state;
      const idleMs = state.status === 'active' ? policy.activeIdleMs : policy.closedIdleMs;
      if (now - Date.parse(state.updatedAt) < idleMs) continue;
      if (policy.inUse(id)) continue;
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
      const questions = QuestionManager.fromRecords(stored.questions, stored.session.game);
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
