import type { AnswerSource, OptionKey, ScanMeta } from '@reindeer/shared';
import { currentAnswerOf, valueOfAnswer, withTotals } from './score-manager';
import type { AnswerState, EngineState } from './state';
import { reject, touch, type MachineContext, type MachineResult } from './transition';

/**
 * Answer Manager — the rules for taking an answer and for taking it back. Pure, like the rest of the machine.
 *
 * The rules (docs/GDD.md §5, docs/STATE_MACHINE.md §2):
 *  - one active answer per team per question; a second one is rejected (`DUPLICATE_ANSWER`);
 *  - answers are taken while the question is `open` and the game is not paused;
 *  - after a reopen the team may answer once more, even when the question is closed or already revealed;
 *  - the SERVER judges the answer against its own key; the sender only says which letter it saw.
 */

export interface SubmitAnswerInput {
  teamId: string;
  option: OptionKey;
  source: AnswerSource;
  meta: ScanMeta | null;
}

export function submitAnswer(
  state: EngineState,
  input: SubmitAnswerInput,
  ctx: MachineContext,
): MachineResult {
  if (state.paused) return reject('GAME_PAUSED', 'The game is paused — resume first');
  const team = state.teams.find((t) => t.id === input.teamId);
  if (!team) return reject('UNKNOWN_TEAM', 'This team is not in the game');

  const cursor = state.question;
  if (!cursor || cursor.status === 'presenting') {
    return reject('QUESTION_NOT_OPEN', 'Answers are not open yet');
  }
  // A team that already answered hears "already answered" even after the question closed — that is the truth.
  if (currentAnswerOf(state, team.id)) {
    return reject('DUPLICATE_ANSWER', 'This team has already answered');
  }
  const mayAnswerAgain = state.reopened.includes(team.id);
  if (cursor.status !== 'open' && !mayAnswerAgain) {
    return reject(
      'QUESTION_NOT_OPEN',
      cursor.status === 'closed' ? 'Answers are closed' : 'This question has already been revealed',
    );
  }

  const isCorrect = ctx.isCorrect(cursor.activity, cursor.index, input.option);
  const answer: AnswerState = {
    id: ctx.newId(),
    teamId: team.id,
    activity: cursor.activity,
    index: cursor.index,
    option: input.option,
    isCorrect,
    ...valueOfAnswer(cursor.activity, isCorrect),
    source: input.source,
    submittedAt: ctx.now.toISOString(),
    meta: input.meta,
  };
  const next = touch(state, ctx, {
    ...withTotals(state, [...state.answers, answer]),
    reopened: state.reopened.filter((id) => id !== team.id),
  });
  return {
    ok: true,
    state: next,
    events: [
      {
        type: 'answer_accepted',
        data: {
          teamNo: team.teamNo,
          activity: cursor.activity,
          index: cursor.index,
          option: answer.option,
          correct: answer.isCorrect,
          source: answer.source,
          // Whether this answer used a reopen (so the audit trail shows a second answer was allowed).
          afterReopen: mayAnswerAgain,
        },
      },
    ],
    answerChanges: [{ kind: 'insert', answer }],
  };
}

export const REOPEN_REASON = 'reopened by the teacher';

/**
 * The teacher takes a team's answer back: it is voided (its points and boss damage disappear with it) and the team
 * may answer the CURRENT question once more.
 */
export function reopenAnswer(
  state: EngineState,
  input: { teamId: string },
  ctx: MachineContext,
): MachineResult {
  if (state.paused) return reject('GAME_PAUSED', 'The game is paused — resume first');
  const team = state.teams.find((t) => t.id === input.teamId);
  if (!team) return reject('UNKNOWN_TEAM', 'This team is not in the game');

  const cursor = state.question;
  if (!cursor || cursor.status === 'presenting') {
    return reject('INVALID_TRANSITION', 'No question has been answered yet');
  }
  const existing = currentAnswerOf(state, team.id);
  if (!existing) return reject('INVALID_TRANSITION', 'This team has no answer to reopen');

  const next = touch(state, ctx, {
    ...withTotals(
      state,
      state.answers.filter((a) => a.id !== existing.id),
    ),
    reopened: [...state.reopened.filter((id) => id !== team.id), team.id],
  });
  return {
    ok: true,
    state: next,
    events: [
      {
        type: 'answer_reopened',
        data: {
          teamNo: team.teamNo,
          activity: cursor.activity,
          index: cursor.index,
          option: existing.option,
          correct: existing.isCorrect,
          status: cursor.status,
        },
      },
    ],
    answerChanges: [{ kind: 'void', answer: existing, reason: REOPEN_REASON }],
  };
}
