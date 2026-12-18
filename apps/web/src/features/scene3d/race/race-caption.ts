import { RACE_LEGS, type DisplayView } from '@reindeer/shared';
import { joinNames } from '../../../lib/list-text';
import { t } from '../../../i18n';
import { textFor } from '../../../i18n/game-text';

export interface RaceCaption {
  /** Who is in front, or that nobody has left the start line. `null` when no race screen is up. */
  headline: string | null;
  /** The award of the leg that was just run (one line), if somebody earned it. */
  award: string | null;
  /** How the battle against the boss (the Grinch, Gloomy) ended — only on the screen that follows it. */
  outcome: string | null;
}

/**
 * What the race screen says in words, from the server's race view: the team(s) in front, and the award for the activity
 * that has just been raced. Everything here comes from the PUBLISHED view, so nothing is said before its time.
 */
export function raceCaption(
  view: Pick<DisplayView, 'teams' | 'race' | 'boss' | 'game'>,
): RaceCaption {
  const { race, teams, boss } = view;
  if (race.runningLeg === null) return { headline: null, award: null, outcome: null };

  const nameOf = (teamId: string) => teams.find((team) => team.id === teamId)?.name ?? '';
  const leaders = race.standings.filter((standing) => standing.rank === 1 && standing.to > 0);
  const headline =
    leaders.length === 0
      ? t('display.race.nobody')
      : t(leaders.length === 1 ? 'display.race.leader' : 'display.race.leaders', {
          names: joinNames(leaders.map((standing) => nameOf(standing.teamId))),
        });

  const activity = RACE_LEGS[race.runningLeg - 1];
  const award = race.awards.find((candidate) => candidate.activity === activity);
  const afterBattle = race.runningLeg === RACE_LEGS.length;
  return {
    headline,
    outcome: afterBattle
      ? textFor(view.game)(boss.hp === 0 ? 'display.boss.defeated' : 'display.boss.worn')
      : null,
    award: award
      ? t(`display.race.award.${award.activity}`, {
          names: joinNames(award.teamIds.map(nameOf)),
          count: award.rightAnswers,
        })
      : null,
  };
}
