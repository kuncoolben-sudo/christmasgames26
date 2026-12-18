import { z } from 'zod';
import {
  ACTIVITY_BY_QUESTION_PHASE,
  ACTIVITY_IDS,
  PHASES,
  QUESTION_STATUSES,
  TEAM_COUNT,
  isQuestionPhase,
} from '@reindeer/shared';
import type {
  AnswerRecord,
  QuestionRecord,
  SessionSnapshot,
  StoredSession,
} from '../db/repositories/types';
import type { QuestionCounts } from './machine';
import { totalsOf } from './score-manager';
import type { AnswerState, EngineState, QuestionCursor } from './state';

/**
 * Conversion between the in-memory `EngineState` and what is stored (docs/DATABASE.md §5).
 * Loading never trusts the database blindly: the JSON snapshot is schema-validated and cross-checked against the
 * relational columns, and an inconsistent session is refused instead of being "repaired" silently.
 */

/**
 * 2 (Phase 3) adds `reopened`. Version 1 (Phases 1–2) is still read — it simply had nobody reopened — and every
 * snapshot is written as version 2. Any other version is refused instead of guessed at.
 */
export const FLOW_SNAPSHOT_SCHEMA_VERSION = 2;

export const flowSnapshotSchema = z.strictObject({
  schemaVersion: z.union([z.literal(1), z.literal(FLOW_SNAPSHOT_SCHEMA_VERSION)]),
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
  /** Team ids the teacher reopened on the current question. */
  reopened: z.array(z.string().min(1)).default([]),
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
    reopened: [...state.reopened],
  };
}

/** The database row of an answer. The question is named by its 1-based position, as in `session_questions`. */
export function toAnswerRecord(answer: AnswerState): AnswerRecord {
  return {
    id: answer.id,
    teamId: answer.teamId,
    activity: answer.activity,
    position: answer.index + 1,
    option: answer.option,
    isCorrect: answer.isCorrect,
    pointsAwarded: answer.points,
    bossDamage: answer.bossDamage,
    source: answer.source,
    scanMeta: answer.meta,
    submittedAt: answer.submittedAt,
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
      game: state.game,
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
    answers: state.answers.map(toAnswerRecord),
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

  // Answers: each one must name a real team and a real question, and a team has at most one per question.
  const teamIds = new Set(teams.map((t) => t.id));
  const seen = new Set<string>();
  const answers: AnswerState[] = stored.answers.map((record) => {
    if (!teamIds.has(record.teamId)) return fail(`answer ${record.id} belongs to an unknown team`);
    const total = counts[record.activity];
    if (!Number.isInteger(record.position) || record.position < 1 || record.position > total) {
      return fail(
        `answer ${record.id} is for question ${record.activity} #${record.position}, which does not exist`,
      );
    }
    const key = `${record.teamId}|${record.activity}|${record.position}`;
    if (seen.has(key))
      return fail(`team has two active answers to ${record.activity} #${record.position}`);
    seen.add(key);
    return {
      id: record.id,
      teamId: record.teamId,
      activity: record.activity,
      index: record.position - 1,
      option: record.option,
      isCorrect: record.isCorrect,
      points: record.pointsAwarded,
      bossDamage: record.bossDamage,
      source: record.source,
      submittedAt: record.submittedAt,
      meta: record.scanMeta,
    };
  });

  // Scores, correct counts and boss HP are totals of the answers. Both are written in one transaction, so a
  // disagreement means the data was edited or a bug wrote it — refuse rather than quietly pick one.
  const totals = totalsOf(teams, answers, flow.boss);
  for (const [i, team] of teams.entries()) {
    const derived = totals.teams[i];
    if (!derived || derived.score !== team.score || derived.correctCount !== team.correctCount) {
      return fail(`team ${team.teamNo}'s stored score does not match its answers`);
    }
  }
  if (totals.bossHp !== flow.boss.hp) fail("the boss's stored HP does not match the answers");

  // Reopened teams only make sense on a current question they have no active answer to.
  const reopened = [...new Set(flow.reopened)];
  if (reopened.length > 0 && !question) fail('teams are reopened outside a question');
  for (const teamId of reopened) {
    if (!teamIds.has(teamId)) fail('a reopened team is not in the game');
    const cursor = question;
    if (
      cursor &&
      answers.some(
        (a) => a.teamId === teamId && a.activity === cursor.activity && a.index === cursor.index,
      )
    ) {
      fail('a reopened team already has an answer to the current question');
    }
  }

  return {
    sessionId: session.id,
    teacherId: session.teacherId,
    title: session.title,
    game: session.game,
    contentVersion: session.contentVersion,
    version: session.version,
    status: session.status,
    phase: flow.phase,
    paused: flow.paused,
    question,
    boss: flow.boss,
    teams,
    answers,
    reopened,
    storyReplays: 0,
    deviceEpoch: session.deviceEpoch,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    startedAt: session.startedAt,
    finishedAt: session.finishedAt,
  };
}
