import { bodyHeight, type ReindeerPose } from './pose';

/**
 * How a block character (game 2) moves for a pose: the SAME pose numbers as a reindeer's (`pose.ts`), read for two legs and
 * two arms. Pure, so the motion is checked without a GPU.
 *
 *  - running (`stride`, `gallop`): legs and arms swing in opposite pairs, the body leans into the run and hops;
 *  - cheering (`cheer`): both arms up in a V, leaning back a little;
 *  - standing (`idle`): breathing, a slow sway of the arms;
 *  - `lift` (jumps, throws), `head` (looking up or down) and `squash` work as for a reindeer.
 */
export interface LimbMove {
  /** Rotation about z: forward (+) and back (−) swing. */
  swing: number;
  /** Rotation about x: raised out to the side. Negative raises the right limb, positive the left. */
  raise: number;
}

export interface BuddyTransform {
  bodyY: number;
  /** Rotation about z: negative leans forward (towards +x). */
  bodyLean: number;
  bodyScale: readonly [number, number, number];
  headTilt: number;
  armLeft: LimbMove;
  armRight: LimbMove;
  legLeft: LimbMove;
  legRight: LimbMove;
  /** The shadow shrinks as the character leaves the ground. */
  shadow: number;
}

/** A block character hops higher than a reindeer gallops: it has two short legs. */
const HOP = 0.06;

export function buddyTransform(pose: ReindeerPose): BuddyTransform {
  const swing = Math.sin(pose.stride) * 0.85 * pose.gallop;
  const sway = (1 - pose.gallop) * 0.06 * Math.sin(pose.idle * 0.8);
  const cheer = pose.cheer;
  // The arms come up in a V: straight up is π about x, a V is a little less.
  const up = cheer * 2.55;
  const stretch = 1 / Math.sqrt(pose.squash);
  return {
    bodyY: bodyHeight(pose) + pose.gallop * HOP * Math.abs(Math.sin(pose.stride)),
    bodyLean: -pose.gallop * 0.14 + cheer * 0.08,
    bodyScale: [stretch, pose.squash, stretch],
    headTilt:
      pose.head * 0.3 +
      pose.gallop * 0.06 * Math.sin(pose.stride * 2) +
      (1 - pose.gallop) * 0.04 * Math.sin(pose.idle * 0.7) +
      cheer * 0.15,
    armLeft: { swing: -swing * (1 - cheer) + sway, raise: up },
    armRight: { swing: swing * (1 - cheer) - sway, raise: -up },
    legLeft: { swing, raise: 0 },
    legRight: { swing: -swing, raise: 0 },
    shadow: Math.max(0.5, 1 - pose.lift * 0.45),
  };
}
