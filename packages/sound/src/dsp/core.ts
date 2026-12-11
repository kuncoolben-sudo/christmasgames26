/**
 * The synthesis library's foundation: sample rate, a seeded random source, note names, and the handful of buffer
 * operations every sound is made of. Everything is a plain `Float32Array` of mono samples in −1 … 1, and everything is
 * deterministic: the same code renders the same samples on every machine, which is what lets a test notice that a
 * composition changed without its files being rebuilt.
 */

export const SAMPLE_RATE = 32_000;
export const TWO_PI = Math.PI * 2;

/** A small, fast, seedable random generator (mulberry32): 0 ≤ x < 1. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** White noise sample, −1 … 1. */
export function whiteNoise(random: () => number): number {
  return random() * 2 - 1;
}

/** Number of samples in `sec` seconds. */
export function samplesFor(sec: number, sampleRate: number = SAMPLE_RATE): number {
  return Math.max(0, Math.round(sec * sampleRate));
}

/** Frequency (Hz) of a MIDI note number (69 = A4 = 440 Hz). */
export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

const SEMITONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** `'C4'` → 60, `'F#3'` → 54, `'Bb2'` → 46. Throws on anything else, so a typo in a score cannot go unnoticed. */
export function noteToMidi(name: string): number {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`Not a note name: "${name}"`);
  const [, letter = '', accidental = '', octave = ''] = match;
  const base = SEMITONES[letter];
  if (base === undefined) throw new Error(`Not a note name: "${name}"`);
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (Number(octave) + 1) * 12 + base + shift;
}

export function silence(sec: number, sampleRate: number = SAMPLE_RATE): Float32Array {
  return new Float32Array(samplesFor(sec, sampleRate));
}

/** Adds `source` (times `gain`) into `target` starting at sample `offset`; what falls outside `target` is dropped. */
export function addInto(
  target: Float32Array,
  source: ArrayLike<number>,
  offset: number,
  gain = 1,
): void {
  const start = Math.max(0, Math.round(offset));
  const end = Math.min(target.length, Math.round(offset) + source.length);
  for (let i = start; i < end; i += 1) {
    target[i] = (target[i] ?? 0) + (source[i - Math.round(offset)] ?? 0) * gain;
  }
}

export function peakOf(buffer: ArrayLike<number>): number {
  let peak = 0;
  for (let i = 0; i < buffer.length; i += 1) peak = Math.max(peak, Math.abs(buffer[i] ?? 0));
  return peak;
}

export function rmsOf(buffer: ArrayLike<number>): number {
  if (buffer.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 1) sum += (buffer[i] ?? 0) ** 2;
  return Math.sqrt(sum / buffer.length);
}

export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

export function gainToDb(gain: number): number {
  return gain <= 0 ? -Infinity : 20 * Math.log10(gain);
}

/** Scales the buffer so its loudest sample is `peak` (0 – 1). Silence stays silence. */
export function normalizePeak(buffer: Float32Array, peak: number): Float32Array {
  const current = peakOf(buffer);
  if (current === 0) return buffer;
  const factor = peak / current;
  for (let i = 0; i < buffer.length; i += 1) buffer[i] = (buffer[i] ?? 0) * factor;
  return buffer;
}

/** Scales the buffer to an average loudness of `rms` (0 – 1). */
export function normalizeRms(buffer: Float32Array, rms: number): Float32Array {
  const current = rmsOf(buffer);
  if (current === 0) return buffer;
  const factor = rms / current;
  for (let i = 0; i < buffer.length; i += 1) buffer[i] = (buffer[i] ?? 0) * factor;
  return buffer;
}

/** Turns the buffer down (never up) so that its average loudness is at most `maxRms`: a held note is much louder to the ear than a click of the same peak. */
export function capRms(buffer: Float32Array, maxRms: number): Float32Array {
  const current = rmsOf(buffer);
  if (current <= maxRms || current === 0) return buffer;
  const factor = maxRms / current;
  for (let i = 0; i < buffer.length; i += 1) buffer[i] = (buffer[i] ?? 0) * factor;
  return buffer;
}

/**
 * A gentle limiter: sample values below `knee` pass through, louder ones are bent smoothly towards `ceiling`, so a
 * sum of many voices never clips and never rattles.
 */
export function softLimit(buffer: Float32Array, ceiling = 0.89, knee = 0.6): Float32Array {
  const span = ceiling - knee;
  for (let i = 0; i < buffer.length; i += 1) {
    const x = buffer[i] ?? 0;
    const magnitude = Math.abs(x);
    if (magnitude > knee) {
      buffer[i] = Math.sign(x) * (knee + span * Math.tanh((magnitude - knee) / span));
    }
  }
  return buffer;
}

/** Fades the start and the end of a one-shot so it never begins or ends with a click. */
export function fadeEnds(
  buffer: Float32Array,
  inSec: number,
  outSec: number,
  sampleRate: number = SAMPLE_RATE,
): Float32Array {
  const fadeIn = Math.min(buffer.length, samplesFor(inSec, sampleRate));
  const fadeOut = Math.min(buffer.length, samplesFor(outSec, sampleRate));
  for (let i = 0; i < fadeIn; i += 1) buffer[i] = (buffer[i] ?? 0) * (i / fadeIn);
  for (let i = 0; i < fadeOut; i += 1) {
    const at = buffer.length - 1 - i;
    buffer[at] = (buffer[at] ?? 0) * (i / fadeOut);
  }
  return buffer;
}

/** Cuts or pads the buffer to exactly `length` samples. */
export function fitLength(buffer: Float32Array, length: number): Float32Array {
  if (buffer.length === length) return buffer;
  const out = new Float32Array(length);
  out.set(buffer.subarray(0, Math.min(length, buffer.length)));
  return out;
}

/** Linear 0 → 1 ramp over `sec`, flat after; for attacks. */
export function ramp(t: number, sec: number): number {
  return sec <= 0 ? 1 : Math.min(1, Math.max(0, t / sec));
}

/** Exponential decay with time constant `tau` seconds (1 at t = 0, 1/e at t = tau). */
export function decay(t: number, tau: number): number {
  return Math.exp(-t / tau);
}

/** The band-limited sawtooth correction (PolyBLEP): removes the aliasing a naive sawtooth makes at high pitches. */
export function polyBlep(phase: number, step: number): number {
  if (phase < step) {
    const t = phase / step;
    return t + t - t * t - 1;
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

/** One sample of a band-limited sawtooth at `phase` (0 – 1) with `step = freq / sampleRate`. */
export function sawSample(phase: number, step: number): number {
  return 2 * phase - 1 - polyBlep(phase, step);
}
