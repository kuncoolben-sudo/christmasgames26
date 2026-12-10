import { z } from 'zod';
import {
  ACTIVITY_BY_QUESTION_PHASE,
  ACTIVITY_IDS,
  PHASES,
  QUESTION_STATUSES,
  TEAM_COUNT,
  isQuestionPhase,
} from '@reindeer/shared';
import type { QuestionRecord, SessionSnapshot, StoredSession } from '../db/repositories/types';
import type { QuestionCounts } from './machine';
import type { EngineState, QuestionCursor } from './state';

/**
 * Conversion between the in-memory `EngineState` and what is stored (docs/DATABASE.md §5).
 * Loading never trusts the database blindly: the JSON snapshot is schema-validated and cross-checked against the
 * relational columns, and an inconsistent session is refused instead of being "repaired" silently.
 */

export const FLOW_SNAPSHOT_SCHEMA_VERSION = 1;

export const flowSnapshotSchema = z.strictObject({
  schemaVersion: z.literal(FLOW_SNAPSHOT_SCHEMA_VERSION),
  phase: z.enum(PHASES),
  paused: z.boolean(),
  question: z
    .strictObject({
      activity: z.enum(ACTIVITY_IDS),
      /** 0-based. `session_questions.position` is 1-based. */
      index: z.number().int().min(0),
      status: z.enum(QUESTION_STATUSES),
    })
    .nullable(),
  boss: z.strictObject({
    hp: z.number().int().min(0),
    maxHp: z.number().int().min(1),
  }),
});
export type FlowSnapshot = z.infer<typeof flowSnapshotSchema>;

export class SnapshotError extends Error {
  constructor(
    public readonly sessionId: string,
    message: string,
  ) {
    super(`Session ${sessionId} cannot be restored: ${message}`);
    this.name = 'SnapshotError';
  }
}

export function toFlowSnapshot(state: EngineState): FlowSnapshot {
  return {
    schemaVersion: FLOW_SNAPSHOT_SCHEMA_VERSION,
    phase: state.phase,
    paused: state.paused,
    question: state.question
      ? {
          activity: state.question.activity,
          index: state.question.index,
          status: state.question.status,
        }
      : null,
    boss: { hp: state.boss.hp, maxHp: state.boss.maxHp },
  };
}

/** What the persistence queue writes after every accepted change. */
export function toSessionSnapshot(state: EngineState): SessionSnapshot {
  return {
    sessionId: state.sessionId,
    status: state.status,
    phase: state.phase,
    paused: state.paused,
    version: state.version,
    deviceEpoch: state.deviceEpoch,
    engineState: toFlowSnapshot(state),
    updatedAt: state.updatedAt,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
    teams: state.teams.map((t) => ({
      id: t.id,
      name: t.name,
      score: t.score,
      correctCount: t.correctCount,
    })),
  };
}

/** The rows inserted when a session is created (teams, questions and the first snapshot atomically). */
export function toStoredSession(state: EngineState, questions: QuestionRecord[]): StoredSession {
  return {
    session: {
      id: state.sessionId,
      teacherId: state.teacherId,
      title: state.title,
      status: state.status,
      phase: state.phase,
      paused: state.paused,
      version: state.version,
      deviceEpoch: state.deviceEpoch,
      contentVersion: state.contentVersion,
      engineState: toFlowSnapshot(state),
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
      startedAt: state.startedAt,
      finishedAt: state.finishedAt,
    },
    teams: state.teams.map((t) => ({
      id: t.id,
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
      cardCode: t.cardCode,
      score: t.score,
      correctCount: t.correctCount,
    })),
    questions,
  };
}

/** Rebuilds the engine state of a stored session, validating every invariant the machine relies on. */
export function stateFromStored(stored: StoredSession, counts: QuestionCounts): EngineState {
  const { session } = stored;
  const fail = (message: string): never => {
    throw new SnapshotError(session.id, message);
  };

  const parsed = flowSnapshotSchema.safeParse(session.engineState);
  if (!parsed.success) {
    return fail(
      `unsupported or corrupt engine_state (${parsed.error.issues
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; ')})`,
    );
  }
  const flow = parsed.data;

  if (flow.phase !== session.phase)
    fail(`engine_state phase "${flow.phase}" ≠ column "${session.phase}"`);
  if (flow.paused !== session.paused) fail('engine_state paused flag ≠ column');
  if ((session.status === 'finished') !== (session.phase === 'finished')) {
    fail(`status "${session.status}" is inconsistent with phase "${session.phase}"`);
  }
  if (flow.boss.hp > flow.boss.maxHp) fail('boss hp exceeds maxHp');
  if (stored.teams.length !== TEAM_COUNT)
    fail(`expected ${TEAM_COUNT} teams, found ${stored.teams.length}`);

  let question: QuestionCursor | null = null;
  if (isQuestionPhase(flow.phase)) {
    const expectedActivity = ACTIVITY_BY_QUESTION_PHASE[flow.phase];
    if (!flow.question) return fail(`phase "${flow.phase}" requires a question cursor`);
    if (flow.question.activity !== expectedActivity) {
      return fail(
        `question activity "${flow.question.activity}" does not belong to phase "${flow.phase}"`,
      );
    }
    const total = counts[expectedActivity];
    if (flow.question.index >= total) {
      return fail(`question index ${flow.question.index} is outside 0..${total - 1}`);
    }
    question = { ...flow.question, total };
  } else if (flow.question) {
    return fail(`phase "${flow.phase}" must not have a question cursor`);
  }

  const teams = [...stored.teams]
    .sort((a, b) => a.teamNo - b.teamNo)
    .map((t) => ({
      id: t.id,
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
      cardCode: t.cardCode,
      score: t.score,
      correctCount: t.correctCount,
    }));

  return {
    sessionId: session.id,
    teacherId: session.teacherId,
    title: session.title,
    contentVersion: session.contentVersion,
    version: session.version,
    status: session.status,
    phase: flow.phase,
    paused: flow.paused,
    question,
    boss: flow.boss,
    teams,
    deviceEpoch: session.deviceEpoch,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    startedAt: session.startedAt,
    finishedAt: session.finishedAt,
  };
}
