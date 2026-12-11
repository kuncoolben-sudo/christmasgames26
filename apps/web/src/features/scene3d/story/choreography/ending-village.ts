import { GRINCH_RIG } from '../../characters/grinch-geometry';
import { grinchPose, type GrinchPose } from '../../characters/grinch-pose';
import { standing, type ReindeerPose } from '../../characters/pose';
import { REINDEER_RIG } from '../../characters/reindeer-geometry';
import { SANTA_RIG } from '../../characters/santa-geometry';
import { santaPose, type SantaPose } from '../../characters/santa-pose';
import type { SackState } from '../parts/Sack';
import type { SleighState } from '../parts/Sleigh';
import { burstEndsAt, RISE_SECONDS, type Burst } from '../props/sparks';
import { endingScript } from '../../../cinematics/scripts';
import { scriptSeconds, shotStarts } from '../../../cinematics/script';
import {
  k,
  k3,
  numberTrack,
  progress,
  vec3Track,
  type Track,
  type Vec3,
} from '../../../cinematics/track';
import {
  at,
  ballistic,
  NOWHERE,
  toWorld,
  velocityFor,
  type Placement,
  type Posed,
} from '../stage/placement';
import { TREE_SPOT } from './world';
import type { CameraState } from './camera';
import { TEAM_COUNT, type Segments } from './ending-field';

/**
 * The second half of the ending, in the village square by the big tree: the Grinch gives the stolen presents back (they fly from
 * his sack into Santa's sleigh), the windows light up house by house under fireworks and the northern lights, and everyone
 * ends up in a row before the tree with confetti falling. Every function takes the time INSIDE its shot.
 */

const SCRIPT = endingScript('beaten');
const STARTS = shotStarts(SCRIPT);
const startOf = (id: (typeof SCRIPT.shots)[number]['id']): number =>
  STARTS[SCRIPT.shots.findIndex((shot) => shot.id === id)] ?? 0;
export const FILM_SECONDS = scriptSeconds(SCRIPT);
const GIVING_SECONDS = SCRIPT.shots.find((shot) => shot.id === 'giving-back')?.seconds ?? 9;

const cuesOf = (shot: 'giving-back' | 'lights' | 'merry-christmas', cue: string): number[] =>
  SCRIPT.shots
    .find((s) => s.id === shot)
    ?.sounds.flatMap((s) => (s.action.kind === 'cue' && s.action.id === cue ? [s.at] : [])) ?? [];

// --- the places ------------------------------------------------------------------------------------------------------------

/** The repaired sleigh, by the tree, facing east (+x), with its team ahead of it. */
export const SLEIGH_SPOT: Vec3 = [4.4, 0, 1.2];
const SLEIGH_YAW = 0.08;
export const SLEIGH_SCALE = 1.15;

const SLEIGH_STATE: SleighState = {
  placement: at(SLEIGH_SPOT, SLEIGH_YAW, SLEIGH_SCALE),
  broken: false,
};

/** The Grinch stands at the sleigh's tail with the sack at his side. */
export const GRINCH_GIVES: Vec3 = [0.4, 0, 2.5];
const GRINCH_GIVES_YAW = 1.7;
export const SACK_SPOT: Vec3 = [1.9, 0, 3.7];
const SACK_MOUTH: Vec3 = [SACK_SPOT[0], 1.05, SACK_SPOT[2]];

/** Santa stands behind the sleigh, over its far rail, clapping each present home. */
export const SANTA_BEHIND: Vec3 = [4.6, 0, -1.1];

// --- the presents in the sleigh ----------------------------------------------------------------------------------------------

export const PRESENT_COUNT = 12;
/** When each `sfx-sack` cue starts, in seconds into the giving shot: three presents land with its three thumps. */
export const ROUND_CUES = cuesOf('giving-back', 'sfx-sack');
const PER_ROUND = 3;
const FLIGHT = 0.7;
const GRAVITY = 14;
const PRESENT_SIZE = 0.62;

/** When present `index` leaves the sack and when it lands in the sleigh. */
export function presentTimes(index: number): { launch: number; arrive: number } {
  const round = Math.floor(index / PER_ROUND);
  const arrive = (ROUND_CUES[round] ?? 0) + 0.1 + (index % PER_ROUND) * 0.4;
  return { launch: arrive - FLIGHT, arrive };
}

/** Where present `index` lies in the sleigh's bed: x ahead, z across, how many presents it sits on, and the seat under it. */
const BED: readonly (readonly [number, number, number, boolean])[] = [
  [0.5, -0.28, 0, false],
  [0.5, 0.28, 0, false],
  [1.0, -0.28, 0, false],
  [1.0, 0.28, 0, false],
  [-1.1, -0.25, 0, false],
  [-1.1, 0.25, 0, false],
  [-0.35, -0.25, 0, true],
  [-0.35, 0.25, 0, true],
  [0.75, 0, 1, false],
  [0.28, 0, 1, false],
  [-0.35, 0, 1, true],
  [0.75, 0, 2, false],
];

const FLOOR_TOP = 0.79;
const CUSHION_TOP = 0.99;

export function bedSpot(index: number): Vec3 {
  const [x, z, layer, onCushion] = BED[index % BED.length] ?? BED[0] ?? [0, 0, 0, false];
  const base = toWorld(SLEIGH_SPOT, SLEIGH_YAW, [x, 0, z], SLEIGH_SCALE);
  const floor = (onCushion ? CUSHION_TOP : FLOOR_TOP) * SLEIGH_SCALE;
  return [base[0], floor + PRESENT_SIZE * 0.35 + layer * 0.43, base[2]];
}

function presentTrack(index: number): Track<Placement> {
  const { launch, arrive } = presentTimes(index);
  const spot = bedSpot(index);
  const rest = (age: number): Placement => {
    // A little hop when it lands, then it lies still in the heap.
    const hop = age < 0.5 ? Math.abs(Math.sin(age * 16)) * 0.14 * Math.exp(-age * 7) : 0;
    return at([spot[0], spot[1] + hop, spot[2]], index * 0.8, PRESENT_SIZE);
  };
  const velocity = velocityFor(SACK_MOUTH, spot, GRAVITY, FLIGHT);
  const flying = (l: number): Placement => {
    const age = l - launch;
    return {
      ...at(ballistic(SACK_MOUTH, velocity, GRAVITY, age), age * 6 + index, PRESENT_SIZE),
      pitch: age * 7,
    };
  };
  const inSleigh = (l: number) => rest(l - arrive);
  return (time) => {
    const l = time - startOf('giving-back');
    if (time < startOf('giving-back')) return NOWHERE;
    if (l < launch) return NOWHERE;
    if (l < arrive) return flying(l);
    if (l < GIVING_SECONDS) return inSleigh(l);
    // From the next shot on it lies where it landed.
    return rest(9);
  };
}

export const PRESENT_TRACKS: readonly Track<Placement>[] = Array.from(
  { length: PRESENT_COUNT },
  (_, index) => presentTrack(index),
);

export const SLEIGH_TRACK: Track<SleighState> = (time) =>
  time < startOf('giving-back') ? { placement: NOWHERE, broken: false } : SLEIGH_STATE;

/** The sack: full when the shot begins, shaking as each present is pulled out, empty at the end. */
function sackAt(l: number): SackState & { wobble?: number } {
  let left = 0;
  let wobble = 0;
  for (let i = 0; i < PRESENT_COUNT; i += 1) {
    const { launch } = presentTimes(i);
    left += 1 - progress(l, launch - 0.1, launch + 0.25, 'out');
    const since = l - launch;
    if (since > -0.1 && since < 0.7) {
      wobble = Math.max(wobble, Math.sin(since * 26) * 0.12 * Math.exp(-Math.max(0, since) * 5));
    }
  }
  return { placement: at(SACK_SPOT, 0.5), fill: left / PRESENT_COUNT, wobble };
}
export const SACK_SEGMENTS: Segments<SackState & { wobble?: number }> = {
  'giving-back': sackAt,
};

// --- the Grinch ------------------------------------------------------------------------------------------------------------

const LAUNCHES = Array.from({ length: PRESENT_COUNT }, (_, i) => presentTimes(i).launch);
const LAST_ARRIVAL = presentTimes(PRESENT_COUNT - 1).arrive;

/** A smooth 0 … 1 … 0 bump between two moments. */
const bump = (l: number, from: number, to: number): number =>
  Math.sin(Math.PI * progress(l, from, to, 'linear'));

function givingGrinch(l: number): Posed<GrinchPose> {
  let bend = 0;
  let toss = 0;
  for (const launch of LAUNCHES) {
    // He reaches into the sack, then flings the present with his right arm.
    bend = Math.max(bend, bump(l, launch - 0.4, launch + 0.1));
    toss = Math.max(toss, bump(l, launch + 0.02, launch + 0.5));
  }
  // When the last present is home he bows his head to say sorry, then straightens up.
  const sorry =
    progress(l, LAST_ARRIVAL + 0.2, LAST_ARRIVAL + 0.9, 'inOut') *
    (1 - progress(l, LAST_ARRIVAL + 1.4, LAST_ARRIVAL + 1.95, 'inOut'));
  return {
    placement: at(GRINCH_GIVES, GRINCH_GIVES_YAW),
    pose: grinchPose({
      idle: l * 1.5,
      mood: 'smile',
      lean: 0.5 * bend + 0.12 * sorry,
      slump: 0.9 * sorry,
      armLeftX: -0.5 * bend - 0.1 * sorry,
      armRightX: -0.5 * bend - 1.2 * toss - 0.1 * sorry,
      lift: toss * 0.08,
    }),
  };
}

/** Santa and the Grinch watch the sky together, seen from behind, a little right of the sleigh. */
export const WATCHERS = { santa: [7.0, 0, 5.8] as Vec3, grinch: [9.4, 0, 5.4] as Vec3 };
const NORTH = Math.PI;

const BOOMS = cuesOf('lights', 'sfx-firework');

/** How hard the sky is booming at `l`: 0 … 1 for a moment after each firework bursts. */
function boomAt(l: number, delay = 0): number {
  let boom = 0;
  for (const at0 of BOOMS) boom = Math.max(boom, bump(l, at0 + delay - 0.05, at0 + delay + 0.7));
  return boom;
}

function watchingGrinch(l: number): Posed<GrinchPose> {
  const boom = boomAt(l);
  return {
    placement: at(WATCHERS.grinch, NORTH + 0.15),
    pose: grinchPose({
      idle: l * 1.4,
      mood: 'smile',
      slump: -0.55,
      gloat: 0.55 * boom,
      lift: 0.18 * boom,
    }),
  };
}

function watchingSanta(l: number): Posed<SantaPose> {
  const boom = boomAt(l);
  return {
    placement: at(WATCHERS.santa, NORTH - 0.15),
    pose: santaPose({
      idle: l * 1.6,
      mood: 'jolly',
      nod: -0.3,
      look: 0.12,
      // One arm waves up at the sky, the other round the Grinch's back.
      armRight: [-0.2, 2.1 + 0.3 * Math.sin(l * 6) * (0.4 + boom)],
      armLeft: [-0.1, 0.1],
      lift: 0.12 * boom,
    }),
  };
}

// --- the tableau -----------------------------------------------------------------------------------------------------------

/** The row of ten before the tree, with the gap in the middle where Santa and the Grinch stand. */
const ROW = { gap: 3.5, spacing: 1.85, z: 5.4, centre: -0.5 };

/** Where reindeer `index` (0 … 9) stands in the final tableau, and which way it faces (the camera, fanned a little). */
export function rowSlot(index: number): { position: Vec3; yaw: number } {
  const left = index < TEAM_COUNT / 2;
  const nth = left ? TEAM_COUNT / 2 - 1 - index : index - TEAM_COUNT / 2;
  const x = ROW.centre + (left ? -1 : 1) * (ROW.gap / 2 + 0.5 + nth * ROW.spacing);
  const across = (x - ROW.centre) / (ROW.gap / 2 + 0.5 + 4 * ROW.spacing);
  return {
    position: [x, 0, ROW.z + 0.7 * across * across],
    yaw: -Math.PI / 2 + 0.22 * across,
  };
}

export const TABLEAU = { santa: [-1.8, 0, 6.6] as Vec3, grinch: [0.8, 0, 6.4] as Vec3 };
const WAVE_AT = 5.5;

function tableauSanta(l: number): Posed<SantaPose> {
  const cheer = progress(l, WAVE_AT - 0.2, WAVE_AT + 0.5, 'out');
  const wave = Math.sin(l * 6.5);
  return {
    placement: at(TABLEAU.santa, 0.12),
    pose: santaPose({
      idle: l * 1.6,
      mood: 'jolly',
      armLeft: [-0.2, -(0.9 + 1.2 * cheer + 0.25 * Math.sin(l * 6 + 1))],
      armRight: [-0.2, 1.0 + 1.1 * cheer + 0.3 * wave],
      lift: cheer * Math.max(0, Math.sin(l * 5.2)) * 0.35,
    }),
  };
}

function tableauGrinch(l: number): Posed<GrinchPose> {
  const cheer = progress(l, WAVE_AT - 0.2, WAVE_AT + 0.5, 'out');
  return {
    placement: at(TABLEAU.grinch, -0.12),
    pose: grinchPose({
      idle: l * 1.5,
      mood: 'smile',
      gloat: 0.5 + 0.2 * Math.sin(l * 2.2) + 0.3 * cheer,
      lift: cheer * Math.max(0, Math.sin(l * 5.2 + 0.7)) * 0.45,
    }),
  };
}

export const VILLAGE_SANTA: Segments<Posed<SantaPose>> = {
  'giving-back': (l) => ({
    placement: at(SANTA_BEHIND, 0.1),
    pose: santaPose({
      idle: l * 1.6,
      mood: 'jolly',
      look: -0.5,
      nod: 0.05,
      armLeft: [-1.0, 0.25 - 0.4 * Math.max(0, Math.sin(l * 9))],
      armRight: [-1.0, -0.25 + 0.4 * Math.max(0, Math.sin(l * 9))],
      lift: landingHop(l),
    }),
  }),
  lights: watchingSanta,
  'merry-christmas': tableauSanta,
};

/** Santa hops with delight each time a present lands. */
function landingHop(l: number): number {
  let hop = 0;
  for (let i = 0; i < PRESENT_COUNT; i += 1) {
    const age = l - presentTimes(i).arrive;
    if (age > 0 && age < 0.5)
      hop = Math.max(hop, Math.abs(Math.sin(age * 12)) * 0.1 * Math.exp(-age * 4));
  }
  return hop;
}

export const VILLAGE_GRINCH: Segments<Posed<GrinchPose>> = {
  'giving-back': givingGrinch,
  lights: watchingGrinch,
  'merry-christmas': tableauGrinch,
};

// --- the reindeer ----------------------------------------------------------------------------------------------------------

/** The team in harness, in five pairs ahead of the sleigh: team 1 and 2 lead. */
export function trainSlot(index: number): { position: Vec3; yaw: number } {
  const pair = 4 - Math.floor(index / 2);
  const side = index % 2 === 0 ? -1 : 1;
  return {
    position: [
      SLEIGH_SPOT[0] + 1.95 * SLEIGH_SCALE + 1.35 + pair * 2.15,
      0,
      SLEIGH_SPOT[2] + side * 0.85,
    ],
    yaw: 0,
  };
}

export function villageDeer(index: number): Segments<Posed<ReindeerPose>> {
  const harness = trainSlot(index);
  const row = rowSlot(index);
  return {
    'giving-back': (l) => ({
      placement: at(harness.position, harness.yaw),
      pose: standing({
        idle: l * 1.8 + index,
        head: 0.1,
        // Each present that lands gets a pleased little stamp of the hoof.
        lift: 0,
        cheer: 0.25 * Math.max(0, Math.sin(l * 4 + index)) * progress(l, 6, 7, 'inOut'),
      }),
    }),
    lights: (l) => {
      const boom = boomAt(l, index * 0.03);
      return {
        placement: at(harness.position, harness.yaw),
        pose: standing({
          idle: l * 1.8 + index,
          head: 0.65,
          cheer: 0.55 * boom,
          lift: 0.12 * boom,
        }),
      };
    },
    'merry-christmas': (l) => {
      const mine = progress(l, WAVE_AT + index * 0.13, WAVE_AT + 0.9 + index * 0.13, 'out');
      const hop = Math.max(0, Math.sin((l - WAVE_AT - index * 0.13) * 6.2)) * mine;
      return {
        placement: at(row.position, row.yaw),
        pose: standing({
          idle: l * 1.8 + index,
          head: 0.25 + 0.3 * mine,
          cheer: 0.6 * mine + 0.25 * progress(l, 0.4, 1.4, 'out') * (1 - mine),
          lift: hop * 0.55,
          squash: 1 - 0.05 * mine * Math.max(0, -Math.sin((l - WAVE_AT) * 6.2)),
        }),
      };
    },
  };
}

// --- the lights, the sky ----------------------------------------------------------------------------------------------------

const HOUSE_COUNT = 7;
const OFF: readonly number[] = Array.from({ length: HOUSE_COUNT }, () => 0);
const ON: readonly number[] = Array.from({ length: HOUSE_COUNT }, () => 1);
/** The houses in the order the lights come on: left to right, in three waves, each with the village's first bell run. */
export const LIGHT_WAVES: readonly (readonly number[])[] = [
  [5, 0, 1],
  [2, 3],
  [4, 6],
];
export const LIGHT_CUES = cuesOf('lights', 'sfx-lights');

export const VILLAGE_LIT: Segments<readonly number[]> = {
  lights: (l) =>
    Array.from({ length: HOUSE_COUNT }, (_, house) => {
      const wave = LIGHT_WAVES.findIndex((houses) => houses.includes(house));
      const order = (LIGHT_WAVES[wave] ?? []).indexOf(house);
      const start = (LIGHT_CUES[wave] ?? 0) + order * 0.14;
      return progress(l, start, start + 0.35, 'out');
    }),
  'merry-christmas': () => ON,
};
export const LIT_FALLBACK = OFF;

/** The fireworks: each leaves the ground a rise before its boom is heard. */
const BURST_PLACES: readonly { x: number; y: number; z: number; color: string }[] = [
  { x: -9, y: 15, z: -17, color: '#ffd23f' },
  { x: 7, y: 17.5, z: -20, color: '#ff4d6d' },
  { x: -1.5, y: 13.5, z: -16, color: '#4cc9f0' },
  { x: 12.5, y: 15, z: -15, color: '#7bd957' },
  { x: -14, y: 16.5, z: -21, color: '#d9a5ff' },
];
const FIRST_PLACE = { x: 0, y: 15, z: -18, color: '#ffd23f' };
export const BURSTS: readonly Burst[] = BOOMS.map((boom, index) => {
  const place = BURST_PLACES[index % BURST_PLACES.length] ?? FIRST_PLACE;
  return {
    ...place,
    start: startOf('lights') + boom - RISE_SECONDS,
    seed: 31 + index * 7,
  };
});
export const FIREWORKS_END = Math.max(...BURSTS.map(burstEndsAt));

/** The northern lights fade in over the first seconds of the lights shot and stay. */
export const AURORA: Segments<number> = {
  lights: (l) => progress(l, 0.8, 4.6, 'inOut'),
  'merry-christmas': () => 1,
};

/** How many seconds the confetti has been falling: it starts with the first confetti cue of the last shot. */
export function confettiAge(time: number): number {
  const first = cuesOf('merry-christmas', 'sfx-confetti')[0] ?? 0.6;
  return time - startOf('merry-christmas') - first;
}

// --- the cameras -----------------------------------------------------------------------------------------------------------

const givingPosition = vec3Track([k3(0, 3.6, 3.5, 12.4), k3(9, 4.6, 3.0, 11)], 'inOut');
const givingTarget = vec3Track([k3(0, 3.0, 1.7, 1.6), k3(9, 3.9, 1.9, 1.0)], 'inOut');
const givingFov = numberTrack([k(0, 62), k(9, 56)], 'inOut');
function givingCamera(l: number): CameraState {
  return { position: givingPosition(l), target: givingTarget(l), hfov: givingFov(l) };
}

const lightsPosition = vec3Track([k3(0, 2.0, 6.0, 28), k3(12, 3.6, 7.4, 25)], 'inOut');
const lightsTarget = vec3Track([k3(0, 2.0, 5.2, -4), k3(12, 2.4, 6.6, -4)], 'inOut');
const lightsFov = numberTrack([k(0, 70), k(12, 66)], 'inOut');
function lightsCamera(l: number): CameraState {
  return { position: lightsPosition(l), target: lightsTarget(l), hfov: lightsFov(l) };
}

const tableauPosition = vec3Track([k3(0, -0.5, 3.6, 21.5), k3(12, -0.5, 3.0, 25)], 'inOut');
const tableauTarget = vec3Track([k3(0, -0.5, 2.4, 3), k3(12, -0.5, 3.0, 3)], 'inOut');
const tableauFov = numberTrack([k(0, 68), k(12, 70)], 'inOut');
function tableauCamera(l: number): CameraState {
  return { position: tableauPosition(l), target: tableauTarget(l), hfov: tableauFov(l) };
}

export const VILLAGE_CAMERAS: Segments<CameraState> = {
  'giving-back': givingCamera,
  lights: lightsCamera,
  'merry-christmas': tableauCamera,
};

const upFrom = (feet: Vec3, up: number): Vec3 => [feet[0], feet[1] + up, feet[2]];
const HOUSE_CENTRES: readonly Vec3[] = [
  [-12.5, 2.4, -3.5],
  [-7.2, 2.4, -8.2],
  [-0.5, 2.8, -11.4],
  [6.3, 2.4, -8.6],
  [11.6, 2.4, -3.2],
  [-17.5, 2.4, -10],
  [16.5, 2.4, -10.5],
];

export const VILLAGE_SUBJECTS: Segments<readonly Vec3[]> = {
  'giving-back': () => [
    upFrom(GRINCH_GIVES, GRINCH_RIG.topY),
    SACK_MOUTH,
    upFrom(SLEIGH_SPOT, 1.6),
    upFrom(SANTA_BEHIND, SANTA_RIG.topY),
  ],
  lights: () => [
    ...HOUSE_CENTRES,
    upFrom(TREE_SPOT, 6),
    upFrom(WATCHERS.santa, SANTA_RIG.topY),
    upFrom(WATCHERS.grinch, GRINCH_RIG.topY),
  ],
  'merry-christmas': () => [
    ...Array.from({ length: TEAM_COUNT }, (_, i) => upFrom(rowSlot(i).position, REINDEER_RIG.topY)),
    upFrom(TABLEAU.santa, SANTA_RIG.topY),
    upFrom(TABLEAU.grinch, GRINCH_RIG.topY),
  ],
};

export const VILLAGE_DIM: Segments<number> = {
  'giving-back': (l) => 0.14 - 0.04 * progress(l, 0, 9, 'linear'),
  lights: (l) => 0.1 * (1 - progress(l, 0.4, 3.6, 'inOut')),
  'merry-christmas': () => 0,
};
