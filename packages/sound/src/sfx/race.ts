import { createRandom, noteToMidi as n } from '../dsp/core';
import { bell, brass, closedHat, glockenspiel, openHat, tick, tom } from '../instruments';
import { jingle, noiseBurst, Timeline, whoosh } from '../effects';
import { oneShotScore } from '../score';
import { finishEffect } from './finish';

/** The sounds of the race and of winning. */
export const raceEffects = {
  /** Two bells and a long one, with sleigh bells and a rush of wind: and they're off. */
  'sfx-race-start': (): Float32Array => {
    const random = createRandom(21);
    const s = oneShotScore(1.8, 21);
    s.note(bell, 0, 0.3, n('C5'), { velocity: 0.7, send: 0.3 });
    s.note(bell, 0.45, 0.3, n('C5'), { velocity: 0.7, send: 0.3 });
    s.note(bell, 0.9, 0.9, [n('G5'), n('G4')], { velocity: 0.85, send: 0.4 });
    const bells = s.render({ room: { rt60: 1.2, damping: 0.4 }, wet: 0.35, peak: 0.8, fade: 0.2 });
    const t = new Timeline(1.8).at(0, bells);
    t.at(0.85, whoosh(0.8, 500, 3200, random), 0.55);
    for (let i = 0; i < 8; i += 1) t.at(0.9 + i * 0.09, jingle(random), 0.45 - i * 0.03);
    return finishEffect(t.render(), 1.8, 0.85, 0.25);
  },

  /** A quick brass run up and a bright chord: the reindeer have arrived. */
  'sfx-race-finish': (): Float32Array => {
    const s = oneShotScore(1.4, 22);
    ['G4', 'C5', 'E5', 'G5'].forEach((name, index) => {
      s.note(brass, index * 0.09, 0.08, n(name), { velocity: 0.6, send: 0.25 });
    });
    s.note(brass, 0.45, 0.7, [n('C4'), n('E4'), n('G4'), n('C5')], { velocity: 0.55, send: 0.3 });
    s.note(bell, 0.45, 0.8, n('C6'), { velocity: 0.5, send: 0.4 });
    s.note(openHat, 0.45, 0.4, 70, { velocity: 0.4, send: 0.2 });
    return s.render({ room: { rt60: 1.4, damping: 0.4 }, wet: 0.35, peak: 0.85, fade: 0.25 });
  },

  /** A drum roll and a fanfare: ta-ta-ta-TAAA, then the final chord. */
  'sfx-victory': (): Float32Array => {
    const s = oneShotScore(2.4, 23);
    [0, 0.12, 0.24].forEach((at, index) => {
      s.note(tom, at, 0.1, n('G2'), { velocity: 0.45 + index * 0.15, send: 0.15 });
    });
    [
      [0.35, 0.14, 'C5'],
      [0.53, 0.14, 'C5'],
      [0.71, 0.14, 'C5'],
      [0.89, 0.5, 'E5'],
    ].forEach(([at, length, name]) => {
      s.note(brass, Number(at), Number(length), n(String(name)), { velocity: 0.7, send: 0.3 });
    });
    s.note(brass, 1.45, 0.85, [n('G4'), n('C5'), n('E5'), n('G5')], { velocity: 0.7, send: 0.3 });
    s.note(bell, 1.45, 0.9, [n('C6'), n('G5')], { velocity: 0.55, send: 0.5 });
    s.note(openHat, 1.45, 0.4, 70, { velocity: 0.5, send: 0.2 });
    return s.render({ room: { rt60: 1.8, damping: 0.4 }, wet: 0.35, peak: 0.88, fade: 0.3 });
  },

  /** A pop and a shower of glitter. */
  'sfx-confetti': (): Float32Array => {
    const random = createRandom(24);
    const s = oneShotScore(1.0, 24);
    s.note(tom, 0, 0.1, n('A3'), { velocity: 0.5, send: 0.1 });
    const glitter = ['C6', 'D6', 'E6', 'G6', 'A6', 'C7'];
    for (let i = 0; i < 10; i += 1) {
      const at = 0.1 + random() * 0.7;
      const name = glitter[Math.floor(random() * glitter.length)] ?? 'C6';
      s.note(i % 3 === 0 ? tick : glockenspiel, at, 0.1, n(name), {
        velocity: 0.25 + random() * 0.25,
        send: 0.3,
      });
    }
    s.note(closedHat, 0.02, 0.05, 70, { velocity: 0.4, send: 0 });
    const body = s.render({ room: { rt60: 0.8, damping: 0.3 }, wet: 0.3, peak: 0.7, fade: 0.2 });
    const pop = noiseBurst(0.08, random, { tau: 0.015, bandpass: { frequency: 1200, q: 1 } });
    return finishEffect(new Timeline(1.0).at(0, body).at(0, pop, 0.7).render(), 1.0, 0.75, 0.2);
  },
};
