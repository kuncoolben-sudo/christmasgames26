import { BOSS_DAMAGE_PER_CORRECT, POINTS_PER_CORRECT, type OptionKey } from '@reindeer/shared';
import type { AnswerState, BossState, EngineState, QuestionCursor, TeamState } from './state';

/**
 * Score Manager — everything the game knows about points and the boss is DERIVED from the list of active answers.
 *
 * There is no running counter to drift: a team's score is the sum of its answers' points, the boss's HP is its
 * maximum minus the damage of all active answers (never below 0). Reopening an answer therefore reverses its
 * points and damage simply by removing it from the list, and a restored session can be checked against its stored
 * totals (`snapshot.ts`).
 *
 * "Published" totals are what the PROJECTOR may show. The answers of a question that has not been revealed yet are
 * left out, so the scoreboard and the boss do not move while teams are still answering and nobody can read whether
 * a card was right from the screen (docs/GDD.md §5, "visibility rule").
 */

/** Points and boss damage an answer is worth, decided once, on the server, when it is accepted. */
export function valueOfAnswer(
  activity: AnswerState['activity'],
  isCorrect: boolean,
): { points: number; bossDamage: number } {
  if (!isCorrect) return { points: 0, bossDamage: 0 };
  return {
    points: POINTS_PER_CORRECT,
    bossDamage: activity === 'boss_battle' ? BOSS_DAMAGE_PER_CORRECT : 0,
  };
}

export function isAnswerOf(
  answer: AnswerState,
  cursor: Pick<QuestionCursor, 'activity' | 'index'>,
) {
  return answer.activity === cursor.activity && answer.index === cursor.index;
}

/** The active answers to the question the game is on (none outside a question). */
export function answersToCurrent(state: Pick<EngineState, 'answers' | 'question'>): AnswerState[] {
  const cursor = state.question;
  return cursor ? state.answers.filter((a) => isAnswerOf(a, cursor)) : [];
}

/** A team's active answer to the current question, if it has one. */
export function currentAnswerOf(
  state: Pick<EngineState, 'answers' | 'question'>,
  teamId: string,
): AnswerState | undefined {
  const cursor = state.question;
  if (!cursor) return undefined;
  return state.answers.find((a) => a.teamId === teamId && isAnswerOf(a, cursor));
}

export interface Totals {
  /** Same roster, with `score` and `correctCount` recomputed. */
  teams: TeamState[];
  bossHp: number;
}

export function totalsOf(
  teams: readonly TeamState[],
  answers: readonly AnswerState[],
  boss: Pick<BossState, 'maxHp'>,
): Totals {
  const points = new Map<string, number>();
  const correct = new Map<string, number>();
  let damage = 0;
  for (const a of answers) {
    points.set(a.teamId, (points.get(a.teamId) ?? 0) + a.points);
    if (a.isCorrect) correct.set(a.teamId, (correct.get(a.teamId) ?? 0) + 1);
    damage += a.bossDamage;
  }
  return {
    teams: teams.map((t) => ({
      ...t,
      score: points.get(t.id) ?? 0,
      correctCount: correct.get(t.id) ?? 0,
    })),
    bossHp: Math.max(0, boss.maxHp - damage),
  };
}

/** The state with scores and boss HP recomputed from its answers (used after the answers changed). */
export function withTotals(state: EngineState, answers: AnswerState[]): Partial<EngineState> {
  const totals = totalsOf(state.teams, answers, state.boss);
  return { answers, teams: totals.teams, boss: { hp: totals.bossHp, maxHp: state.boss.maxHp } };
}

/** The answers the projector may count: everything except the current question's until it is revealed. */
export function publishedAnswers(state: EngineState): AnswerState[] {
  const cursor = state.question;
  if (!cursor || cursor.status === 'revealed') return state.answers;
  return state.answers.filter((a) => !isAnswerOf(a, cursor));
}

/** Scores and boss HP as the display shows them. */
export function publishedTotals(state: EngineState): Totals {
  return totalsOf(state.teams, publishedAnswers(state), state.boss);
}

/** One team's outcome on the current question, for the reveal. */
export function outcomeOf(answer: AnswerState | undefined): {
  option: OptionKey | null;
  outcome: 'correct' | 'wrong' | 'none';
  points: number;
} {
  if (!answer) return { option: null, outcome: 'none', points: 0 };
  return {
    option: answer.option,
    outcome: answer.isCorrect ? 'correct' : 'wrong',
    points: answer.points,
  };
}
