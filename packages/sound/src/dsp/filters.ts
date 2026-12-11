import { SAMPLE_RATE, TWO_PI } from './core';

export type FilterType = 'lowpass' | 'highpass' | 'bandpass';

/**
 * A two-pole filter (the standard "audio EQ cookbook" biquad). `set` can be called while a buffer is being processed
 * to sweep the cutoff — that is how a whoosh or a brass note opens up.
 */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(
    private readonly type: FilterType,
    frequency: number,
    q = 0.707,
    private readonly sampleRate: number = SAMPLE_RATE,
  ) {
    this.set(frequency, q);
  }

  set(frequency: number, q = 0.707): void {
    const nyquist = this.sampleRate / 2;
    const f = Math.min(Math.max(frequency, 10), nyquist * 0.98);
    const w0 = (TWO_PI * f) / this.sampleRate;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Math.max(q, 0.05));
    let b0: number;
    let b1: number;
    let b2: number;
    switch (this.type) {
      case 'lowpass':
        b0 = (1 - cos) / 2;
        b1 = 1 - cos;
        b2 = (1 - cos) / 2;
        break;
      case 'highpass':
        b0 = (1 + cos) / 2;
        b1 = -(1 + cos);
        b2 = (1 + cos) / 2;
        break;
      case 'bandpass':
        b0 = alpha;
        b1 = 0;
        b2 = -alpha;
        break;
    }
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y =
      this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Filters a whole buffer with one fixed cutoff; returns a new buffer. */
export function filter(
  input: Float32Array,
  type: FilterType,
  frequency: number,
  q = 0.707,
  sampleRate: number = SAMPLE_RATE,
): Float32Array {
  const biquad = new Biquad(type, frequency, q, sampleRate);
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 1) out[i] = biquad.process(input[i] ?? 0);
  return out;
}

/**
 * Filters a buffer while the cutoff follows `frequencyAt(seconds)`, re-tuned every 32 samples (a tenth of a
 * millisecond: far finer than the ear can follow).
 */
export function sweepFilter(
  input: Float32Array,
  type: FilterType,
  frequencyAt: (seconds: number) => number,
  q = 0.707,
  sampleRate: number = SAMPLE_RATE,
): Float32Array {
  const biquad = new Biquad(type, frequencyAt(0), q, sampleRate);
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    if (i % 32 === 0) biquad.set(frequencyAt(i / sampleRate), q);
    out[i] = biquad.process(input[i] ?? 0);
  }
  return out;
}
