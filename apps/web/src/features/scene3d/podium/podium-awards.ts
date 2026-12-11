import type { DisplayView } from '@reindeer/shared';
import { t } from '../../../i18n';
import { joinNames } from '../../../lib/list-text';

/** The awards of the three activities in words, one line each, from the published race view (nothing is worked out here). */
export function podiumAwards(view: Pick<DisplayView, 'teams' | 'race'>): string[] {
  const nameOf = (teamId: string) => view.teams.find((team) => team.id === teamId)?.name ?? '';
  return view.race.awards.map((award) =>
    t(`display.race.award.${award.activity}`, {
      names: joinNames(award.teamIds.map(nameOf)),
      count: award.rightAnswers,
    }),
  );
}
