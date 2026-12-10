import { TEAM_COUNT, type TeamTemplate } from '@reindeer/shared';
import type { IdGenerator } from '../util/clock';
import type { TeamState } from './state';

/** Team Manager — creation and renaming of the (always exactly 10) teams. Pure functions over `TeamState[]`. */

export function createTeams(templates: readonly TeamTemplate[], ids: IdGenerator): TeamState[] {
  if (templates.length !== TEAM_COUNT) {
    throw new Error(`Expected exactly ${TEAM_COUNT} team templates, got ${templates.length}`);
  }
  return [...templates]
    .sort((a, b) => a.teamNo - b.teamNo)
    .map((t) => ({
      id: ids.uuid(),
      teamNo: t.teamNo,
      name: t.name,
      color: t.color,
      emoji: t.emoji,
      cardCode: t.cardCode,
      score: 0,
      correctCount: 0,
    }));
}

export function findTeam(teams: readonly TeamState[], teamId: string): TeamState | undefined {
  return teams.find((t) => t.id === teamId);
}

/** Returns a new roster with the team renamed, or `null` when the id is unknown. */
export function renameTeam(
  teams: readonly TeamState[],
  teamId: string,
  name: string,
): TeamState[] | null {
  if (!findTeam(teams, teamId)) return null;
  return teams.map((t) => (t.id === teamId ? { ...t, name } : t));
}
