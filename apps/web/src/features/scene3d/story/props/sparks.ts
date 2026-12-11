import { seeded } from '../../scenery/random';
import type { Track, Vec3 } from '../../../cinematics/track';

/**
 * Sparks as plain maths: every spark's place and brightness is a pure function of the film's time, so fireworks and
 * sparkle trails are tested without a GPU and a still picture (reduced motion, the story preview) can show any moment.
 */

export interface SparkState {
  x: number;
  y: number;
  z: number;
  /** 0 (not there) … 1 (full brightness). The colour is multiplied by it, so a dark spark is an invisible one. */
  light: number;
}

export const newSpark = (): SparkState => ({ x: 0, y: 0, z: 0, light: 0 });

/** A firework: a rocket climbs to `y`, bursts, and the sparks fall away. */
export interface Burst {
  x: number;
  y: number;
  z: number;
  /** When the rocket leaves the ground, in seconds of film. It bursts `RISE_SECONDS` later (the sound's whistle is that long). */
  start: number;
  color: string;
  seed: number;
}

export const RISE_SECONDS = 0.65;
export const SPARKS_PER_BURST = 64;
export const BURST_LIFE = 1.9;
/** The rocket plus the sparks of its burst. */
export const BURST_POINTS = SPARKS_PER_BURST;

const GRAVITY = 2.6;
const DRAG = 2.2;

const directions = new Map<number, Float32Array>();
/** The same burst always throws its sparks the same way: a unit vector and a speed for each. */
function throwsOf(seed: number): Float32Array {
  let table = directions.get(seed);
  if (!table) {
    const random = seeded(seed);
    table = new Float32Array(SPARKS_PER_BURST * 4);
    for (let i = 0; i < SPARKS_PER_BURST; i += 1) {
      // A random point on a sphere.
      const z = random() * 2 - 1;
      const angle = random() * Math.PI * 2;
      const ring = Math.sqrt(1 - z * z);
      table[i * 4] = ring * Math.cos(angle);
      table[i * 4 + 1] = z;
      table[i * 4 + 2] = ring * Math.sin(angle);
      table[i * 4 + 3] = 7 + random() * 5.5;
    }
    directions.set(seed, table);
  }
  return table;
}

/** Spark number `index` of a burst at `time`. Spark 0 is the rocket. Writes into `out` and returns it. */
export function burstSpark(burst: Burst, index: number, time: number, out: SparkState): SparkState {
  const burstAt = burst.start + RISE_SECONDS;
  out.light = 0;
  if (index === 0) {
    const u = (time - burst.start) / RISE_SECONDS;
    if (u < 0 || u > 1) return out;
    const climb = 1 - (1 - u) ** 2;
    out.x = burst.x + Math.sin(u * 22) * 0.06;
    out.y = burst.y * climb;
    out.z = burst.z;
    out.light = 1;
    return out;
  }
  const age = time - burstAt;
  if (age < 0 || age > BURST_LIFE) return out;
  const table = throwsOf(burst.seed);
  const slot = (index % SPARKS_PER_BURST) * 4;
  const speed = table[slot + 3] ?? 4;
  // Thrown outwards, slowed by the air, pulled down by gravity.
  const travelled = (1 - Math.exp(-DRAG * age)) / DRAG;
  out.x = burst.x + (table[slot] ?? 0) * speed * travelled;
  out.y = burst.y + (table[slot + 1] ?? 0) * speed * travelled - 0.5 * GRAVITY * age * age;
  out.z = burst.z + (table[slot + 2] ?? 0) * speed * travelled;
  const fade = (1 - age / BURST_LIFE) ** 1.3;
  // A flash at the moment of the burst, then a twinkle.
  const flash = age < 0.12 ? 1 : 0.72 + 0.28 * Math.sin(age * 37 + index * 1.7);
  out.light = Math.max(0, fade * flash);
  return out;
}

/** When a burst is over and nothing of it is left. */
export function burstEndsAt(burst: Burst): number {
  return burst.start + RISE_SECONDS + BURST_LIFE;
}

/** A trail of sparkles behind a moving thing: spark `index` of `count` is where the thing was a moment ago, a little astray. */
export function trailSpark(
  path: Track<Vec3>,
  index: number,
  count: number,
  time: number,
  active: boolean,
  out: SparkState,
): SparkState {
  const random = seeded(7000 + index);
  const delay = 0.04 + (index / count) * 1.1;
  const where = path(time - delay);
  const drift = 0.25 + (index / count) * 0.9;
  out.x = where[0] + (random() - 0.5) * drift;
  out.y = where[1] - 0.1 + (random() - 0.5) * drift - (index / count) * 0.6;
  out.z = where[2] + (random() - 0.5) * drift;
  const twinkle = 0.65 + 0.35 * Math.sin(time * 9 + index * 2.3);
  out.light = active ? (1 - index / count) ** 1.5 * twinkle : 0;
  return out;
}

/** A puff of snow thrown up where something lands: it flies out, slows and settles. */
export function puffSpark(
  origin: Vec3,
  index: number,
  count: number,
  age: number,
  out: SparkState,
): SparkState {
  const random = seeded(9100 + index);
  out.light = 0;
  if (age < 0 || age > 1.6) return out;
  const angle = (index / count) * Math.PI * 2 + random();
  const speed = 1.2 + random() * 3.2;
  const travelled = (1 - Math.exp(-3 * age)) / 3;
  out.x = origin[0] + Math.cos(angle) * speed * travelled;
  out.z = origin[2] + Math.sin(angle) * speed * travelled * 0.7;
  out.y = origin[1] + 0.2 + random() * 1.4 * Math.sin(Math.min(1, age / 0.9) * Math.PI);
  out.light = (1 - age / 1.6) ** 1.2;
  return out;
}

/**
 * Glitter that drifts up and out of a point, for as long as `window` lasts: the twinkle round a swelling heart. Every spark
 * lives a second or two, fading in and out, and starts over somewhere else round the point; `spread` is how far it may stray
 * (the heart grows, so the glitter widens with it).
 */
export function glitterSpark(
  centre: Vec3,
  spread: number,
  index: number,
  time: number,
  window: { from: number; to: number },
  out: SparkState,
): SparkState {
  out.light = 0;
  if (time < window.from || time > window.to) return out;
  const random = seeded(6100 + index);
  const life = 1.2 + random() * 1.1;
  const cycle = (time - window.from + random() * life) / life;
  const round = Math.floor(cycle);
  const u = cycle - round;
  // Each trip round the cycle starts somewhere else: the seed changes with the lap.
  const lap = seeded(6100 + index * 31 + round * 7);
  const angle = lap() * Math.PI * 2;
  const radius = spread * (0.3 + 0.7 * lap()) * (0.55 + 0.6 * u);
  out.x = centre[0] + Math.cos(angle) * radius;
  out.y = centre[1] + (lap() - 0.4) * spread * 0.8 + u * spread * 0.45;
  out.z = centre[2] + Math.sin(angle) * radius * 0.5;
  const twinkle = 0.7 + 0.3 * Math.sin(time * 11 + index * 1.9);
  // In and out at the ends of its window too, so the glitter does not start or stop with a snap.
  const edge = Math.min(1, (time - window.from) / 0.4, (window.to - time) / 0.6);
  out.light = Math.max(0, Math.min(1, u * 6) * (1 - u) * twinkle * edge);
  return out;
}
