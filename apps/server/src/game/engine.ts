import {
  fail,
  type Ack,
  type ApiError,
  type OptionKey,
  type Question,
  type ScanMeta,
  type TeacherCommand,
} from '@reindeer/shared';
import type {
  ActorRole,
  AnswerWrite,
  AuditEventRecord,
  EventData,
  StoredAuditEvent,
} from '../db/repositories/types';
import type { Logger } from '../logging/logger';
import type { Clock, IdGenerator } from '../util/clock';
import { reduce, type AnswerChange, type MachineCommand } from './machine';
import type { QuestionManager } from './question-manager';
import { currentAnswerOf } from './score-manager';
import { toAnswerRecord } from './snapshot';
import type { Actor, AnswerState, AuditEventInput, EngineState } from './state';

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
  /** Answer rows this change added or voided, in order (empty for a change that touched no answer). */
  answerWrites: AnswerWrite[];
}

export type EngineListener = (change: EngineChange) => void;

/** What the engine says about a submitted answer. */
export type SubmitOutcome =
  | { ok: true; version: number; answer: AnswerState }
  | {
      ok: false;
      error: ApiError;
      /** The answer the team already has on this question (only with `DUPLICATE_ANSWER`). */
      existing?: AnswerState;
    };

export interface SubmitAnswerInput {
  teamId: string;
  option: OptionKey;
  meta: ScanMeta | null;
}

export interface EngineDeps {
  state: EngineState;
  questions: QuestionManager;
  clock: Clock;
  /** Mints the ids of new answers. */
  ids: IdGenerator;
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
  private readonly ids: IdGenerator;
  private readonly logger: Logger;
  readonly questions: QuestionManager;

  constructor(deps: EngineDeps) {
    this.current = deps.state;
    this.questions = deps.questions;
    this.clock = deps.clock;
    this.ids = deps.ids;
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

  /** The question the game is on (with its key — server-side only), or `undefined` outside a question. */
  currentQuestion(): Question | undefined {
    const cursor = this.current.question;
    return cursor ? this.questions.get(cursor.activity, cursor.index) : undefined;
  }

  /** Applies a teacher command through the state machine. */
  dispatch(command: TeacherCommand, actor: Actor): Ack<{ version: number }> {
    const result = this.apply(command, actor);
    return result.ok ? { ok: true, version: this.current.version } : result;
  }

  /**
   * Takes an answer from the scanner phone: the same rules and the same pipeline as the teacher's manual answer.
   * The caller says which TEAM the card belongs to (the gateway resolves the card text against this session's
   * roster); the server judges the letter against its own key.
   */
  submitAnswer(input: SubmitAnswerInput, actor: Actor): SubmitOutcome {
    const result = this.apply(
      {
        type: 'submit_answer',
        teamId: input.teamId,
        option: input.option,
        source: 'scanner',
        meta: input.meta,
      },
      actor,
    );
    if (result.ok) {
      const answer = currentAnswerOf(this.current, input.teamId);
      // The answer was just inserted, so it is always found; the check keeps the types honest.
      if (!answer) return fail('INTERNAL', 'The answer was not recorded');
      return { ok: true, version: this.current.version, answer };
    }
    if (result.error.code === 'DUPLICATE_ANSWER') {
      const existing = currentAnswerOf(this.current, input.teamId);
      return existing ? { ...result, existing } : result;
    }
    return result;
  }

  private apply(command: MachineCommand, actor: Actor): Ack<object> {
    const now = this.clock.now();
    const result = reduce(this.current, command, {
      questionCounts: this.questions.counts(),
      now,
      actor,
      isCorrect: (activity, index, option) => this.questions.isCorrect(activity, index, option),
      newId: () => this.ids.uuid(),
    });
    if (!result.ok) return { ok: false, error: result.error };
    if (result.state === this.current) return { ok: true }; // accepted no-op

    this.commit(result.state, result.events, actor, now, 'command', result.answerChanges ?? []);
    return { ok: true };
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
      [],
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
    this.emit({
      reason: 'audit',
      state: this.current,
      stateChanged: false,
      events: [record],
      answerWrites: [],
    });
  }

  private commit(
    next: EngineState,
    events: readonly AuditEventInput[],
    actor: Actor,
    now: Date,
    reason: ChangeReason,
    answerChanges: readonly AnswerChange[],
  ): void {
    this.current = next;
    const records = events.map((e) => this.toRecord(e, actor, next.version, now));
    for (const record of records) this.remember(record);
    const answerWrites = answerChanges.map((change) => toAnswerWrite(change, actor, now));
    this.emit({ reason, state: next, stateChanged: true, events: records, answerWrites });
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

/** The database form of an answer change. The question is named by its 1-based position, as in `session_questions`. */
function toAnswerWrite(change: AnswerChange, actor: Actor, now: Date): AnswerWrite {
  if (change.kind === 'insert') return { kind: 'insert', answer: toAnswerRecord(change.answer) };
  return {
    kind: 'void',
    answerId: change.answer.id,
    voidedAt: now.toISOString(),
    voidedBy: actor.role === 'teacher' ? actor.id : null,
    reason: change.reason,
  };
}
