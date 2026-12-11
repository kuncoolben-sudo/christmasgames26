import { describe, expect, it } from 'vitest';
import {
  SAMPLE_RATE,
  TWO_PI,
  addInto,
  capRms,
  createRandom,
  dbToGain,
  decay,
  fadeEnds,
  fitLength,
  gainToDb,
  midiToHz,
  noteToMidi,
  normalizePeak,
  normalizeRms,
  peakOf,
  polyBlep,
  ramp,
  rmsOf,
  samplesFor,
  sawSample,
  silence,
  softLimit,
  whiteNoise,
} from '../src/dsp/core';
import { Biquad, filter, sweepFilter } from '../src/dsp/filters';
import { echo, reverb } from '../src/dsp/space';
import { encodeWav, toPcm16 } from '../src/dsp/wav';
import { allFinite } from '../src/dsp/analysis';

/** A sine of `hz` lasting `seconds`, amplitude 1. */
function sine(hz: number, seconds: number): Float32Array {
  return Float32Array.from({ length: samplesFor(seconds) }, (_, i) =>
    Math.sin((TWO_PI * hz * i) / SAMPLE_RATE),
  );
}

/** Loudness of the second half of a buffer: by then a filter has settled. */
function settledRms(buffer: Float32Array): number {
  return rmsOf(buffer.subarray(Math.floor(buffer.length / 2)));
}

function noise(seconds: number, seed = 1): Float32Array {
  const random = createRandom(seed);
  return Float32Array.from({ length: samplesFor(seconds) }, () => whiteNoise(random));
}

describe('random source', () => {
  it('is deterministic for a seed and different for different seeds', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    const c = createRandom(43);
    const first = Array.from({ length: 8 }, () => a());
    expect(Array.from({ length: 8 }, () => b())).toEqual(first);
    expect(Array.from({ length: 8 }, () => c())).not.toEqual(first);
  });

  it('stays in [0, 1) and is roughly uniform', () => {
    const random = createRandom(7);
    let sum = 0;
    const count = 20_000;
    for (let i = 0; i < count; i += 1) {
      const x = random();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      sum += x;
    }
    expect(sum / count).toBeGreaterThan(0.48);
    expect(sum / count).toBeLessThan(0.52);
  });

  it('makes white noise between -1 and 1', () => {
    const random = createRandom(3);
    for (let i = 0; i < 1000; i += 1) expect(Math.abs(whiteNoise(random))).toBeLessThanOrEqual(1);
  });
});

describe('notes and time', () => {
  it('names notes the way a score is written', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('F#3')).toBe(54);
    expect(noteToMidi('Bb2')).toBe(46);
    expect(noteToMidi('C-1')).toBe(0);
    expect(noteToMidi('G9')).toBe(127);
  });

  it.each(['', 'C', 'H4', 'c4', '4C', 'C##4', 'Cb', 'r', 'E4:1'])(
    'refuses to read "%s" as a note',
    (text) => {
      expect(() => noteToMidi(text)).toThrow(/Not a note name/);
    },
  );

  it('turns MIDI numbers into frequencies', () => {
    expect(midiToHz(69)).toBeCloseTo(440, 9);
    expect(midiToHz(81)).toBeCloseTo(880, 9);
    expect(midiToHz(57)).toBeCloseTo(220, 9);
    expect(midiToHz(60)).toBeCloseTo(261.6256, 3);
  });

  it('counts samples', () => {
    expect(samplesFor(1)).toBe(SAMPLE_RATE);
    expect(samplesFor(0.5)).toBe(SAMPLE_RATE / 2);
    expect(samplesFor(-3)).toBe(0);
    expect(samplesFor(1 / SAMPLE_RATE / 3)).toBe(0);
    expect(silence(0.25)).toHaveLength(SAMPLE_RATE / 4);
    expect(peakOf(silence(0.25))).toBe(0);
  });
});

describe('buffer operations', () => {
  it('adds one buffer into another at an offset, with a gain', () => {
    const target = new Float32Array(6);
    addInto(target, [1, 1, 1], 2, 0.5);
    expect(Array.from(target)).toEqual([0, 0, 0.5, 0.5, 0.5, 0]);
    addInto(target, [1, 1, 1], 2, 0.5);
    expect(Array.from(target)).toEqual([0, 0, 1, 1, 1, 0]);
  });

  it('drops what falls outside the target', () => {
    const target = new Float32Array(4);
    addInto(target, [1, 2, 3, 4], 2);
    expect(Array.from(target)).toEqual([0, 0, 1, 2]);
    const early = new Float32Array(4);
    addInto(early, [1, 2, 3, 4], -2);
    expect(Array.from(early)).toEqual([3, 4, 0, 0]);
    const beyond = new Float32Array(4);
    addInto(beyond, [1, 2], 9);
    expect(peakOf(beyond)).toBe(0);
  });

  it('measures peak and average loudness', () => {
    expect(peakOf([0.1, -0.7, 0.3])).toBeCloseTo(0.7, 6);
    expect(peakOf([])).toBe(0);
    expect(rmsOf([1, -1, 1, -1])).toBeCloseTo(1, 9);
    expect(rmsOf([])).toBe(0);
    expect(rmsOf(sine(440, 0.5))).toBeCloseTo(Math.SQRT1_2, 3);
  });

  it('converts between decibels and gain', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(-6.0206)).toBeCloseTo(0.5, 4);
    expect(dbToGain(20)).toBeCloseTo(10, 9);
    expect(gainToDb(1)).toBe(0);
    expect(gainToDb(0.1)).toBeCloseTo(-20, 9);
    expect(gainToDb(0)).toBe(-Infinity);
  });

  it('scales to a target peak and a target average, and leaves silence alone', () => {
    const a = normalizePeak(Float32Array.from([0.1, -0.2, 0.05]), 0.8);
    expect(peakOf(a)).toBeCloseTo(0.8, 6);
    const b = normalizeRms(sine(300, 0.2), 0.1);
    expect(rmsOf(b)).toBeCloseTo(0.1, 5);
    expect(peakOf(normalizePeak(new Float32Array(10), 0.8))).toBe(0);
    expect(peakOf(normalizeRms(new Float32Array(10), 0.1))).toBe(0);
  });

  it('turns down to a ceiling of average loudness but never turns up', () => {
    const loud = capRms(sine(300, 0.2), 0.2);
    expect(rmsOf(loud)).toBeCloseTo(0.2, 5);
    const quiet = Float32Array.from([0.01, -0.01, 0.01, -0.01]);
    expect(Array.from(capRms(quiet, 0.2))).toEqual([0.01, -0.01, 0.01, -0.01].map(Math.fround));
    expect(peakOf(capRms(new Float32Array(8), 0.2))).toBe(0);
  });

  it('limits softly: quiet samples pass untouched, loud ones never pass the ceiling', () => {
    const quiet = Float32Array.from([0.1, -0.3, 0.55, -0.6]);
    const before = Array.from(quiet);
    softLimit(quiet);
    expect(Array.from(quiet)).toEqual(before);

    const loud = Float32Array.from([0.7, 0.9, 1.5, 10, -10, -0.75]);
    softLimit(loud, 0.89, 0.6);
    for (const x of loud) expect(Math.abs(x)).toBeLessThanOrEqual(0.89 + 1e-6);
    expect(loud[3]).toBeCloseTo(0.89, 3);
    expect(loud[4]).toBeCloseTo(-0.89, 3);
    // Monotonic: a louder input is never quieter after limiting, and the sign is kept.
    expect(loud[0] ?? 0).toBeLessThan(loud[1] ?? 0);
    expect(loud[1] ?? 0).toBeLessThan(loud[2] ?? 0);
    expect(loud[5] ?? 0).toBeLessThan(0);
  });

  it('fades the ends of a one-shot to silence and leaves the middle alone', () => {
    const buffer = new Float32Array(1000).fill(1);
    fadeEnds(buffer, 0.005, 0.01); // 160 samples in, 320 out
    expect(buffer[0]).toBe(0);
    expect(buffer[buffer.length - 1]).toBe(0);
    expect(buffer[500]).toBe(1);
    expect(buffer[80] ?? 0).toBeGreaterThan(0.4);
    expect(buffer[80] ?? 0).toBeLessThan(0.6);
    // Always rising, then always falling.
    for (let i = 1; i < 160; i += 1)
      expect(buffer[i] ?? 0).toBeGreaterThanOrEqual(buffer[i - 1] ?? 0);
    for (let i = 681; i < 1000; i += 1)
      expect(buffer[i] ?? 0).toBeLessThanOrEqual(buffer[i - 1] ?? 0);
  });

  it('survives fades longer than the sound', () => {
    const buffer = new Float32Array(10).fill(1);
    fadeEnds(buffer, 5, 5);
    expect(allFinite(buffer)).toBe(true);
    expect(buffer[0]).toBe(0);
    expect(buffer[9]).toBe(0);
  });

  it('cuts or pads to an exact length', () => {
    const buffer = Float32Array.from([1, 2, 3, 4]);
    expect(fitLength(buffer, 4)).toBe(buffer);
    expect(Array.from(fitLength(buffer, 2))).toEqual([1, 2]);
    expect(Array.from(fitLength(buffer, 6))).toEqual([1, 2, 3, 4, 0, 0]);
    expect(fitLength(buffer, 0)).toHaveLength(0);
  });

  it('shapes envelopes', () => {
    expect(ramp(0, 0.1)).toBe(0);
    expect(ramp(0.05, 0.1)).toBeCloseTo(0.5, 9);
    expect(ramp(1, 0.1)).toBe(1);
    expect(ramp(-1, 0.1)).toBe(0);
    expect(ramp(0, 0)).toBe(1);
    expect(decay(0, 0.3)).toBe(1);
    expect(decay(0.3, 0.3)).toBeCloseTo(Math.exp(-1), 9);
  });

  it('makes a band-limited sawtooth that rises from -1 to 1 and averages out to nothing', () => {
    const hz = 1000;
    const step = hz / SAMPLE_RATE;
    let phase = 0;
    let sum = 0;
    let highest = -Infinity;
    let lowest = Infinity;
    const count = SAMPLE_RATE; // one second = exactly 1000 cycles
    for (let i = 0; i < count; i += 1) {
      const x = sawSample(phase, step);
      sum += x;
      highest = Math.max(highest, x);
      lowest = Math.min(lowest, x);
      phase = (phase + step) % 1;
    }
    expect(Math.abs(sum / count)).toBeLessThan(0.01);
    expect(highest).toBeLessThan(1.05);
    expect(lowest).toBeGreaterThan(-1.05);
    expect(highest).toBeGreaterThan(0.9);
    expect(lowest).toBeLessThan(-0.9);
    // The correction is zero away from the jump.
    expect(polyBlep(0.5, step)).toBe(0);
  });
});

describe('filters', () => {
  it('low-pass: lets a low tone through and stops a high one', () => {
    const low = filter(sine(100, 0.5), 'lowpass', 1000);
    const high = filter(sine(8000, 0.5), 'lowpass', 1000);
    expect(settledRms(low) / Math.SQRT1_2).toBeGreaterThan(0.95);
    expect(settledRms(high) / Math.SQRT1_2).toBeLessThan(0.05);
  });

  it('high-pass: stops a low tone and lets a high one through', () => {
    const low = filter(sine(100, 0.5), 'highpass', 4000);
    const high = filter(sine(8000, 0.5), 'highpass', 4000);
    expect(settledRms(low) / Math.SQRT1_2).toBeLessThan(0.05);
    expect(settledRms(high) / Math.SQRT1_2).toBeGreaterThan(0.9);
  });

  it('band-pass: passes the centre and stops both sides', () => {
    const centre = filter(sine(2000, 0.5), 'bandpass', 2000, 4);
    const below = filter(sine(200, 0.5), 'bandpass', 2000, 4);
    const above = filter(sine(12000, 0.5), 'bandpass', 2000, 4);
    expect(settledRms(centre) / Math.SQRT1_2).toBeGreaterThan(0.9);
    expect(settledRms(below) / Math.SQRT1_2).toBeLessThan(0.1);
    expect(settledRms(above) / Math.SQRT1_2).toBeLessThan(0.1);
  });

  it('returns a new buffer and keeps the length', () => {
    const input = sine(440, 0.1);
    const output = filter(input, 'lowpass', 2000);
    expect(output).not.toBe(input);
    expect(output).toHaveLength(input.length);
  });

  it('stays finite and bounded with a very narrow band and with silly cutoffs', () => {
    const narrow = filter(noise(1), 'bandpass', 1000, 40);
    expect(allFinite(narrow)).toBe(true);
    expect(peakOf(narrow)).toBeLessThan(5);
    for (const frequency of [0, -5, 1e9]) {
      const out = filter(noise(0.1), 'lowpass', frequency);
      expect(allFinite(out)).toBe(true);
    }
  });

  it('can be re-tuned while it runs', () => {
    const biquad = new Biquad('lowpass', 200);
    const input = sine(5000, 0.2);
    const closed = Float32Array.from(input, (x) => biquad.process(x));
    biquad.set(12000);
    const opened = Float32Array.from(input, (x) => biquad.process(x));
    expect(settledRms(opened)).toBeGreaterThan(settledRms(closed) * 10);
  });

  it('sweeps: a constant sweep equals a fixed filter, an opening sweep gets brighter', () => {
    const input = noise(0.5);
    const fixed = filter(input, 'lowpass', 1500, 0.9);
    const swept = sweepFilter(input, 'lowpass', () => 1500, 0.9);
    expect(Array.from(swept.subarray(0, 200))).toEqual(Array.from(fixed.subarray(0, 200)));

    const opening = sweepFilter(noise(1), 'lowpass', (t) => 200 + 8000 * t);
    const early = rmsOf(opening.subarray(0, SAMPLE_RATE / 4));
    const late = rmsOf(opening.subarray(SAMPLE_RATE * 0.75));
    // The noise a low-pass lets through grows with the square root of its cutoff: about 2.4 times here.
    expect(late).toBeGreaterThan(early * 1.8);
  });
});

describe('space', () => {
  const impulse = (seconds: number): Float32Array => {
    const buffer = new Float32Array(samplesFor(seconds));
    buffer[0] = 1;
    return buffer;
  };

  it('keeps the length, adds nothing to silence, and rings after a hit', () => {
    const wet = reverb(impulse(2), { rt60: 1, damping: 0.3 });
    expect(wet).toHaveLength(samplesFor(2));
    expect(peakOf(reverb(new Float32Array(1000), { rt60: 1, damping: 0.3 }))).toBe(0);
    expect(rmsOf(wet.subarray(0, SAMPLE_RATE / 2))).toBeGreaterThan(0);
    expect(allFinite(wet)).toBe(true);
  });

  it('fades away, faster in a small room than in a large one', () => {
    const small = reverb(impulse(4), { rt60: 0.5, damping: 0.3 });
    const large = reverb(impulse(4), { rt60: 3, damping: 0.3 });
    const tail = (buffer: Float32Array) => rmsOf(buffer.subarray(SAMPLE_RATE * 2, SAMPLE_RATE * 3));
    const head = (buffer: Float32Array) => rmsOf(buffer.subarray(0, SAMPLE_RATE));
    expect(tail(small)).toBeLessThan(head(small) * 0.05);
    expect(tail(large)).toBeGreaterThan(tail(small) * 5);
    expect(tail(large)).toBeLessThan(head(large));
  });

  it('is stable under loud, long input', () => {
    const wet = reverb(noise(3), { rt60: 3, damping: 0.1 });
    expect(allFinite(wet)).toBe(true);
    expect(peakOf(wet)).toBeLessThan(10);
  });

  it('echoes at the delay and each repeat is quieter by the feedback', () => {
    const delay = 0.1;
    const wet = echo(impulse(1), delay, 0.5);
    const at = (seconds: number) => wet[Math.round(seconds * SAMPLE_RATE)] ?? 0;
    expect(peakOf(wet.subarray(0, Math.round(delay * SAMPLE_RATE)))).toBe(0);
    expect(at(0.1)).toBeCloseTo(1, 6);
    expect(at(0.2)).toBeCloseTo(0.5, 6);
    expect(at(0.3)).toBeCloseTo(0.25, 6);
    expect(at(0.15)).toBe(0);
  });
});

describe('WAV encoding', () => {
  it('rounds and clamps to 16 bits', () => {
    expect(Array.from(toPcm16([2, -2, 0, 0.25, -0.25, 1, -1]))).toEqual([
      32767, -32767, 0, 8192, -8192, 32767, -32767,
    ]);
  });

  it('writes a mono 16-bit PCM header and the samples', () => {
    const samples = [0, 0.25, -0.25, 1];
    const wav = encodeWav(samples, 32_000);
    expect(wav).toHaveLength(44 + samples.length * 2);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const text = (offset: number, length: number) =>
      String.fromCharCode(...Array.from(wav.subarray(offset, offset + length)));
    expect(text(0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + samples.length * 2);
    expect(text(8, 4)).toBe('WAVE');
    expect(text(12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(32_000);
    expect(view.getUint32(28, true)).toBe(64_000);
    expect(view.getUint16(32, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(text(36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(8192);
    expect(view.getInt16(48, true)).toBe(-8192);
    expect(view.getInt16(50, true)).toBe(32767);
  });

  it('defaults to the library sample rate', () => {
    const view = new DataView(encodeWav([0]).buffer);
    expect(view.getUint32(24, true)).toBe(SAMPLE_RATE);
  });
});
