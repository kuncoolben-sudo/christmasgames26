import type { Vec3 } from '../core/geometry';
import { GLOOMY_RIG, type CloudBlock, type GloomyMood } from './gloomy-geometry';

/**
 * What Gloomy is doing, as plain numbers: a scene computes them every frame (from the battle's timeline, or a film's) and
 * hands them to `GloomyHandle.apply`. Everything here is a pure function of the pose, so a still picture or a film scrubbed
 * backwards shows exactly the right blocks; the helpers are unit-tested.
 */
export interface GloomyPose {
  /** Seconds: the slow bob and the rain. */
  time: number;
  /** 0 … 1: recoiling from a firework (squashed, pushed back). */
  hit: number;
  /** 0 … 1: sunk to the ground and tipped over, beaten. */
  down: number;
  mood: GloomyMood;
  /** The share (0 … 1) of the blocks that can be knocked off that are still on him: his strength. */
  kept: number;
  /**
   * The share before the last knock. The blocks between `kept` and `keptBefore` are flying off, `knock` (0 … 1) of the way;
   * blocks lost before that are gone.
   */
  keptBefore: number;
  knock: number;
  /** 0 … 1: how hard it rains under him. */
  rain: number;
  /** 0 … 1: grey → pale and bright, the moment he turns into a rainbow. */
  bright: number;
  /** 0 … 1: his blocks take the colours of the rainbow, in bands from the top (red) to the bottom (violet). */
  rainbow: number;
  /** Swollen (> 1, full of fireworks) or shrunk (< 1). */
  puff: number;
}

export const GLOOMY_IDLE: Readonly<GloomyPose> = {
  time: 0,
  hit: 0,
  down: 0,
  mood: 'grumpy',
  kept: 1,
  keptBefore: 1,
  knock: 1,
  rain: 1,
  bright: 0,
  rainbow: 0,
  puff: 1,
};

export function gloomyPose(overrides: Partial<GloomyPose> = {}): GloomyPose {
  return { ...GLOOMY_IDLE, ...overrides };
}

/** The rainbow's colours, from its outside (the top of Gloomy) to its inside (his bottom). */
export const RAINBOW_COLORS = [
  '#ff4d5e',
  '#ff9f1c',
  '#ffe14d',
  '#4fd16b',
  '#3fc4f0',
  '#4f6dff',
  '#a259ff',
] as const;

/**
 * The rainbow colour of a block at height `y` in the cloud (its own space): red at the top of the highest puff, violet at
 * the bottom, in seven bands.
 */
export function rainbowColor(y: number): string {
  const span = GLOOMY_RIG.top - GLOOMY_RIG.bottom;
  const u = Math.min(1, Math.max(0, (GLOOMY_RIG.top - y) / span));
  const band = Math.min(RAINBOW_COLORS.length - 1, Math.floor(u * RAINBOW_COLORS.length));
  return RAINBOW_COLORS[band] ?? RAINBOW_COLORS[0];
}

/** How the whole cloud is placed for a pose, in his own space (the root stands on the ground below him). */
export interface GloomyTransform {
  /** Where the middle of the cloud is. */
  center: Vec3;
  /** Rotation about z (tipping over) and x (leaning back from a hit). */
  tiltZ: number;
  tiltX: number;
  scale: readonly [number, number, number];
}

const ease = (u: number) => u * u * (3 - 2 * u);
/** Where the middle of his core rests once he has sunk to the ground. */
const RESTING_Y = 0.75;

export function gloomyTransform(pose: GloomyPose): GloomyTransform {
  const down = ease(Math.min(1, Math.max(0, pose.down)));
  const floating = 1 - down;
  const bob = Math.sin(pose.time * 1.6) * 0.12 * floating;
  const squash = 1 - pose.hit * 0.16;
  const stretch = 1 + pose.hit * 0.08;
  return {
    center: [0, GLOOMY_RIG.floatY + (RESTING_Y - GLOOMY_RIG.floatY) * down + bob, -pose.hit * 0.45],
    tiltZ: down * 0.42 + Math.sin(pose.time * 0.9) * 0.03 * floating,
    tiltX: -pose.hit * 0.2,
    scale: [pose.puff * stretch, pose.puff * squash, pose.puff * stretch],
  };
}

/** How many blocks of a cloud of `total` blocks can be knocked off (all but the core). */
export function removableCount(blocks: readonly CloudBlock[]): number {
  return blocks.filter((block) => !block.core).length;
}

export type BlockState = { kind: 'on' } | { kind: 'flying'; progress: number } | { kind: 'gone' };

/**
 * Whether block `rank` (its place in the knock-off order, 0 = first to go) is on him, flying off or gone. The removable
 * blocks come first in the order; the core never goes.
 */
export function blockState(rank: number, removable: number, pose: GloomyPose): BlockState {
  if (rank >= removable) return { kind: 'on' };
  const lostNow = removable - Math.round(removable * clamp01(pose.kept));
  const lostBefore =
    removable - Math.round(removable * clamp01(Math.max(pose.kept, pose.keptBefore)));
  if (rank >= lostNow) return { kind: 'on' };
  if (rank >= lostBefore && pose.knock < 1)
    return { kind: 'flying', progress: Math.max(0, pose.knock) };
  return { kind: 'gone' };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Where a block knocked off is, `progress` (0 … 1) of the way through its fall: thrown outwards from the middle of the cloud
 * and up a little, then pulled down, spinning and shrinking to nothing.
 */
export function flyingBlock(
  home: Vec3,
  progress: number,
): { position: Vec3; spin: number; scale: number } {
  const length = Math.hypot(home[0], home[1], home[2]) || 1;
  const out: Vec3 = [home[0] / length, home[1] / length, home[2] / length];
  const u = clamp01(progress);
  const push = 2.2 * u;
  return {
    position: [
      home[0] + out[0] * push,
      home[1] + out[1] * push + 1.6 * u - 4.2 * u * u,
      home[2] + out[2] * push + 0.6 * u,
    ],
    spin: u * 7,
    scale: 1 - u,
  };
}

/** The share of his removable blocks his strength leaves on him. */
export function keptForHp(hp: number, maxHp: number): number {
  return maxHp <= 0 ? 0 : clamp01(hp / maxHp);
}

/** How many raindrops fall under him at most, and how fast. */
export const RAIN_DROPS = 26;
const RAIN_SPEED = 0.95;

/**
 * Where raindrop `index` is at a moment, under a cloud whose middle is at `centerY` above the ground: drops fall from the
 * bottom of the cloud to the ground and start again, each at its own time and place (`spot`, −1 … 1 across and deep).
 * `null` when the drop is not falling (the rain is lighter than this drop's place in line).
 */
export function raindrop(
  index: number,
  spot: readonly [number, number],
  pose: GloomyPose,
  centerY: number,
  width: number,
): Vec3 | null {
  if (index >= Math.round(RAIN_DROPS * clamp01(pose.rain))) return null;
  const phase = (pose.time * RAIN_SPEED + index * 0.618) % 1;
  const top = centerY + GLOOMY_RIG.bottom * 0.8;
  return [spot[0] * width, top - phase * top, spot[1] * 0.6];
}
