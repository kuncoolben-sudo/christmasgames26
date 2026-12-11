import {
  SAMPLE_RATE,
  TWO_PI,
  addInto,
  decay,
  fitLength,
  samplesFor,
  sawSample,
  whiteNoise,
} from './dsp/core';
import { filter, sweepFilter } from './dsp/filters';

/**
 * The small building blocks of sound effects that are not notes: bursts of noise, whooshes, slides, jingles. An effect
 * is a few of these laid on a timeline with `Timeline`, then brought to a length and a loudness.
 */

export interface NoiseBurstOptions {
  /** Time constant of the fade, seconds. */
  tau: number;
  attack?: number;
  lowpass?: number;
  highpass?: number;
  bandpass?: { frequency: number; q: number };
}

/** A short burst of (filtered) noise with a quick attack and an exponential fade. */
export function noiseBurst(
  seconds: number,
  random: () => number,
  { tau, attack = 0.002, lowpass, highpass, bandpass }: NoiseBurstOptions,
): Float32Array {
  let out: Float32Array = Float32Array.from({ length: samplesFor(seconds) }, () =>
    whiteNoise(random),
  );
  if (highpass) out = filter(out, 'highpass', highpass);
  if (lowpass) out = filter(out, 'lowpass', lowpass);
  if (bandpass) out = filter(out, 'bandpass', bandpass.frequency, bandpass.q);
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SAMPLE_RATE;
    out[i] = (out[i] ?? 0) * Math.min(1, t / attack) * decay(t, tau);
  }
  return out;
}

/** Wind-like noise whose pitch sweeps from `fromHz` to `toHz` and whose loudness swells and fades (a whoosh). */
export function whoosh(
  seconds: number,
  fromHz: number,
  toHz: number,
  random: () => number,
  q = 1.2,
): Float32Array {
  const noise = Float32Array.from({ length: samplesFor(seconds) }, () => whiteNoise(random));
  const swept = sweepFilter(noise, 'bandpass', (t) => fromHz + (toHz - fromHz) * (t / seconds), q);
  for (let i = 0; i < swept.length; i += 1) {
    const u = i / swept.length;
    // A bell-shaped swell: rises fast, falls slower.
    swept[i] = (swept[i] ?? 0) * Math.sin(Math.PI * u ** 0.7) ** 2 * 2.2;
  }
  return swept;
}

/** A point on a pitch path: at `time` seconds the pitch is `hz`. */
export type PitchPoint = readonly [time: number, hz: number];

export interface SlideOptions {
  /** `sine` for a whistle or a sigh, `saw` (filtered) for a brassy voice. */
  wave: 'sine' | 'saw';
  /** Attack seconds, then the loudness holds, and the last `release` seconds fade away. */
  attack?: number;
  release?: number;
  /** Vibrato: `rate` Hz, `depth` as a fraction of the pitch, starting after `delay` seconds. */
  vibrato?: { rate: number; depth: number; delay: number };
  /** A low-pass cutoff as a multiple of the current pitch (saw only): lower = more muted. */
  brightness?: number;
}

function pitchAt(points: readonly PitchPoint[], t: number): number {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return 440;
  if (t <= first[0]) return first[1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b && t <= b[0]) {
      const u = (t - a[0]) / Math.max(1e-9, b[0] - a[0]);
      return a[1] * (b[1] / a[1]) ** u; // glide in equal steps of pitch (an exponential path)
    }
  }
  return last[1];
}

/** A tone whose pitch follows a path: a whistle rising, a trombone sliding, a sigh falling. */
export function slide(
  points: readonly PitchPoint[],
  seconds: number,
  { wave, attack = 0.02, release = 0.08, vibrato, brightness = 3 }: SlideOptions,
): Float32Array {
  const out = new Float32Array(samplesFor(seconds));
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SAMPLE_RATE;
    let hz = pitchAt(points, t);
    if (vibrato && t > vibrato.delay) {
      const swell = Math.min(1, (t - vibrato.delay) / 0.25);
      hz *= 1 + vibrato.depth * swell * Math.sin(TWO_PI * vibrato.rate * t);
    }
    const step = hz / SAMPLE_RATE;
    phase = (phase + step) % 1;
    const tone = wave === 'sine' ? Math.sin(TWO_PI * phase) : sawSample(phase, step) * 0.6;
    const rise = Math.min(1, t / attack);
    const fall = Math.min(1, (seconds - t) / release);
    out[i] = tone * rise * Math.max(0, fall);
  }
  if (wave === 'saw') {
    // Mute the buzz: a low-pass that follows the pitch.
    return sweepFilter(out, 'lowpass', (t) => pitchAt(points, t) * brightness, 0.9);
  }
  return out;
}

/** One hit of a sleigh bell: a cluster of high, inharmonic partials that die away in a tenth of a second. */
export function jingle(random: () => number, pitchShift = 1): Float32Array {
  const out = new Float32Array(samplesFor(0.22));
  const base = (3200 + random() * 700) * pitchShift;
  const ratios = [1, 1.52, 2.18, 2.74, 3.31];
  for (const ratio of ratios) {
    const step = (TWO_PI * base * ratio) / SAMPLE_RATE;
    const tau = 0.05 + random() * 0.04;
    for (let i = 0; i < out.length; i += 1) {
      const t = i / SAMPLE_RATE;
      if (base * ratio > SAMPLE_RATE / 2 - 500) break;
      out[i] = (out[i] ?? 0) + Math.sin(step * i) * decay(t, tau) * 0.2 * Math.min(1, t / 0.0008);
    }
  }
  return out;
}

/**
 * A timeline of sounds in seconds. Put pieces on it with `at`, then `finish` to bring the result to an exact length
 * and loudness.
 */
export class Timeline {
  private readonly buffer: Float32Array;

  constructor(readonly seconds: number) {
    this.buffer = new Float32Array(samplesFor(seconds));
  }

  /** Adds a sound at `startSeconds`; what runs past the end is cut off. */
  at(startSeconds: number, sound: ArrayLike<number>, gain = 1): this {
    addInto(this.buffer, sound, startSeconds * SAMPLE_RATE, gain);
    return this;
  }

  /** The finished buffer, exactly `seconds` long. */
  render(): Float32Array {
    return fitLength(this.buffer, samplesFor(this.seconds));
  }
}
