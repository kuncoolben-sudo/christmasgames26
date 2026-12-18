import {
  SCANNER_COMMAND_TYPES,
  type AuditEventView,
  type DisplayView,
  type FlowView,
  type Question,
  type ScannerCommandType,
  type ScannerView,
  type TeacherCommandType,
  type TeacherView,
} from '@reindeer/shared';
import { allowedCommands, nextStep } from './machine';
import type { RecentEvent } from './engine';
import type { PersistenceHealth } from './persistence-queue';
import { QuestionManager } from './question-manager';
import { buildRaceView } from './race-manager';
import { answersToCurrent, outcomeOf, publishedTotals } from './score-manager';
import type { EngineState } from './state';

/**
 * Role-specific projections of the engine state — the only shapes that are ever sent to a client.
 * Each builder lists the fields it exposes explicitly (never spreads the state), so a field added to
 * `EngineState` later cannot leak by accident. See docs/REALTIME_PROTOCOL.md §4 for the visibility matrix.
 *
 * What a question reveals, and to whom:
 *  - teacher: the question, its answer key and what every team answered (the teacher's private panel);
 *  - display: the question WITHOUT the key and a tick per team that has answered; the key, each team's result and
 *    the score changes only from the reveal on — and the scores and boss HP it shows are the published ones. The
 *    race is published the same way, one leg at a time, when its race screen opens (`race-manager.ts`);
 *  - scanner: no question content, only who has answered.
 */

function flowView(state: EngineState): FlowView {
  return {
    phase: state.phase,
    paused: state.paused,
    status: state.status,
    storyReplays: state.storyReplays,
    question: state.question
      ? {
          activity: state.question.activity,
          index: state.question.index,
          total: state.question.total,
          status: state.question.status,
        }
      : null,
  };
}

export function toEventView(event: RecentEvent): AuditEventView {
  return {
    id: event.id,
    version: event.version,
    at: event.at,
    type: event.type,
    actorRole: event.actorRole,
    data: { ...event.data },
  };
}

/** The teacher's panel for the question the game is on: content, key and every team's answer. */
function teacherQuestion(
  state: EngineState,
  question: Question | undefined,
): TeacherView['activeQuestion'] {
  if (!state.question || !question) return null;
  const answers = new Map(answersToCurrent(state).map((a) => [a.teamId, a]));
  return {
    content: QuestionManager.toPublic(question),
    correct: question.correct,
    answers: [...state.teams]
      .sort((a, b) => a.teamNo - b.teamNo)
      .map((team) => {
        const answer = answers.get(team.id);
        return {
          teamId: team.id,
          option: answer?.option ?? null,
          correct: answer ? answer.isCorrect : null,
          source: answer?.source ?? null,
          reopened: state.reopened.includes(team.id),
        };
      }),
  };
}

/** Teams that have an answer on the current question, in team-number order (so the list never depends on timing). */
function teamsWithAnswers(state: EngineState): string[] {
  const answered = new Set(answersToCurrent(state).map((a) => a.teamId));
  return [...state.teams]
    .sort((a, b) => a.teamNo - b.teamNo)
    .filter((team) => answered.has(team.id))
    .map((team) => team.id);
}

/** The projector's question: the key and the results are included only once the question is revealed. */
function displayQuestion(
  state: EngineState,
  question: Question | undefined,
): DisplayView['activeQuestion'] {
  if (!state.question || !question) return null;
  const answers = new Map(answersToCurrent(state).map((a) => [a.teamId, a]));
  const revealed = state.question.status === 'revealed';
  return {
    content: QuestionManager.toPublic(question),
    answeredTeamIds: teamsWithAnswers(state),
    reveal: revealed
      ? {
          correct: question.correct,
          results: [...state.teams]
            .sort((a, b) => a.teamNo - b.teamNo)
            .map((team) => ({ teamId: team.id, ...outcomeOf(answers.get(team.id)) })),
        }
      : null,
  };
}

export function buildTeacherView(
  state: EngineState,
  extras: {
    persistence: PersistenceHealth;
    recentEvents: readonly RecentEvent[];
    /** The question the game is on (see `GameEngine.currentQuestion`). */
    question?: Question | undefined;
  },
): TeacherView {
  return {
    role: 'teacher',
    sessionId: state.sessionId,
    title: state.title,
    game: state.game,
    version: state.version,
    flow: flowView(state),
    teams: state.teams.map((t) => ({
      id: t.id,
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
      score: t.score,
      cardCode: t.cardCode,
      correctCount: t.correctCount,
    })),
    boss: { hp: state.boss.hp, maxHp: state.boss.maxHp },
    allowedCommands: allowedCommands(state),
    nextStep: nextStep(state),
    persistence: extras.persistence,
    deviceEpoch: state.deviceEpoch,
    recentEvents: extras.recentEvents.map(toEventView),
    activeQuestion: teacherQuestion(state, extras.question),
  };
}

export function buildDisplayView(state: EngineState, question?: Question | undefined): DisplayView {
  // The projector shows PUBLISHED totals: the answers of a question that has not been revealed are not in them.
  const published = publishedTotals(state);
  return {
    role: 'display',
    sessionId: state.sessionId,
    title: state.title,
    game: state.game,
    version: state.version,
    flow: flowView(state),
    teams: published.teams.map((t) => ({
      id: t.id,
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
      score: t.score,
    })),
    boss: { hp: published.bossHp, maxHp: state.boss.maxHp },
    race: buildRaceView(state),
    activeQuestion: displayQuestion(state, question),
  };
}

export function buildScannerView(state: EngineState): ScannerView {
  return {
    role: 'scanner',
    sessionId: state.sessionId,
    title: state.title,
    game: state.game,
    version: state.version,
    flow: flowView(state),
    teams: state.teams.map((t) => ({
      id: t.id,
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
    })),
    // The phone shows this; the server decides again for every answer it receives.
    acceptingAnswers:
      state.status === 'active' && !state.paused && state.question?.status === 'open',
    answeredTeamIds: teamsWithAnswers(state),
    reopenedTeamIds: [...state.reopened],
    nextStep: nextStep(state),
    controls: allowedCommands(state).filter(isScannerCommandType),
  };
}

function isScannerCommandType(type: TeacherCommandType): type is ScannerCommandType {
  return (SCANNER_COMMAND_TYPES as readonly string[]).includes(type);
}
