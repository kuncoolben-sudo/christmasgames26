import { BUDDY_RIG } from './block-buddy-geometry';
import { buddyTransform, type BuddyTransform } from './buddy-pose';
import type { ReindeerPose } from './pose';

/**
 * What Grandpa Tock is doing: the same pose numbers as a team's block character (`pose.ts`, read by `buddyTransform`), and
 * two moves of his own that the films need. Pure, so the films are checked without a GPU.
 */
export interface TockPose {
  body: ReindeerPose;
  /** 0 … 1: his right arm brings the pocket watch up in front of him and he looks down at it. */
  watch: number;
  /** 0 … 1: his left arm waves high over his head, calling for help. */
  wave: number;
  /** 0 … 1: his left arm reaches out in front of him, giving something (Gloomy's party hat). */
  offer?: number;
  /** Seconds: the beat of the wave. */
  time: number;
}

const SHOULDER_Y = BUDDY_RIG.shoulderY;
const SHOULDER_Z = BUDDY_RIG.shoulderZ;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, u: number) => from + (to - from) * u;

/** The arm angles of the watch, held up in front of his chest (forward, a little inwards). */
const WATCH_ARM = { swing: 1.55, raise: -0.3 };
/** The left arm held out in front, giving. */
const OFFER_ARM = { swing: 1.35, raise: 0.12 };
/** How high the waving arm goes (about x, raised to his left) and how wide it waves. */
const WAVE_UP = 2.7;
const WAVE_SWAY = 0.38;
const WAVE_SPEED = 8.5;

export function tockTransform(pose: TockPose): BuddyTransform {
  const move = buddyTransform(pose.body);
  const watch = clamp01(pose.watch);
  const wave = clamp01(pose.wave);
  const offer = clamp01(pose.offer ?? 0);
  const sway = Math.sin(pose.time * WAVE_SPEED);
  const leftSwing = mix(move.armLeft.swing, OFFER_ARM.swing, offer);
  const leftRaise = mix(move.armLeft.raise, OFFER_ARM.raise, offer);
  return {
    ...move,
    headTilt: move.headTilt - 0.28 * watch,
    armRight: {
      swing: mix(move.armRight.swing, WATCH_ARM.swing, watch),
      raise: mix(move.armRight.raise, WATCH_ARM.raise, watch),
    },
    armLeft: {
      swing: mix(leftSwing, 0.15 * sway, wave),
      raise: mix(leftRaise, WAVE_UP + WAVE_SWAY * sway, wave),
    },
  };
}

/**
 * Where his left hand is in his own space (x ahead, y up, z to his right), for a pose: what he carries in it goes there.
 * The arm hangs from the shoulder; the hand is this far down it.
 */
export const HAND_REACH = 0.55;

export function tockLeftHand(pose: TockPose): readonly [number, number, number] {
  const move = tockTransform(pose);
  const { swing, raise } = move.armLeft;
  // The arm points down (−y) and turns about z (swing, forward) then about x (raise, out to his left, −z).
  const down = -Math.cos(swing);
  const ahead = Math.sin(swing);
  return [
    ahead * HAND_REACH,
    move.bodyY + SHOULDER_Y + down * Math.cos(raise) * HAND_REACH,
    -SHOULDER_Z + down * Math.sin(raise) * HAND_REACH,
  ];
}
