import { fail, type Ack, type TeacherCommand } from '@reindeer/shared';
import type {
  ActorRole,
  AuditEventRecord,
  EventData,
  StoredAuditEvent,
} from '../db/repositories/types';
import type { Logger } from '../logging/logger';
import type { Clock } from '../util/clock';
import { reduce } from './machine';
import type { QuestionManager } from './question-manager';
import type { Actor, AuditEventInput, EngineState } from './state';

/** How many audit events the engine keeps in memory for the teacher's live feed. */
export const RECENT_EVENT_LIMIT = 30;

/** An audit event as kept in memory and shown on the dashboard (`id` is a display-only ordering key). */
export interface RecentEvent {
  id: number;
  version: number;
  at: string;
  type: string;
  actorRole: ActorRole;
  data: EventData;
}

export type ChangeReason = 'command' | 'revoke' | 'audit';

/** Emitted synchronously after every accepted mutation. */
export interface EngineChange {
  reason: ChangeReason;
  state: EngineState;
  /** `false` for audit-only changes: the version did not move and nothing needs persisting except the events. */
  stateChanged: boolean;
  /** Audit records produced by this change (already stamped with actor, version and time). */
  events: AuditEventRecord[];
}

export type EngineListener = (change: EngineChange) => void;

export interface EngineDeps {
  state: EngineState;
  questions: QuestionManager;
  clock: Clock;
  logger: Logger;
  /** Oldest first, as returned by the repository. */
  recentEvents?: readonly StoredAuditEvent[];
}

/**
 * Game Session Manager (one per live session): the single owner of a session's authoritative state.
 *
 * All mutations are synchronous, so commands from several teacher devices are serialised by the event loop; the
 * `expectedVersion` carried by flow commands protects a double-click or a second device from skipping a step.
 * Every accepted change is announced to subscribers (persistence + broadcast); rejected commands change nothing.
 */
export class GameEngine {
  private current: EngineState;
  private readonly recent: RecentEvent[] = [];
  private nextEventId = 1;
  private readonly listeners = new Set<EngineListener>();
  private readonly clock: Clock;
  private readonly logger: Logger;
  readonly questions: QuestionManager;

  constructor(deps: EngineDeps) {
    this.current = deps.state;
    this.questions = deps.questions;
    this.clock = deps.clock;
    this.logger = deps.logger;
    for (const stored of deps.recentEvents ?? []) {
      // Stored ids are kept, so new events (which continue after the highest one) always sort last.
      this.remember(
        {
          version: stored.version,
          at: stored.at,
          type: stored.type,
          actorRole: stored.actorRole,
          data: stored.data,
        },
        stored.id,
      );
    }
  }

  get state(): EngineState {
    return this.current;
  }

  get sessionId(): string {
    return this.current.sessionId;
  }

  recentEvents(): readonly RecentEvent[] {
    return this.recent;
  }

  /** Subscribes to accepted changes. Returns the unsubscribe function. */
  subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Applies a teacher command through the state machine. */
  dispatch(command: TeacherCommand, actor: Actor): Ack<{ version: number }> {
    const now = this.clock.now();
    const result = reduce(this.current, command, {
      questionCounts: this.questions.counts(),
      now,
      actor,
    });
    if (!result.ok) return { ok: false, error: result.error };
    if (result.state === this.current) return { ok: true, version: this.current.version }; // accepted no-op

    this.commit(result.state, result.events, actor, now, 'command');
    return { ok: true, version: this.current.version };
  }

  /** Invalidates every device token issued so far (display + scanner) by bumping the epoch. */
  revokeDevices(actor: Actor): Ack<{ version: number; deviceEpoch: number }> {
    if (this.current.status === 'aborted' || this.current.status === 'finished') {
      return fail('SESSION_CLOSED', 'This session has ended');
    }
    const now = this.clock.now();
    const next: EngineState = {
      ...this.current,
      deviceEpoch: this.current.deviceEpoch + 1,
      version: this.current.version + 1,
      updatedAt: now.toISOString(),
    };
    this.commit(
      next,
      [{ type: 'devices_revoked', data: { epoch: next.deviceEpoch } }],
      actor,
      now,
      'revoke',
    );
    return { ok: true, version: next.version, deviceEpoch: next.deviceEpoch };
  }

  /**
   * Records an audit event that does not change the game (a device paired, …). The version does not move; the
   * event is persisted and shown on the dashboard's feed.
   */
  audit(type: string, data: EventData, actor: Actor): void {
    const now = this.clock.now();
    const record = this.toRecord({ type, data }, actor, this.current.version, now);
    this.remember(record);
    this.emit({ reason: 'audit', state: this.current, stateChanged: false, events: [record] });
  }

  private commit(
    next: EngineState,
    events: readonly AuditEventInput[],
    actor: Actor,
    now: Date,
    reason: ChangeReason,
  ): void {
    this.current = next;
    const records = events.map((e) => this.toRecord(e, actor, next.version, now));
    for (const record of records) this.remember(record);
    this.emit({ reason, state: next, stateChanged: true, events: records });
  }

  private toRecord(
    event: AuditEventInput,
    actor: Actor,
    version: number,
    now: Date,
  ): AuditEventRecord {
    return {
      type: event.type,
      actorRole: actor.role,
      actorId: actor.id,
      version,
      data: event.data,
      at: now.toISOString(),
    };
  }

  private remember(
    event: Pick<RecentEvent, 'version' | 'at' | 'type' | 'actorRole' | 'data'>,
    id: number = this.nextEventId,
  ): void {
    this.recent.push({ id, ...event });
    this.nextEventId = Math.max(this.nextEventId, id + 1);
    if (this.recent.length > RECENT_EVENT_LIMIT) {
      this.recent.splice(0, this.recent.length - RECENT_EVENT_LIMIT);
    }
  }

  private emit(change: EngineChange): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(change);
      } catch (error) {
        // A faulty subscriber must never break the game or starve the other subscribers.
        this.logger.error({ err: error, sessionId: this.sessionId }, 'engine listener failed');
      }
    }
  }
}
