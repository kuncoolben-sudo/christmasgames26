import { keptForHp } from '../characters/gloomy-pose';
import type { Vec3 } from '../core/geometry';
import type { BattlePlan } from './battle';

/** How long the blocks a firework knocks off take to fly away. */
export const KNOCK_SECONDS = 0.6;

/**
 * Which of Gloomy's blocks are on him, and which are flying off, `t` seconds after a reveal (game 2's boss): a pure function
 * of the published round, like the rest of the battle, so the same round always plays the same way.
 *
 * Each blow takes his strength from `hpBefore` to `hpAfter`; the blocks that strength held fly off from the moment the
 * firework lands. Blows land faster than the blocks fall, so the blocks of all the blows still in the air fly together.
 */
export function gloomyKnock(
  plan: BattlePlan | null,
  t: number,
  hp: number,
  maxHp: number,
): { kept: number; keptBefore: number; knock: number } {
  if (!plan) {
    const kept = keptForHp(hp, maxHp);
    return { kept, keptBefore: kept, knock: 1 };
  }
  const landed = plan.hits.filter((hit) => t >= hit.impactAt);
  const last = landed[landed.length - 1];
  if (!last) {
    const kept = keptForHp(plan.hpStart, plan.maxHp);
    return { kept, keptBefore: kept, knock: 1 };
  }
  const flying = landed.find((hit) => t - hit.impactAt < KNOCK_SECONDS) ?? last;
  return {
    kept: keptForHp(last.hpAfter, plan.maxHp),
    keptBefore: keptForHp(flying.hpBefore, plan.maxHp),
    knock: Math.min(1, (t - flying.impactAt) / KNOCK_SECONDS),
  };
}

/** How long the cubes of a firework's burst fly. */
export const SPARK_SECONDS = 0.75;

const unit = (x: number, y: number, z: number): Vec3 => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};

/** The eight ways a burst throws its cubes: out to the sides, up and down, all a little towards the class (never into him). */
export const SPARK_DIRECTIONS: readonly Vec3[] = [
  unit(1, 0, 0.45),
  unit(-1, 0, 0.45),
  unit(0, 1, 0.45),
  unit(0, -1, 0.45),
  unit(0.7, 0.7, 0.6),
  unit(-0.7, 0.7, 0.6),
  unit(0.7, -0.7, 0.6),
  unit(-0.7, -0.7, 0.6),
];

/**
 * One cube of a firework's burst, `since` seconds after the firework landed at `at`: where it is and how big (it flies out
 * fast, slows, drops a little and shrinks away). `null` before the firework lands and once the cube is gone.
 */
export function sparkAt(
  at: Vec3,
  direction: Vec3,
  since: number,
): { position: Vec3; size: number } | null {
  if (since < 0 || since >= SPARK_SECONDS) return null;
  const u = since / SPARK_SECONDS;
  const out = 0.25 + 1.6 * (1 - (1 - u) * (1 - u));
  return {
    position: [
      at[0] + direction[0] * out,
      at[1] + direction[1] * out - 0.7 * u * u,
      at[2] + direction[2] * out,
    ],
    size: 0.22 * (1 - u),
  };
}
