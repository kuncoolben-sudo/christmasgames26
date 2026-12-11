import { SAMPLE_RATE, TWO_PI, decay, samplesFor, sawSample, whiteNoise } from './dsp/core';
import { filter } from './dsp/filters';

/**
 * The instruments. A voice turns one note into samples: `duration` is how long the player holds it, and the voice adds
 * whatever ringing or release comes after. All of them are built from sine waves, band-limited sawtooth waves and
 * filtered noise — nothing is sampled, so the whole sound pack is original and has no licence to carry.
 */
export type Voice = (
  frequency: number,
  duration: number,
  velocity: number,
  random: () => number,
) => Float32Array;

/** Higher notes ring for a shorter time, as they do on a real instrument. */
function pitchScale(frequency: number, exponent = 0.35): number {
  return Math.min(2, Math.max(0.35, (440 / frequency) ** exponent));
}

interface Partial {
  ratio: number;
  amplitude: number;
  /** Time constant of this partial's decay, seconds, before the pitch scaling. */
  tau: number;
}

/** Strikes a set of decaying sine partials: the heart of every bar, tine and bell. */
function struck(
  frequency: number,
  partials: readonly Partial[],
  seconds: number,
  velocity: number,
  attack = 0.0015,
): Float32Array {
  const out = new Float32Array(samplesFor(seconds));
  const scale = pitchScale(frequency);
  for (const partial of partials) {
    const hz = frequency * partial.ratio;
    if (hz >= SAMPLE_RATE / 2 - 500) continue;
    const step = (TWO_PI * hz) / SAMPLE_RATE;
    const tau = partial.tau * scale;
    for (let i = 0; i < out.length; i += 1) {
      const t = i / SAMPLE_RATE;
      const attackGain = Math.min(1, t / attack);
      out[i] = (out[i] ?? 0) + Math.sin(step * i) * partial.amplitude * decay(t, tau) * attackGain;
    }
  }
  const gain = velocity * 0.5;
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] ?? 0) * gain;
  return out;
}

/** A music box: bright, short, harmonic. */
export const musicBox: Voice = (frequency, duration, velocity) =>
  struck(
    frequency,
    [
      { ratio: 1, amplitude: 1, tau: 0.9 },
      { ratio: 2, amplitude: 0.38, tau: 0.45 },
      { ratio: 3, amplitude: 0.16, tau: 0.28 },
      { ratio: 4.01, amplitude: 0.08, tau: 0.18 },
    ],
    Math.max(duration, 0.25) + 1.1,
    velocity,
  );

/** A glockenspiel: metal bars, with the bar-like partials that make it sparkle. */
export const glockenspiel: Voice = (frequency, duration, velocity) =>
  struck(
    frequency,
    [
      { ratio: 1, amplitude: 1, tau: 1.0 },
      { ratio: 2.76, amplitude: 0.3, tau: 0.4 },
      { ratio: 5.4, amplitude: 0.12, tau: 0.2 },
      { ratio: 8.93, amplitude: 0.05, tau: 0.1 },
    ],
    Math.max(duration, 0.25) + 1.4,
    velocity,
  );

/** A tubular bell: a warm strike tone with the minor-third ring that says "bell". */
export const bell: Voice = (frequency, duration, velocity) =>
  struck(
    frequency,
    [
      { ratio: 1, amplitude: 1, tau: 2.2 },
      { ratio: 2, amplitude: 0.6, tau: 1.4 },
      { ratio: 2.4, amplitude: 0.5, tau: 1.2 },
      { ratio: 3, amplitude: 0.3, tau: 0.8 },
      { ratio: 4.2, amplitude: 0.2, tau: 0.5 },
      { ratio: 5.4, amplitude: 0.1, tau: 0.3 },
    ],
    Math.max(duration, 0.3) + 2.6,
    velocity,
    0.002,
  );

/** A soft electric piano: round, quickly fading, with a faint hammer. */
export const softPiano: Voice = (frequency, duration, velocity, random) => {
  const out = struck(
    frequency,
    [
      { ratio: 1, amplitude: 1, tau: 1.8 },
      { ratio: 2, amplitude: 0.55, tau: 1.2 },
      { ratio: 3, amplitude: 0.3, tau: 0.8 },
      { ratio: 4, amplitude: 0.18, tau: 0.5 },
      { ratio: 5, amplitude: 0.1, tau: 0.35 },
      { ratio: 6, amplitude: 0.06, tau: 0.25 },
    ],
    Math.max(duration, 0.3) + 1.6,
    velocity,
    0.004,
  );
  const hammer = filter(
    Float32Array.from({ length: samplesFor(0.012) }, () => whiteNoise(random)),
    'lowpass',
    1800,
  );
  for (let i = 0; i < hammer.length; i += 1) {
    out[i] = (out[i] ?? 0) + (hammer[i] ?? 0) * velocity * 0.08 * (1 - i / hammer.length);
  }
  return out;
};

/** A plucked string (Karplus–Strong): a burst of noise circulating in a delay line that loses its brightness. */
export const pluck: Voice = (frequency, duration, velocity, random) => {
  const period = Math.max(2, Math.round(SAMPLE_RATE / frequency));
  const out = new Float32Array(samplesFor(Math.max(duration, 0.1) + 0.9));
  const line = new Float32Array(period);
  let previous = 0;
  for (let i = 0; i < period; i += 1) {
    previous = previous * 0.5 + whiteNoise(random) * 0.5;
    line[i] = previous;
  }
  // Loss per trip round the line so that the note fades by 60 dB in about a second.
  const loop = 10 ** ((-3 * (period / SAMPLE_RATE)) / 1.0);
  let index = 0;
  for (let i = 0; i < out.length; i += 1) {
    const current = line[index] ?? 0;
    const next = line[(index + 1) % period] ?? 0;
    out[i] = current * velocity * 0.8;
    line[index] = 0.5 * (current + next) * loop;
    index = (index + 1) % period;
  }
  return out;
};

/** A slow pad: three slightly detuned sawtooth waves, softened by a low-pass filter. */
export const pad: Voice = (frequency, duration, velocity) => {
  const attack = 0.35;
  const release = 0.7;
  const out = new Float32Array(samplesFor(duration + release));
  const steps = [-8, 0, 8].map((cents) => (frequency * 2 ** (cents / 1200)) / SAMPLE_RATE);
  const phases = steps.map(() => 0);
  const subStep = (TWO_PI * (frequency / 2)) / SAMPLE_RATE;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SAMPLE_RATE;
    let sample = 0;
    steps.forEach((step, k) => {
      const phase = phases[k] ?? 0;
      sample += sawSample(phase, step) * 0.3;
      phases[k] = (phase + step) % 1;
    });
    sample += Math.sin(subStep * i) * 0.25;
    const rise = Math.min(1, t / attack);
    const fall = t > duration ? Math.max(0, 1 - (t - duration) / release) : 1;
    out[i] = sample * rise * rise * fall * velocity * 0.35;
  }
  return filter(out, 'lowpass', Math.min(2400, frequency * 5), 0.6);
};

/** A rounded bass note: a sine with a touch of its octave, plucked and released. */
export const bass: Voice = (frequency, duration, velocity) => {
  const out = new Float32Array(samplesFor(duration + 0.12));
  const step = (TWO_PI * frequency) / SAMPLE_RATE;
  const tau = Math.max(0.18, duration * 0.7);
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.006);
    const release = t > duration ? Math.max(0, 1 - (t - duration) / 0.12) : 1;
    const tone = Math.sin(step * i) + 0.35 * Math.sin(step * 2 * i);
    out[i] = tone * attack * release * decay(t, tau) * velocity * 0.6;
  }
  return out;
};

/** A bass drum: a sine that falls fast in pitch, with a click on the front. */
export const kick: Voice = (_frequency, _duration, velocity, random) => {
  const out = new Float32Array(samplesFor(0.32));
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SAMPLE_RATE;
    const hz = 48 + 102 * decay(t, 0.035);
    phase += (TWO_PI * hz) / SAMPLE_RATE;
    const click = t < 0.003 ? whiteNoise(random) * 0.4 : 0;
    out[i] = (Math.sin(phase) * decay(t, 0.16) + click) * velocity * 0.9;
  }
  return out;
};

/** A snare drum: a burst of band-passed noise on top of a short tone. */
export const snare: Voice = (_frequency, _duration, velocity, random) => {
  const length = samplesFor(0.3);
  const noise = filter(
    Float32Array.from({ length }, () => whiteNoise(random)),
    'bandpass',
    1900,
    0.8,
  );
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / SAMPLE_RATE;
    const body = Math.sin(TWO_PI * 185 * t) * decay(t, 0.07) * 0.5;
    out[i] = ((noise[i] ?? 0) * decay(t, 0.11) * 2.2 + body) * velocity * 0.7;
  }
  return out;
};

function hatWith(tau: number, seconds: number): Voice {
  return (_frequency, _duration, velocity, random) => {
    const length = samplesFor(seconds);
    const noise = filter(
      Float32Array.from({ length }, () => whiteNoise(random)),
      'highpass',
      7000,
    );
    const out = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      out[i] = (noise[i] ?? 0) * decay(i / SAMPLE_RATE, tau) * velocity * 0.5;
    }
    return out;
  };
}

export const closedHat: Voice = hatWith(0.03, 0.12);
export const openHat: Voice = hatWith(0.12, 0.45);

/** A shaker: soft, band-passed noise that swells for a few milliseconds before it fades. */
export const shaker: Voice = (_frequency, _duration, velocity, random) => {
  const length = samplesFor(0.16);
  const noise = filter(
    Float32Array.from({ length }, () => whiteNoise(random)),
    'bandpass',
    5500,
    1.2,
  );
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / SAMPLE_RATE;
    out[i] = (noise[i] ?? 0) * Math.min(1, t / 0.008) * decay(t, 0.05) * velocity * 1.1;
  }
  return out;
};

/** A tom-tom: a sine that glides down onto its pitch. */
export const tom: Voice = (frequency, _duration, velocity) => {
  const out = new Float32Array(samplesFor(0.5));
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SAMPLE_RATE;
    phase += (TWO_PI * frequency * (1 + 0.6 * decay(t, 0.05))) / SAMPLE_RATE;
    out[i] = Math.sin(phase) * decay(t, 0.2) * velocity * 0.8;
  }
  return out;
};

/** A woodblock tick: a very short, bright, pitched knock. */
export const tick: Voice = (frequency, _duration, velocity) => {
  const out = new Float32Array(samplesFor(0.16));
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SAMPLE_RATE;
    phase += (TWO_PI * frequency * (1 + 0.3 * decay(t, 0.012))) / SAMPLE_RATE;
    out[i] = Math.sin(phase) * decay(t, 0.04) * Math.min(1, t / 0.001) * velocity * 0.8;
  }
  return out;
};

/**
 * A brass section's character: two sawtooth waves whose filter opens as the note swells, with a little vibrato after
 * the attack. Used for fanfares.
 */
export const brass: Voice = (frequency, duration, velocity) => {
  const release = 0.14;
  const out = new Float32Array(samplesFor(duration + release));
  const phases = [0, 0];
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SAMPLE_RATE;
    const vibrato =
      1 + 0.004 * Math.sin(TWO_PI * 5.5 * t) * Math.min(1, Math.max(0, (t - 0.25) / 0.3));
    let sample = 0;
    [-4, 4].forEach((cents, k) => {
      const step = (frequency * vibrato * 2 ** (cents / 1200)) / SAMPLE_RATE;
      const phase = phases[k] ?? 0;
      sample += sawSample(phase, step) * 0.5;
      phases[k] = (phase + step) % 1;
    });
    const rise = Math.min(1, t / 0.05);
    const fall = t > duration ? Math.max(0, 1 - (t - duration) / release) : 1;
    out[i] = sample * rise * fall * velocity * 0.55;
  }
  // The filter opens with the swell: a closed "wah" at the start, a bright "blat" a moment later.
  const swell = Float32Array.from(out);
  const dark = filter(swell, 'lowpass', Math.min(1800, frequency * 2.2), 0.8);
  const bright = filter(swell, 'lowpass', Math.min(5200, frequency * 7), 0.8);
  for (let i = 0; i < out.length; i += 1) {
    const mix = Math.min(1, i / SAMPLE_RATE / 0.12);
    out[i] = (dark[i] ?? 0) * (1 - mix) + (bright[i] ?? 0) * mix;
  }
  return out;
};

/** The voices a score can ask for by name. */
export const VOICES = {
  musicBox,
  glockenspiel,
  bell,
  softPiano,
  pluck,
  pad,
  bass,
  kick,
  snare,
  closedHat,
  openHat,
  shaker,
  tom,
  tick,
  brass,
} as const satisfies Record<string, Voice>;

export type VoiceName = keyof typeof VOICES;
