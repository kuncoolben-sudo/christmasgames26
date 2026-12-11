import type { DisplayView } from '@reindeer/shared';
import { fitCameraToBox, type CameraPlan, type ShownBox } from '../core/camera-fit';
import type { Vec3 } from '../core/geometry';

/**
 * The podium in world units — pure geometry, so the layout (and ties!) are tested without a GPU.
 *
 * The first three PLACES stand on steps: the team(s) in first place on the tallest step in the middle, second place on its
 * left, third on its right. Teams on equal points share a place (competition ranking: two teams tied for first are both
 * first and the next place is third), so a step can hold several reindeer; a place nobody holds has no step. The other
 * reindeer cheer on either side of the steps. A team with no points is never on a step; if nobody has points there is no
 * podium at all.
 */
export type PodiumPlace = 1 | 2 | 3;

/** What one team needs on the podium. */
export interface PodiumTeam {
  teamId: string;
  teamNo: number;
  name: string;
  color: string;
  emoji: string;
  /** Published points. */
  score: number;
  /** Competition rank by points: teams on equal points share the better place. */
  rank: number;
}

/** The teams with their final place, best first (equal places in team order), from the published view. */
export function podiumTeams(view: Pick<DisplayView, 'teams' | 'race'>): PodiumTeam[] {
  const served = new Map(view.race.standings.map((standing) => [standing.teamId, standing.rank]));
  return view.teams
    .map((team) => ({
      teamId: team.id,
      teamNo: team.teamNo,
      name: team.name,
      color: team.color,
      emoji: team.emoji,
      score: team.score,
      rank:
        served.get(team.id) ?? 1 + view.teams.filter((other) => other.score > team.score).length,
    }))
    .sort((a, b) => a.rank - b.rank || a.teamNo - b.teamNo);
}

export interface PodiumStep {
  place: PodiumPlace;
  /** Middle of the step along x. */
  x: number;
  width: number;
  depth: number;
  height: number;
  teamIds: readonly string[];
}

export interface PodiumSlot {
  position: Vec3;
  /** Rotation about y (the reindeer model faces +x): turned to face the camera, a little towards the middle. */
  yaw: number;
}

export interface PodiumLayout {
  /** Nobody has any points: no steps, just the herd in a row. */
  nobody: boolean;
  steps: readonly PodiumStep[];
  /** Where each team's reindeer stands, by team id. */
  slots: ReadonlyMap<string, PodiumSlot>;
  /** What the camera has to show. */
  box: ShownBox;
}

/** How high each step is. */
export const STEP_HEIGHT: Readonly<Record<PodiumPlace, number>> = { 1: 2.3, 2: 1.65, 3: 1.15 };
/** The order of the steps from left to right. */
export const STEP_ORDER: readonly PodiumPlace[] = [2, 1, 3];

const PITCH = 1.3;
const PER_ROW = 5;
const ROW_PITCH = 1.15;
const STEP_GAP = 0.18;
const MIN_STEP_WIDTH = 2.9;
const FAN_PITCH = 0.95;
const FAN_MARGIN = 0.9;
/** Height of a reindeer with its sign and a jump, for the top of the picture. */
const HERD_HEIGHT = 2.7;

/** Facing the camera, turned a little towards the middle the further out it stands. */
function facing(x: number): number {
  const turn = Math.max(-0.35, Math.min(0.35, x * 0.04));
  return -Math.PI / 2 - turn;
}

/** Where the places go, and who stands where. */
export function layoutPodium(teams: readonly PodiumTeam[]): PodiumLayout {
  const slots = new Map<string, PodiumSlot>();
  const place = (teamId: string, x: number, y: number, z: number) =>
    slots.set(teamId, { position: [x, y, z], yaw: facing(x) });

  const scoring = teams.filter((team) => team.score > 0);
  const holders = STEP_ORDER.map((step) => ({
    place: step,
    teams: scoring.filter((team) => team.rank === step),
  })).filter((group) => group.teams.length > 0);

  if (holders.length === 0) {
    // Nobody scored: the whole herd in one row, front and back in turn so the heads do not hide each other.
    teams.forEach((team, index) =>
      place(
        team.teamId,
        (index - (teams.length - 1) / 2) * FAN_PITCH,
        0,
        index % 2 === 0 ? 0.4 : -0.5,
      ),
    );
    return { nobody: true, steps: [], slots, box: boxAround(slots, 0, 0) };
  }

  const rows = Math.max(...holders.map((group) => Math.ceil(group.teams.length / PER_ROW)));
  const depth = 1.1 + rows * ROW_PITCH;
  // A second row stands half a pitch to the side of the first, so the heads in the back show between the ones in front.
  const widths = holders.map((group) =>
    Math.max(
      MIN_STEP_WIDTH,
      Math.min(group.teams.length, PER_ROW) * PITCH +
        0.7 +
        (group.teams.length > PER_ROW ? PITCH / 2 : 0),
    ),
  );
  const total = widths.reduce((sum, width) => sum + width, 0) + STEP_GAP * (holders.length - 1);

  let left = -total / 2;
  const steps = holders.map((group, index): PodiumStep => {
    const width = widths[index] ?? MIN_STEP_WIDTH;
    const x = left + width / 2;
    left += width + STEP_GAP;
    const height = STEP_HEIGHT[group.place];
    group.teams.forEach((team, position) => {
      const row = Math.floor(position / PER_ROW);
      const inRow = Math.min(PER_ROW, group.teams.length - row * PER_ROW);
      const column = position % PER_ROW;
      // With two rows or more they lean opposite ways, half a pitch apart, and the group stays in the middle.
      const shift = rows > 1 ? (row % 2 === 0 ? PITCH / 4 : -PITCH / 4) : 0;
      place(
        team.teamId,
        x + (column - (inRow - 1) / 2) * PITCH + shift,
        height,
        depth / 2 - 0.6 - row * ROW_PITCH,
      );
    });
    return {
      place: group.place,
      x,
      width,
      depth,
      height,
      teamIds: group.teams.map((t) => t.teamId),
    };
  });

  // Everybody else cheers beside the steps, left and right in turn, further out the lower their place; every other one
  // stands a little further back so the row does not hide itself.
  const onSteps = new Set(steps.flatMap((step) => step.teamIds));
  const fans = teams.filter((team) => !onSteps.has(team.teamId));
  const inner = total / 2 + FAN_MARGIN;
  const count = [0, 0];
  fans.forEach((team, index) => {
    const side = index % 2 === 0 ? 0 : 1;
    const nth = count[side] ?? 0;
    count[side] = nth + 1;
    const x = (side === 0 ? -1 : 1) * (inner + nth * FAN_PITCH);
    place(team.teamId, x, 0, nth % 2 === 0 ? 0.3 : -0.9);
  });

  const tallest = Math.max(...steps.map((step) => step.height));
  return { nobody: false, steps, slots, box: boxAround(slots, depth, tallest, total / 2) };
}

function boxAround(
  slots: ReadonlyMap<string, PodiumSlot>,
  depth: number,
  tallest: number,
  halfSteps = 0,
): ShownBox {
  const xs = [...slots.values()].map((slot) => slot.position[0]);
  const zs = [...slots.values()].map((slot) => slot.position[2]);
  return {
    minX: Math.min(...xs, -halfSteps) - 1.15,
    maxX: Math.max(...xs, halfSteps) + 1.15,
    minZ: Math.min(...zs, -depth / 2) - 0.5,
    maxZ: Math.max(...zs, depth / 2) + 0.9,
    minY: -0.3,
    maxY: Math.max(tallest + HERD_HEIGHT, 3.2),
  };
}

const ELEVATION = (15 * Math.PI) / 180;
const FOV = 34;
/** The share of the canvas, from the right, kept free for the ranking list. */
export const RANKING_RESERVE = 0.25;
/** The share of the canvas, from the bottom, kept free for the awards. */
export const AWARDS_RESERVE = 0.17;

export function fitPodiumCamera(box: ShownBox, aspect: number): CameraPlan {
  return fitCameraToBox(box, aspect, {
    fov: FOV,
    elevation: ELEVATION,
    aimZ: (box.minZ + box.maxZ) / 2,
    aimY: 1.5,
    reserve: { right: RANKING_RESERVE, bottom: AWARDS_RESERVE },
  });
}
