import { SAMPLE_RATE, createRandom, noteToMidi as n, samplesFor, whiteNoise } from '../dsp/core';
import { filter, sweepFilter } from '../dsp/filters';
import { bell, glockenspiel, kick, musicBox, pad, softPiano, tick, tom } from '../instruments';
import { jingle, noiseBurst, slide, Timeline, whoosh } from '../effects';
import { oneShotScore } from '../score';
import { finishEffect } from './finish';

const hz = (name: string): number => 440 * 2 ** ((n(name) - 69) / 12);

/** The sounds of the opening and ending stories. */
export const storyEffects = {
  /** The sleigh hits the snow: an impact, splintering wood, and presents rattling away. */
  'sfx-crash': (): Float32Array => {
    const random = createRandom(41);
    const t = new Timeline(1.9);
    const s = oneShotScore(1.9, 41);
    s.note(tom, 0, 0.3, n('E2'), { velocity: 1, send: 0.2 });
    s.note(kick, 0, 0.2, n('C2'), { velocity: 0.9, send: 0.1 });
    t.at(0, s.render({ room: { rt60: 0.9, damping: 0.5 }, wet: 0.25, peak: 0.95, fade: 0.1 }));
    t.at(0, noiseBurst(0.35, random, { tau: 0.1, lowpass: 900 }), 0.9);
    for (let i = 0; i < 7; i += 1) {
      const at = 0.08 + random() * 0.9;
      const centre = 400 + random() * 1100;
      t.at(at, noiseBurst(0.12, random, { tau: 0.03, bandpass: { frequency: centre, q: 2 } }), 0.6);
    }
    for (let i = 0; i < 9; i += 1) {
      const at = 0.5 + i * 0.14 + random() * 0.05;
      const pitch = (1400 - i * 90) * (0.9 + random() * 0.2);
      const knock = oneShotScore(0.16, 41 + i);
      knock.note(tick, 0, 0.05, 69 + 12 * Math.log2(pitch / 440), { velocity: 0.6, send: 0 });
      t.at(at, knock.render({ peak: 0.5, fade: 0.03 }), 0.6 - i * 0.04);
    }
    t.at(0.03, jingle(random), 0.5);
    return finishEffect(t.render(), 1.9, 0.92, 0.3);
  },

  /** A muted trombone's "womp… womp": the Grinch is pleased with his plan. */
  'sfx-sneer': (): Float32Array => {
    const t = new Timeline(1.4);
    t.at(
      0,
      slide(
        [
          [0, hz('E3')],
          [0.35, hz('D#3')],
        ],
        0.4,
        { wave: 'saw', attack: 0.04, release: 0.08, brightness: 2.2 },
      ),
      0.7,
    );
    t.at(
      0.5,
      slide(
        [
          [0, hz('Bb2')],
          [0.9, hz('A2')],
        ],
        0.9,
        {
          wave: 'saw',
          attack: 0.05,
          release: 0.3,
          brightness: 2.0,
          vibrato: { rate: 5, depth: 0.025, delay: 0.25 },
        },
      ),
      0.75,
    );
    return finishEffect(t.render(), 1.4, 0.8, 0.3);
  },

  /** A soft piano falling a minor third, and a sigh: Santa's heart sinks. */
  'sfx-sad': (): Float32Array => {
    const random = createRandom(43);
    const s = oneShotScore(1.5, 43);
    s.note(softPiano, 0, 0.5, n('E4'), { velocity: 0.7, send: 0.4 });
    s.note(softPiano, 0.55, 1.0, [n('C4'), n('G3')], { velocity: 0.65, send: 0.4 });
    const notes = s.render({ room: { rt60: 1.8, damping: 0.5 }, wet: 0.4, peak: 0.8, fade: 0.4 });
    const sigh = whoosh(0.8, 300, 140, random, 0.8);
    return finishEffect(
      new Timeline(1.5).at(0, notes).at(0.55, sigh, 0.25).render(),
      1.5,
      0.8,
      0.4,
    );
  },

  /** Rustling burlap and heavy thumps: presents are bundled into a sack. */
  'sfx-sack': (): Float32Array => {
    const random = createRandom(44);
    const t = new Timeline(1.3);
    const rustle = Float32Array.from({ length: samplesFor(1.2) }, () => whiteNoise(random));
    const shaped = filter(rustle, 'bandpass', 2500, 0.7);
    // A rustle is noise whose loudness flutters: a few slow random bumps.
    const bumps = Array.from({ length: 9 }, () => 0.2 + random() * 0.8);
    for (let i = 0; i < shaped.length; i += 1) {
      const u = (i / shaped.length) * (bumps.length - 1);
      const a = bumps[Math.floor(u)] ?? 0;
      const b = bumps[Math.min(bumps.length - 1, Math.floor(u) + 1)] ?? 0;
      shaped[i] = (shaped[i] ?? 0) * (a + (b - a) * (u % 1)) * 1.5;
    }
    t.at(0, shaped, 0.7);
    const thumps = oneShotScore(1.3, 44);
    [0.1, 0.5, 0.9].forEach((at, index) => {
      thumps.note(tom, at, 0.2, n('F2'), { velocity: 0.55 + index * 0.1, send: 0.1 });
    });
    t.at(0, thumps.render({ peak: 0.7, fade: 0.1 }), 0.8);
    return finishEffect(t.render(), 1.3, 0.8, 0.2);
  },

  /** Four crunching steps in deep snow. */
  'sfx-footsteps': (): Float32Array => {
    const random = createRandom(45);
    const t = new Timeline(2.4);
    [0.3, 0.9, 1.5, 2.1].forEach((at) => {
      const crunch = noiseBurst(0.12, random, { tau: 0.035, highpass: 1500, lowpass: 5000 });
      t.at(at, crunch, 0.8);
      t.at(at + 0.045, noiseBurst(0.1, random, { tau: 0.03, highpass: 1800, lowpass: 5500 }), 0.5);
      const thud = oneShotScore(0.2, 45);
      thud.note(tom, 0, 0.1, n('D2'), { velocity: 0.5, send: 0 });
      t.at(at, thud.render({ peak: 0.5, fade: 0.05 }), 0.5);
    });
    return finishEffect(t.render(), 2.4, 0.7, 0.2);
  },

  /** A heart beating — "ba-dum… ba-dum" — then a rising shimmer and a warm chord: his heart grows. */
  'sfx-heart': (): Float32Array => {
    const s = oneShotScore(2.6, 46);
    [0, 0.8].forEach((at) => {
      s.note(tom, at, 0.2, n('E2'), { velocity: 0.95, send: 0.15 });
      s.note(tom, at + 0.2, 0.2, n('E2'), { velocity: 0.6, send: 0.15 });
    });
    ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((name, index) => {
      s.note(glockenspiel, 1.3 + index * 0.1, 0.3, n(name), {
        velocity: 0.35 + index * 0.1,
        send: 0.5,
      });
    });
    s.note(pad, 1.4, 1.0, [n('C4'), n('E4'), n('G4'), n('D5')], { velocity: 0.7, send: 0.4 });
    s.note(bell, 2.0, 0.5, [n('C5'), n('G5')], { velocity: 0.5, send: 0.6 });
    return s.render({ room: { rt60: 2.0, damping: 0.4 }, wet: 0.4, peak: 0.9, fade: 0.5 });
  },

  /** A quick run of tiny bells: the windows light up. */
  'sfx-lights': (): Float32Array => {
    const s = oneShotScore(1.2, 47);
    ['C6', 'D6', 'E6', 'G6', 'A6', 'C7', 'A6', 'G6', 'E6', 'G6', 'C7'].forEach((name, index) => {
      s.note(index % 2 === 0 ? glockenspiel : musicBox, index * 0.07, 0.15, n(name), {
        velocity: 0.4 + (index % 3) * 0.1,
        send: 0.4,
      });
    });
    return s.render({ room: { rt60: 1.2, damping: 0.3 }, wet: 0.4, peak: 0.75, fade: 0.3 });
  },

  /** A whistle up, a boom, and the crackle of falling sparks. */
  'sfx-firework': (): Float32Array => {
    const random = createRandom(48);
    const t = new Timeline(1.5);
    t.at(
      0,
      slide(
        [
          [0, 600],
          [0.62, 3000],
        ],
        0.65,
        { wave: 'sine', attack: 0.05, release: 0.05 },
      ),
      0.28,
    );
    const boom = oneShotScore(0.8, 48);
    boom.note(tom, 0, 0.3, n('A1'), { velocity: 1, send: 0.2 });
    t.at(0.65, boom.render({ room: { rt60: 1.0, damping: 0.5 }, wet: 0.3, peak: 0.95, fade: 0.3 }));
    t.at(0.65, noiseBurst(0.4, random, { tau: 0.12, lowpass: 700 }), 0.8);
    for (let i = 0; i < 16; i += 1) {
      t.at(
        0.72 + random() * 0.7,
        noiseBurst(0.04, random, { tau: 0.01, highpass: 3000 }),
        0.25 + random() * 0.25,
      );
    }
    return finishEffect(t.render(), 1.5, 0.85, 0.3);
  },

  /** A rhythm of sleigh bells that swells and fades, dropping a little in pitch as it passes. */
  'sfx-sleigh-bells': (): Float32Array => {
    const random = createRandom(49);
    const seconds = 3.2;
    const t = new Timeline(seconds);
    const hits = 26;
    for (let i = 0; i < hits; i += 1) {
      const u = i / (hits - 1);
      const at = 0.05 + u * 2.7 + (random() - 0.5) * 0.03;
      const swell = Math.sin(Math.PI * u) ** 1.4;
      t.at(at, jingle(random, 1.04 - 0.08 * u), (0.3 + random() * 0.25) * swell);
    }
    return finishEffect(t.render(), seconds, 0.7, 0.4);
  },

  /** Wind over snow, as a loop: filtered noise whose pitch and loudness drift slowly, with a seamless seam. */
  'amb-wind': (): Float32Array => {
    const random = createRandom(50);
    const seconds = 8;
    const overlap = 1;
    const length = samplesFor(seconds + overlap);
    const noise = Float32Array.from({ length }, () => whiteNoise(random));
    // Every slow wobble completes whole turns in 8 s, so the start and the end of the loop agree.
    const wobble = (t: number, turns: number, phase: number) =>
      Math.sin((2 * Math.PI * turns * t) / seconds + phase);
    const swept = sweepFilter(
      noise,
      'bandpass',
      (t) => 520 + 180 * wobble(t, 1, 0) + 90 * wobble(t, 3, 1.3),
      0.9,
    );
    for (let i = 0; i < swept.length; i += 1) {
      const t = i / SAMPLE_RATE;
      const swell = 0.6 + 0.3 * wobble(t, 2, 0.5) + 0.1 * wobble(t, 5, 2);
      swept[i] = (swept[i] ?? 0) * swell * 2.4;
    }
    // Cross-fade the extra second onto the start, so the noise itself flows round the loop.
    const out = swept.slice(0, samplesFor(seconds));
    const fade = samplesFor(overlap);
    for (let i = 0; i < fade; i += 1) {
      const w = i / fade;
      const into = Math.sqrt(w);
      const away = Math.sqrt(1 - w);
      out[i] = (out[i] ?? 0) * into + (swept[samplesFor(seconds) + i] ?? 0) * away;
    }
    const peak = out.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    return out.map((v) => (v / (peak || 1)) * 0.5);
  },
};
