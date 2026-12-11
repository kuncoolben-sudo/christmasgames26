import { noteToMidi as n } from '../dsp/core';
import {
  bass,
  brass,
  closedHat,
  glockenspiel,
  kick,
  musicBox,
  pluck,
  shaker,
  snare,
  tom,
} from '../instruments';
import { chord, melody, Score, shiftBy, transpose, type ChordQuality } from '../score';

/**
 * "Jingle Bells" (1857, public domain), lively, with an oom-pah bass, stabbed chords and sleigh-bell shakers.
 * C major; 128 BPM; 16 bars = 30 s.
 */
export function race(): Float32Array {
  const s = new Score(128, 16, 4, 301);
  const first = melody(
    `E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1.5 D4:.5 | E4:4 |
     F4:1 F4:1 F4:1.5 F4:.5 | F4:1 E4:1 E4:1 E4:.5 E4:.5 | E4:1 D4:1 D4:1 E4:1 | D4:2 G4:2`,
  );
  const second = melody(
    `E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1.5 D4:.5 | E4:4 |
     F4:1 F4:1 F4:1.5 F4:.5 | F4:1 E4:1 E4:1 E4:.5 E4:.5 | G4:1 G4:1 F4:1 D4:1 | C4:4`,
  );
  const lead = transpose(first, 12);
  s.play(glockenspiel, lead, { velocity: 0.55, send: 0.3 });
  s.play(musicBox, lead, { velocity: 0.45, send: 0.3 });
  const answer = shiftBy(second, s.bar(8));
  s.play(glockenspiel, transpose(answer, 12), { velocity: 0.5, send: 0.3 });
  s.play(brass, answer, { velocity: 0.4, send: 0.25 });

  const harmony: readonly (readonly [string, ChordQuality])[] = [
    ['C', 'maj'],
    ['C', 'maj'],
    ['C', 'maj'],
    ['C', 'maj'],
    ['F', 'maj'],
    ['C', 'maj'],
    ['G', 'dom7'],
    ['G', 'dom7'],
    ['C', 'maj'],
    ['C', 'maj'],
    ['C', 'maj'],
    ['C', 'maj'],
    ['F', 'maj'],
    ['C', 'maj'],
    ['G', 'dom7'],
    ['C', 'maj'],
  ];
  harmony.forEach(([name, quality], bar) => {
    const start = s.bar(bar);
    const low = chord(`${name}2`, quality);
    const mid = chord(`${name}3`, quality);
    const rootNote = low[0] ?? n('C2');
    s.note(bass, start, 1.8, rootNote, { velocity: 0.7, send: 0.1 });
    s.note(bass, start + 2, 1.8, rootNote + (name === 'G' ? 0 : 7), { velocity: 0.6, send: 0.1 });
    for (const beat of [1, 3])
      s.note(pluck, start + beat, 0.4, mid.slice(0, 3), { velocity: 0.35, send: 0.15 });
    s.note(kick, start, 0.2, 40, { velocity: 0.6, send: 0 });
    s.note(kick, start + 2, 0.2, 40, { velocity: 0.5, send: 0 });
    s.note(snare, start + 1, 0.2, 40, { velocity: 0.32, send: 0.1 });
    s.note(snare, start + 3, 0.2, 40, { velocity: 0.32, send: 0.1 });
    for (let eighth = 0; eighth < 8; eighth += 1) {
      s.note(closedHat, start + eighth * 0.5, 0.05, 40, {
        velocity: eighth % 2 === 0 ? 0.16 : 0.1,
        send: 0,
      });
    }
    s.note(shaker, start + 0.5, 0.05, 40, { velocity: 0.2, send: 0 });
    s.note(shaker, start + 2.5, 0.05, 40, { velocity: 0.2, send: 0 });
  });
  // A short snare roll leads into the repeat and into the loop.
  for (const bar of [7, 15]) {
    for (let i = 0; i < 4; i += 1) {
      s.note(snare, s.bar(bar) + 3 + i * 0.25, 0.1, 40, { velocity: 0.25 + i * 0.1, send: 0.1 });
    }
  }
  s.note(tom, s.bar(15) + 3.5, 0.2, n('G2'), { velocity: 0.6, send: 0.2 });
  return s.render({ room: { rt60: 1.0, damping: 0.4 }, wet: 0.2, loop: true, rms: 0.14 });
}
