import { noteToMidi as n } from '../dsp/core';
import { bell, glockenspiel, pad, pluck, softPiano, tom } from '../instruments';
import { chord, melody, Score } from '../score';

/** The Grinch's scheme: a low drone, a heartbeat, and a creeping bass line that slips a semitone out of key. A minor; 16 s. */
export function storyDark(): Float32Array {
  const s = new Score(60, 4, 4, 201);
  s.note(pad, 0, 8, [n('A2'), n('E3'), n('A3'), n('C4')], { velocity: 0.6, send: 0.5 });
  s.note(pad, 8, 4, [n('Bb2'), n('F3'), n('Bb3'), n('D4')], { velocity: 0.6, send: 0.5 });
  s.note(pad, 12, 4, [n('E2'), n('B2'), n('E3'), n('G#3')], { velocity: 0.6, send: 0.5 });
  const crawlA = melody('A2:.5 r:.5 C3:.5 r:.5 Eb3:.5 r:.5 E3:1');
  const crawlBb = melody('Bb2:.5 r:.5 D3:.5 r:.5 Gb3:.5 r:.5 F3:1');
  const crawlE = melody('E2:.5 r:.5 G#2:.5 r:.5 B2:.5 r:.5 B2:1');
  s.playAt(pluck, crawlA, [s.bar(0), s.bar(1)], { velocity: 0.55, send: 0.2 });
  s.playAt(pluck, crawlBb, [s.bar(2)], { velocity: 0.55, send: 0.2 });
  s.playAt(pluck, crawlE, [s.bar(3)], { velocity: 0.55, send: 0.2 });
  for (let bar = 0; bar < 4; bar += 1) {
    s.note(tom, s.bar(bar), 0.3, n('A1'), { velocity: 0.6, send: 0.2 });
    s.note(tom, s.bar(bar) + 0.7, 0.3, n('A1'), { velocity: 0.4, send: 0.2 });
  }
  s.note(glockenspiel, 6, 0.5, n('E6'), { velocity: 0.3, send: 0.7 });
  s.note(glockenspiel, 10, 0.5, n('Bb5'), { velocity: 0.3, send: 0.7 });
  s.note(bell, 14, 1, n('Eb5'), { velocity: 0.3, send: 0.7 });
  return s.render({ room: { rt60: 3.0, damping: 0.6 }, wet: 0.5, loop: true, rms: 0.12 });
}

/** Santa, left with nothing: a slow minor tune on a soft piano over a warm pad. A minor; 16 s. */
export function storySad(): Float32Array {
  const s = new Score(60, 4, 4, 202);
  const bars = [
    ['A2', 'min'],
    ['F2', 'maj'],
    ['D2', 'min'],
    ['E2', 'dom7'],
  ] as const;
  bars.forEach(([root, quality], bar) => {
    const start = s.bar(bar);
    const notes = chord(root, quality);
    s.note(pad, start, 4, chord(root.replace(/\d/, '3'), quality), { velocity: 0.5, send: 0.5 });
    const rootNote = notes[0] ?? n('A2');
    [0, 1, 2, 3].forEach((beat) => {
      const pitch = [rootNote + 12, rootNote + 19, rootNote + 24, rootNote + 19][beat] ?? rootNote;
      s.note(softPiano, start + beat, 1, pitch, { velocity: 0.3, send: 0.4 });
    });
  });
  const tune = melody(
    `A4:1.5 C5:.5 E5:2 | F5:1.5 E5:.5 C5:2 |
     D5:1.5 F5:.5 A5:2 | G#5:2 E5:1.5 r:.5`,
  );
  s.play(softPiano, tune, { velocity: 0.55, send: 0.5 });
  return s.render({ room: { rt60: 2.4, damping: 0.5 }, wet: 0.45, loop: true, rms: 0.11 });
}
