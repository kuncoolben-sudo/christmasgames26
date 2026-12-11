import { SAMPLE_RATE } from './core';

/**
 * Reverb and echo: the "room" that turns a dry synthesized note into something that sounds like it was played in a
 * place. Both return only the WET signal (the reflections); the caller mixes it with the dry one.
 */

export interface ReverbOptions {
  /** Seconds the sound takes to fade by 60 dB. A small room is about 0.6, a church about 3. */
  rt60: number;
  /** 0 … 1: how much the high frequencies die faster than the low ones (0 = bright, 1 = very dark). */
  damping: number;
}

const COMB_MILLISECONDS = [29.7, 37.1, 41.1, 43.7] as const;
const ALLPASS_MILLISECONDS = [5, 1.7] as const;
const ALLPASS_GAIN = 0.5;

/** A Schroeder reverb: four damped feedback combs in parallel, then two all-pass filters to smear the echoes. */
export function reverb(
  input: Float32Array,
  { rt60, damping }: ReverbOptions,
  sampleRate: number = SAMPLE_RATE,
): Float32Array {
  const out = new Float32Array(input.length);
  const combs = COMB_MILLISECONDS.map((ms) => {
    const length = Math.max(1, Math.round((ms / 1000) * sampleRate));
    return {
      buffer: new Float32Array(length),
      index: 0,
      // The feedback that makes the comb's echoes 60 dB quieter after `rt60` seconds.
      feedback: 10 ** ((-3 * (ms / 1000)) / Math.max(0.05, rt60)),
      lowpass: 0,
    };
  });
  const allpasses = ALLPASS_MILLISECONDS.map((ms) => ({
    buffer: new Float32Array(Math.max(1, Math.round((ms / 1000) * sampleRate))),
    index: 0,
  }));
  const damp = Math.min(0.95, Math.max(0, damping));

  for (let i = 0; i < input.length; i += 1) {
    const x = input[i] ?? 0;
    let sum = 0;
    for (const comb of combs) {
      const delayed = comb.buffer[comb.index] ?? 0;
      comb.lowpass = delayed * (1 - damp) + comb.lowpass * damp;
      comb.buffer[comb.index] = x + comb.lowpass * comb.feedback;
      comb.index = (comb.index + 1) % comb.buffer.length;
      sum += delayed;
    }
    let y = sum / combs.length;
    for (const allpass of allpasses) {
      const delayed = allpass.buffer[allpass.index] ?? 0;
      const w = y + ALLPASS_GAIN * delayed;
      allpass.buffer[allpass.index] = w;
      y = -ALLPASS_GAIN * w + delayed;
      allpass.index = (allpass.index + 1) % allpass.buffer.length;
    }
    out[i] = y;
  }
  return out;
}

/** Repeating echoes of the input, each `feedback` times as loud as the one before (< 1); only the echoes are returned. */
export function echo(
  input: Float32Array,
  delaySeconds: number,
  feedback: number,
  sampleRate: number = SAMPLE_RATE,
): Float32Array {
  const delay = Math.max(1, Math.round(delaySeconds * sampleRate));
  const out = new Float32Array(input.length);
  for (let i = delay; i < input.length; i += 1) {
    out[i] = (input[i - delay] ?? 0) + (out[i - delay] ?? 0) * feedback;
  }
  return out;
}
