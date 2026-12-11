import { noteToMidi as n } from '../dsp/core';
import { glockenspiel, bell, musicBox, tick, tom } from '../instruments';
import { oneShotScore } from '../score';

/** The sounds of the quiz: a question, an answer arriving, the answers closing, the reveal. */
export const uiEffects = {
  /** Two rising bar-chimes (a fifth apart): a question has appeared. */
  'sfx-question': (): Float32Array => {
    const s = oneShotScore(0.7, 11);
    s.note(glockenspiel, 0, 0.3, n('E5'), { velocity: 0.8, send: 0.5 });
    s.note(glockenspiel, 0.12, 0.4, n('B5'), { velocity: 0.9, send: 0.5 });
    return s.render({ room: { rt60: 0.9, damping: 0.4 }, wet: 0.5, peak: 0.8, fade: 0.1 });
  },

  /** A small bright pop; the game plays it at a higher pitch for each team that has answered. */
  'sfx-answer-in': (): Float32Array => {
    const s = oneShotScore(0.25, 12);
    s.note(glockenspiel, 0, 0.1, n('C5'), { velocity: 0.8, send: 0.1 });
    s.note(tick, 0, 0.05, n('E6'), { velocity: 0.5, send: 0 });
    return s.render({ peak: 0.6, fade: 0.08 });
  },

  /** A soft, low thunk with a click: the answers are closed. */
  'sfx-lock': (): Float32Array => {
    const s = oneShotScore(0.5, 13);
    s.note(tom, 0, 0.2, n('C2'), { velocity: 0.9, send: 0.05 });
    s.note(tick, 0, 0.05, n('G6'), { velocity: 0.5, send: 0 });
    return s.render({ peak: 0.8, fade: 0.12 });
  },

  /** A sparkle running up the scale into a bright chord: the answer is shown. */
  'sfx-reveal': (): Float32Array => {
    const s = oneShotScore(1.6, 14);
    ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'E6'].forEach((name, index) => {
      s.note(glockenspiel, index * 0.07, 0.2, n(name), { velocity: 0.5 + index * 0.06, send: 0.4 });
    });
    s.note(bell, 0.55, 0.9, [n('C5'), n('E5'), n('G5'), n('C6')], { velocity: 0.55, send: 0.5 });
    s.note(musicBox, 0.6, 0.8, [n('G6'), n('E6')], { velocity: 0.4, send: 0.5 });
    return s.render({ room: { rt60: 1.6, damping: 0.35 }, wet: 0.45, peak: 0.85, fade: 0.25 });
  },
};
