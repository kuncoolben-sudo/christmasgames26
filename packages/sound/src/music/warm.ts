import { noteToMidi as n } from '../dsp/core';
import { bass, bell, glockenspiel, musicBox, pad, softPiano } from '../instruments';
import { chord, melody, shiftBy, transpose, Score, type ChordQuality } from '../score';

/**
 * Forgiveness: a lullaby in 3/4 whose first phrase is the opening of "Silent Night" (1818, public domain), then a
 * gentle answer of its own, over a warm pad. C major; 60 BPM; 8 bars = 24 s.
 */
export function ending(): Float32Array {
  const s = new Score(60, 8, 3, 501);
  const harmony: readonly (readonly [string, ChordQuality])[] = [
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
    s.note(pad, start, 3, chord(`${name}3`, quality), { velocity: 0.45, send: 0.5 });
    s.note(bass, start, 2.8, chord(`${name}2`, quality)[0] ?? n('C2'), {
      velocity: 0.4,
      send: 0.1,
    });
    s.note(softPiano, start + 1, 0.8, chord(`${name}4`, quality)[1] ?? n('E4'), {
      velocity: 0.18,
      send: 0.4,
    });
    s.note(softPiano, start + 2, 0.8, chord(`${name}4`, quality)[2] ?? n('G4'), {
      velocity: 0.16,
      send: 0.4,
    });
  });
  const tune = melody(
    `G4:1.5 A4:.5 G4:1 | E4:3 | G4:1.5 A4:.5 G4:1 | E4:3 |
     A4:1.5 C5:.5 A4:1 | E4:1.5 G4:.5 C5:1 | B4:1.5 D5:.5 B4:1 | C5:3`,
  );
  s.play(musicBox, tune, { velocity: 0.6, send: 0.5 });
  s.play(glockenspiel, transpose(shiftBy(tune.slice(8), 0), 12), { velocity: 0.22, send: 0.6 });
  s.note(bell, s.bar(3) + 1, 1.5, n('E5'), { velocity: 0.3, send: 0.6 });
  s.note(bell, s.bar(7) + 1, 1.5, n('G5'), { velocity: 0.3, send: 0.6 });
  return s.render({ room: { rt60: 2.6, damping: 0.4 }, wet: 0.45, loop: true, rms: 0.12 });
}
