import {
  RACE_LEGS,
  RACE_LEG_COUNT,
  RACE_TRACK_LENGTH,
  raceUnitsPerCorrect,
  type AwardView,
  type GameId,
  type Phase,
  type RaceView,
} from '@reindeer/shared';
import { publishedTotals } from './score-manager';
import type { AnswerState, EngineState } from './state';

/**
 * Race Manager — where every team's reindeer stands on the 100-unit track (docs/GDD.md §5).
 *
 * Like the scores, the race is DERIVED, never counted: a team's position is the number of questions it answered
 * correctly in the published legs times the game's units per answer — 4 in game 1 (100 ÷ 25 questions), 3.125 in
 * game 2 (100 ÷ 32), rounded to whole units. So a reopened answer takes its steps back simply by leaving the list of
 * active answers, and a team's place depends on that team alone.
 *
 * The race runs in one leg per activity and a leg is PUBLISHED when its race screen opens — after the activity — not
 * while the questions are still being answered. Everything here is therefore a function of the phase as well as of
 * the answers: the projector can never learn from the track how a question that has not been revealed went.
 */

type LegCount = 0 | 1 | 2 | 3;
type RunningLeg = 1 | 2 | 3 | null;

/** How many legs are published while the game is in each phase (a `Record`: a new phase must be placed here). */
const LEGS_PUBLISHED: Record<Phase, LegCount> = {
  lobby: 0,
  intro: 0,
  emoji_intro: 0,
  emoji_question: 0,
  emoji_race: 1,
  picture_intro: 1,
  picture_question: 1,
  picture_race: 2,
  boss_intro: 2,
  boss_question: 2,
  boss_result: 3,
  ending: 3,
  podium: 3,
  finished: 3,
};

/** The leg whose race screen is up in each phase: the reindeer run from the end of the previous leg to this one's. */
const RUNNING_LEG: Record<Phase, RunningLeg> = {
  lobby: null,
  intro: null,
  emoji_intro: null,
  emoji_question: null,
  emoji_race: 1,
  picture_intro: null,
  picture_question: null,
  picture_race: 2,
  boss_intro: null,
  boss_question: null,
  boss_result: 3,
  ending: null,
  podium: null,
  finished: null,
};

export function legsPublished(phase: Phase): LegCount {
  return LEGS_PUBLISHED[phase];
}

export function runningLeg(phase: Phase): RunningLeg {
  return RUNNING_LEG[phase];
}

/** Correct answers of every team in each leg (index 0 = the first activity). Teams without any are absent. */
export function correctCountsByLeg(answers: readonly AnswerState[]): Map<string, number[]> {
  const counts = new Map<string, number[]>();
  for (const answer of answers) {
    if (!answer.isCorrect) continue;
    const leg = RACE_LEGS.indexOf(answer.activity);
    if (leg < 0) continue;
    const row = counts.get(answer.teamId) ?? Array.from({ length: RACE_LEG_COUNT }, () => 0);
    row[leg] = (row[leg] ?? 0) + 1;
    counts.set(answer.teamId, row);
  }
  return counts;
}

/** A team's position on the track after the first `legs` legs, from its correct answers per leg. */
export function trackPosition(
  perLeg: readonly number[] | undefined,
  legs: number,
  game: GameId = 'christmas',
): number {
  const correct = (perLeg ?? []).slice(0, legs).reduce((sum, n) => sum + n, 0);
  return Math.min(RACE_TRACK_LENGTH, Math.round(correct * raceUnitsPerCorrect(game)));
}

/** Competition ranking by points: the best is 1 and teams on equal points share a rank (1, 1, 3 …). */
export function ranksOf(scores: ReadonlyMap<string, number>): Map<string, number> {
  const all = [...scores.values()];
  const ranks = new Map<string, number>();
  for (const [teamId, score] of scores) {
    ranks.set(teamId, 1 + all.filter((other) => other > score).length);
  }
  return ranks;
}

/**
 * One award per published leg: the team(s) with the most correct answers in that activity, provided somebody got
 * at least one right. Equal bests share the award; the team ids come out in the order `teamOrder` lists them.
 */
export function awardsOf(
  teamOrder: readonly string[],
  counts: ReadonlyMap<string, readonly number[]>,
  legs: number,
): AwardView[] {
  const awards: AwardView[] = [];
  for (let leg = 0; leg < Math.min(legs, RACE_LEG_COUNT); leg += 1) {
    const correct = (teamId: string): number => counts.get(teamId)?.[leg] ?? 0;
    const best = Math.max(0, ...teamOrder.map(correct));
    if (best < 1) continue;
    const activity = RACE_LEGS[leg];
    if (!activity) continue;
    awards.push({
      activity,
      teamIds: teamOrder.filter((id) => correct(id) === best),
      rightAnswers: best,
    });
  }
  return awards;
}

/** The race as the projector may see it. */
export function buildRaceView(state: EngineState): RaceView {
  const legs = legsPublished(state.phase);
  const running = runningLeg(state.phase);
  // While a race screen is up the reindeer start from where the previous leg left them; otherwise they stand still.
  const startLegs = running === null ? legs : running - 1;
  const counts = correctCountsByLeg(state.answers);
  const teams = [...state.teams].sort((a, b) => a.teamNo - b.teamNo);
  const scores = new Map(publishedTotals(state).teams.map((team) => [team.id, team.score]));
  const ranks = ranksOf(scores);
  return {
    legs,
    runningLeg: running,
    standings: teams.map((team) => ({
      teamId: team.id,
      from: trackPosition(counts.get(team.id), startLegs, state.game),
      to: trackPosition(counts.get(team.id), legs, state.game),
      rank: ranks.get(team.id) ?? teams.length,
    })),
    awards: awardsOf(
      teams.map((team) => team.id),
      counts,
      legs,
    ),
  };
}
