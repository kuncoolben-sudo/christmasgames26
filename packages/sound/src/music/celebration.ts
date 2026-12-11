import { noteToMidi as n } from '../dsp/core';
import {
  bass,
  bell,
  brass,
  closedHat,
  glockenspiel,
  kick,
  musicBox,
  openHat,
  pluck,
  shaker,
  snare,
  tom,
} from '../instruments';
import { chord, melody, Score, shiftBy, transpose, type ChordQuality } from '../score';

/** "We Wish You a Merry Christmas" (traditional, public domain) as a waltz that grows into a celebration. G major; 120 BPM; 24 s. */
export function victory(): Float32Array {
  const s = new Score(120, 16, 3, 601);
  const tune = melody(
    `G4:1 G4:.5 A4:.5 G4:.5 F#4:.5 | E4:1 E4:1 E4:1 |
     A4:1 A4:.5 B4:.5 A4:.5 G4:.5 | F#4:1 D4:1 D4:1 |
     B4:1 B4:.5 C5:.5 B4:.5 A4:.5 | G4:1 E4:1 D4:.5 D4:.5 |
     E4:1 A4:1 F#4:1 | G4:2`,
  );
  const pickup = melody('D4:1');
  const firstPass = tune;
  const secondPass = shiftBy(tune, s.bar(8));
  // The pickup note of each pass sits on the last beat of the bar before it (the first one wraps round the loop).
  const pickups = [s.bar(8) - 1, s.bar(16) - 1];

  s.play(musicBox, firstPass, { velocity: 0.6, send: 0.4 });
  s.play(glockenspiel, transpose(firstPass, 12), { velocity: 0.3, send: 0.5 });
  s.play(brass, secondPass, { velocity: 0.5, send: 0.3 });
  s.play(musicBox, transpose(secondPass, 12), { velocity: 0.4, send: 0.4 });
  for (const at of pickups) {
    s.play(musicBox, shiftBy(pickup, at), { velocity: 0.55, send: 0.4 });
    if (at > s.bar(8)) s.play(brass, shiftBy(pickup, at), { velocity: 0.45, send: 0.3 });
  }

  const harmony: readonly (readonly [string, ChordQuality])[] = [
    ['G', 'maj'],
    ['C', 'maj'],
    ['D', 'maj'],
    ['G', 'maj'],
    ['C', 'maj'],
    ['G', 'maj'],
    ['D', 'dom7'],
    ['G', 'maj'],
  ];
  for (let pass = 0; pass < 2; pass += 1) {
    harmony.forEach(([name, quality], index) => {
      const start = s.bar(pass * 8 + index);
      const low = chord(`${name}2`, quality);
      const mid = chord(`${name}3`, quality);
      s.note(bass, start, 1.8, low[0] ?? n('G2'), { velocity: 0.65, send: 0.1 });
      for (const beat of [1, 2]) {
        s.note(pluck, start + beat, 0.4, mid.slice(0, 3), {
          velocity: 0.3 + pass * 0.06,
          send: 0.15,
        });
      }
      s.note(shaker, start + 1.5, 0.05, 40, { velocity: 0.16, send: 0 });
      if (pass === 1) {
        s.note(kick, start, 0.2, 40, { velocity: 0.5, send: 0 });
        s.note(snare, start + 1, 0.2, 40, { velocity: 0.25, send: 0.1 });
        s.note(snare, start + 2, 0.2, 40, { velocity: 0.25, send: 0.1 });
        for (let eighth = 0; eighth < 6; eighth += 1) {
          s.note(closedHat, start + eighth * 0.5, 0.05, 40, {
            velocity: eighth % 2 === 0 ? 0.16 : 0.1,
            send: 0,
          });
        }
      }
    });
  }
  s.note(openHat, s.bar(8), 0.5, 70, { velocity: 0.4, send: 0.2 });
  s.note(bell, s.bar(8), 2, [n('G5'), n('D6')], { velocity: 0.35, send: 0.5 });
  s.note(tom, s.bar(15) + 2, 0.2, n('G2'), { velocity: 0.5, send: 0.2 });
  return s.render({ room: { rt60: 1.6, damping: 0.35 }, wet: 0.3, loop: true, rms: 0.14 });
}
