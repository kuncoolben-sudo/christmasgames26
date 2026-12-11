import { createRandom, noteToMidi as n } from '../dsp/core';
import { bell, kick, pad, tick, tom } from '../instruments';
import { noiseBurst, slide, Timeline, whoosh } from '../effects';
import { oneShotScore } from '../score';
import { finishEffect } from './finish';

const hz = (name: string): number => 440 * 2 ** ((n(name) - 69) / 12);

/** The sounds of the Battle of Christmas. */
export const bossEffects = {
  /** Two deep drum hits under a dark, swelling chord and a distant bell: the Grinch is here. */
  'sfx-boss-sting': (): Float32Array => {
    const s = oneShotScore(2.2, 31);
    s.note(tom, 0, 0.3, n('A1'), { velocity: 1, send: 0.3 });
    s.note(tom, 0.5, 0.3, n('A1'), { velocity: 0.8, send: 0.3 });
    s.note(pad, 0, 1.5, [n('A2'), n('E3'), n('Bb3')], { velocity: 0.8, send: 0.4 });
    s.note(bell, 0.9, 1.0, n('Eb4'), { velocity: 0.45, send: 0.6 });
    return s.render({ room: { rt60: 2.4, damping: 0.55 }, wet: 0.4, peak: 0.88, fade: 0.4 });
  },

  /** A quick rush of air: baubles are thrown. */
  'sfx-throw': (): Float32Array => {
    const random = createRandom(32);
    return finishEffect(whoosh(0.45, 700, 2800, random), 0.45, 0.7, 0.12);
  },

  /** A bonk, a click and a spring: a bauble hits the Grinch. */
  'sfx-hit': (): Float32Array => {
    const random = createRandom(33);
    const s = oneShotScore(0.4, 33);
    s.note(tom, 0, 0.15, n('D3'), { velocity: 1, send: 0.05 });
    s.note(tick, 0, 0.05, n('G5'), { velocity: 0.6, send: 0 });
    const body = s.render({ peak: 0.9, fade: 0.1 });
    const spring = slide(
      [
        [0, 520],
        [0.25, 260],
      ],
      0.3,
      { wave: 'sine', attack: 0.005, release: 0.12, vibrato: { rate: 28, depth: 0.05, delay: 0 } },
    );
    const click = noiseBurst(0.05, random, { tau: 0.012, bandpass: { frequency: 1500, q: 1 } });
    return finishEffect(
      new Timeline(0.4).at(0, body).at(0.02, spring, 0.35).at(0, click, 0.5).render(),
      0.4,
      0.9,
      0.1,
    );
  },

  /** A thud, then a sliding "wah-wah-wah-waaah" of a trombone: the Grinch falls over. */
  'sfx-boss-down': (): Float32Array => {
    const random = createRandom(34);
    const s = oneShotScore(1.9, 34);
    s.note(kick, 0, 0.2, n('C2'), { velocity: 1, send: 0.1 });
    s.note(tom, 0, 0.3, n('D2'), { velocity: 0.9, send: 0.15 });
    const thud = s.render({ room: { rt60: 0.8, damping: 0.5 }, wet: 0.3, peak: 0.9, fade: 0.2 });
    const t = new Timeline(1.9).at(0, thud);
    t.at(0, whoosh(0.3, 900, 200, random), 0.35);
    const notes: readonly (readonly [number, number, string])[] = [
      [0.25, 0.28, 'G3'],
      [0.55, 0.28, 'F#3'],
      [0.85, 0.28, 'F3'],
      [1.15, 0.7, 'E3'],
    ];
    notes.forEach(([at, length, name], index) => {
      const last = index === notes.length - 1;
      t.at(
        at,
        slide(
          [
            [0, hz(name)],
            [length, hz(name) * (last ? 0.9 : 0.97)],
          ],
          length,
          {
            wave: 'saw',
            attack: 0.03,
            release: 0.06,
            brightness: 2.6,
            vibrato: last ? { rate: 5.5, depth: 0.02, delay: 0.15 } : undefined,
          },
        ),
        0.7,
      );
    });
    return finishEffect(t.render(), 1.9, 0.9, 0.3);
  },
};
