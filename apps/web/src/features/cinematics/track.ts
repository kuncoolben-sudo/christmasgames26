/**
 * Keyframe tracks: a value that changes over time, as a pure function of time.
 *
 * The opening and the ending are told by evaluating tracks at the film's clock, never by stepping through animation state.
 * That is what makes them pausable (hold the clock), skippable (leave the scene), shown as stills for reduced motion
 * (evaluate at one moment) and testable without a GPU (call the function).
 */

export type Vec3 = readonly [number, number, number];

/** How a segment between two keys eases: `in` starts slowly, `out` ends slowly, `inOut` does both. */
export type Easing = 'linear' | 'in' | 'out' | 'inOut' | 'back' | 'bounce';

const clamp01 = (u: number) => Math.min(1, Math.max(0, u));

export const EASINGS: Readonly<Record<Easing, (u: number) => number>> = {
  linear: (u) => u,
  in: (u) => u * u * u,
  out: (u) => 1 - (1 - u) ** 3,
  inOut: (u) => u * u * (3 - 2 * u),
  // Overshoots a little, then settles: a pop of surprise or a thing landing.
  back: (u) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2;
  },
  // Falls and rebounds three times, like a dropped present.
  bounce: (u) => {
    const n = 7.5625;
    const d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) return n * (u - 1.5 / d) ** 2 + 0.75;
    if (u < 2.5 / d) return n * (u - 2.25 / d) ** 2 + 0.9375;
    return n * (u - 2.625 / d) ** 2 + 0.984375;
  },
};

export function ease(kind: Easing, u: number): number {
  return EASINGS[kind](clamp01(u));
}

/** One key: at time `at` the value is `value`. `ease` shapes the segment that LEAVES this key. */
export interface Key<T> {
  readonly at: number;
  readonly value: T;
  readonly ease?: Easing;
}

export type Track<T> = (time: number) => T;

function validate<T>(keys: readonly Key<T>[]): void {
  if (keys.length === 0) throw new Error('A track needs at least one key');
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!key || !Number.isFinite(key.at)) throw new Error(`Key ${i} has no valid time`);
    const before = keys[i - 1];
    if (before && key.at <= before.at) {
      throw new Error(`Keys must be in increasing time order (key ${i} at ${key.at})`);
    }
  }
}

/** Finds the two keys around `time` and how far between them it is (0 … 1, already eased). */
function between<T>(
  keys: readonly Key<T>[],
  time: number,
  fallback: Easing,
): { from: Key<T>; to: Key<T>; u: number } {
  const first = keys[0] as Key<T>;
  const last = keys[keys.length - 1] as Key<T>;
  if (time <= first.at) return { from: first, to: first, u: 0 };
  if (time >= last.at) return { from: last, to: last, u: 0 };
  let index = 0;
  while (index < keys.length - 2 && (keys[index + 1] as Key<T>).at <= time) index += 1;
  const from = keys[index] as Key<T>;
  const to = keys[index + 1] as Key<T>;
  const u = (time - from.at) / (to.at - from.at);
  return { from, to, u: ease(from.ease ?? fallback, u) };
}

/** A number over time. Before the first key it holds the first value, after the last it holds the last. */
export function numberTrack(
  keys: readonly Key<number>[],
  fallback: Easing = 'inOut',
): Track<number> {
  validate(keys);
  return (time) => {
    const { from, to, u } = between(keys, time, fallback);
    return from.value + (to.value - from.value) * u;
  };
}

/** A point in space over time (the camera, an actor's place). */
export function vec3Track(keys: readonly Key<Vec3>[], fallback: Easing = 'inOut'): Track<Vec3> {
  validate(keys);
  return (time) => {
    const { from, to, u } = between(keys, time, fallback);
    return [
      from.value[0] + (to.value[0] - from.value[0]) * u,
      from.value[1] + (to.value[1] - from.value[1]) * u,
      from.value[2] + (to.value[2] - from.value[2]) * u,
    ];
  };
}

/** Shorthands that keep a film's keyframe lists readable. */
export const k = (at: number, value: number, easing?: Easing): Key<number> => ({
  at,
  value,
  ...(easing ? { ease: easing } : {}),
});
export const k3 = (at: number, x: number, y: number, z: number, easing?: Easing): Key<Vec3> => ({
  at,
  value: [x, y, z],
  ...(easing ? { ease: easing } : {}),
});

/** 0 before `from`, 1 after `to`, eased in between: "how far along is this thing". */
export function progress(time: number, from: number, to: number, easing: Easing = 'inOut'): number {
  if (to <= from) return time >= to ? 1 : 0;
  return ease(easing, (time - from) / (to - from));
}

/** Where a moment falls inside a window: 0 … 1 across `[start, end]`, clamped, not eased. */
export function within(time: number, start: number, end: number): number {
  return progress(time, start, end, 'linear');
}
