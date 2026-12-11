import { noteToMidi as n } from '../dsp/core';
import { bass, brass, closedHat, kick, openHat, pad, pluck, snare, tom } from '../instruments';
import { chord, melody, Score, type ChordQuality } from '../score';

/** The Battle of Christmas: a driving, tense riff in A minor with four-on-the-floor drums and brass stabs. 120 BPM; 20 s. */
export function boss(): Float32Array {
  const s = new Score(120, 10, 4, 401);
  const harmony: readonly (readonly [string, ChordQuality])[] = [
    ['A', 'min'],
    ['A', 'min'],
    ['F', 'maj'],
    ['G', 'maj'],
    ['A', 'min'],
    ['A', 'min'],
    ['F', 'maj'],
    ['G', 'maj'],
    ['D', 'min'],
    ['E', 'maj'],
  ];
  harmony.forEach(([name, quality], bar) => {
    const start = s.bar(bar);
    const low = chord(`${name}2`, quality);
    const rootNote = low[0] ?? n('A2');
    const third = quality === 'min' ? 3 : 4;
    // Eighth-note bass: the root, with the third and the fifth peeking out near the end of the bar.
    [0, 0, 0, 0, 0, third, 0, 7].forEach((offset, step) => {
      s.note(pluck, start + step * 0.5, 0.4, rootNote + offset, { velocity: 0.6, send: 0.05 });
    });
    s.note(bass, start, 3.8, rootNote - 12, { velocity: 0.5, send: 0.05 });
    s.note(pad, start, 4, chord(`${name}3`, quality), { velocity: 0.32, send: 0.4 });
    const filling = bar === 3 || bar === 7 || bar === 9;
    for (let beat = 0; beat < 4; beat += 1) {
      if (!(filling && beat === 3))
        s.note(kick, start + beat, 0.2, 40, { velocity: 0.55, send: 0 });
    }
    s.note(snare, start + 1, 0.2, 40, { velocity: 0.45, send: 0.1 });
    s.note(snare, start + 3, 0.2, 40, { velocity: 0.45, send: 0.1 });
    for (let eighth = 0; eighth < 8; eighth += 1) {
      s.note(closedHat, start + eighth * 0.5, 0.05, 40, {
        velocity: eighth % 2 === 0 ? 0.2 : 0.12,
        send: 0,
      });
    }
    if (bar < 8) {
      for (const beat of [1.5, 3.5]) {
        s.note(brass, start + beat, 0.25, chord(`${name}3`, quality), {
          velocity: 0.38,
          send: 0.2,
        });
      }
    }
  });
  // The riff that carries the tune, on the second half's A minor, F and G bars.
  const riff = melody('A4:.5 C5:.5 E5:1 D5:.5 C5:.5 B4:1');
  const riffF = melody('A4:.5 C5:.5 F5:1 E5:.5 C5:.5 A4:1');
  const riffG = melody('B4:.5 D5:.5 G5:1 F5:.5 D5:.5 B4:1');
  s.playAt(pluck, riff, [s.bar(4), s.bar(5)], { velocity: 0.5, send: 0.2 });
  s.playAt(pluck, riffF, [s.bar(6)], { velocity: 0.5, send: 0.2 });
  s.playAt(pluck, riffG, [s.bar(7)], { velocity: 0.5, send: 0.2 });
  // Fills: toms at the end of bars 4 and 8, and a snare roll that builds through the last bar.
  for (const bar of [3, 7]) {
    [3, 3.25, 3.5, 3.75].forEach((offset, index) => {
      s.note(
        tom,
        s.bar(bar) + offset,
        0.2,
        [n('E3'), n('D3'), n('C3'), n('A2')][index] ?? n('A2'),
        {
          velocity: 0.55,
          send: 0.2,
        },
      );
    });
  }
  for (let i = 0; i < 16; i += 1) {
    s.note(snare, s.bar(9) + i * 0.25, 0.1, 40, { velocity: 0.2 + i * 0.03, send: 0.1 });
  }
  s.note(openHat, s.bar(9) + 3.75, 0.4, 70, { velocity: 0.4, send: 0.2 });
  return s.render({ room: { rt60: 1.2, damping: 0.5 }, wet: 0.2, loop: true, rms: 0.15 });
}
