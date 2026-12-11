import type { DisplayView } from '@reindeer/shared';

/** Everything the race screen knows about one team: who it is, where it ran and how it stands. */
export interface LaneInfo {
  /** 0 = the farthest lane (team 1) … 9 = the nearest. */
  lane: number;
  teamId: string;
  teamNo: number;
  name: string;
  color: string;
  emoji: string;
  /** Published points. */
  score: number;
  /** Track position at the start and at the end of the leg being shown (0 … 100). */
  from: number;
  to: number;
  /** Competition rank by published points (1, 1, 3 …). */
  rank: number;
}

/** The ten lanes, in team order, from the published view. */
export function buildLanes(view: Pick<DisplayView, 'teams' | 'race'>): LaneInfo[] {
  const standings = new Map(view.race.standings.map((standing) => [standing.teamId, standing]));
  return [...view.teams]
    .sort((a, b) => a.teamNo - b.teamNo)
    .map((team, lane) => {
      const standing = standings.get(team.id);
      return {
        lane,
        teamId: team.id,
        teamNo: team.teamNo,
        name: team.name,
        color: team.color,
        emoji: team.emoji,
        score: team.score,
        from: standing?.from ?? 0,
        to: standing?.to ?? 0,
        rank: standing?.rank ?? view.teams.length,
      };
    });
}

/** What the herd (the 3D reindeer) depends on — a team's name and score are not part of it. */
export function herdKey(runningLeg: number | null, lanes: readonly LaneInfo[]): string {
  return [
    runningLeg ?? '-',
    ...lanes.map((l) => `${l.teamId}:${l.color}:${l.emoji}:${l.from}:${l.to}:${l.rank}`),
  ].join('|');
}
