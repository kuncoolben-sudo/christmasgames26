import { noteToMidi as n } from '../dsp/core';
import {
  bass,
  brass,
  closedHat,
  kick,
  openHat,
  pad,
  pluck,
  shaker,
  snare,
  softPiano,
  tick,
  tom,
} from '../instruments';
import { chord, melody, Score, shiftBy, transpose, type ChordQuality } from '../score';

/**
 * Game 2's music (the New Year Countdown Race, `docs/GDD_NEW_YEAR.md`): the same moments as game 1's, with nothing that
 * sounds of Christmas — no sleigh bells, no music box, no glockenspiel, no carols. Piano, strings, brass, plucks and
 * drums instead.
 */

type Progression = readonly (readonly [root: string, quality: ChordQuality])[];

/** Waiting for midnight: a warm, unhurried piano over soft strings. Original; F major; 80 BPM; 8 bars = 24 s. */
export function newYearLobby(): Float32Array {
  const s = new Score(80, 8, 4, 701);
  const chords: Progression = [
    ['F3', 'maj7'],
    ['D3', 'min7'],
    ['Bb2', 'maj7'],
    ['C3', 'dom7'],
    ['F3', 'maj7'],
    ['A2', 'min7'],
    ['Bb2', 'maj7'],
    ['C3', 'sus4'],
  ];
  chords.forEach(([root, quality], bar) => {
    const start = s.bar(bar);
    const tones = chord(root, quality);
    s.note(pad, start, 4, tones, { velocity: 0.4, send: 0.5 });
    const rootNote = tones[0] ?? n('F3');
    s.note(bass, start, 2.5, rootNote - 12, { velocity: 0.45, send: 0.1 });
    s.note(bass, start + 2.5, 1.5, rootNote - 5, { velocity: 0.3, send: 0.1 });
    // Broken chords on the piano, in the middle of the keyboard.
    [0, 2, 1, 3, 2, 1].forEach((index, step) => {
      const tone = (tones[index] ?? rootNote) + 12;
      s.note(softPiano, start + step * (4 / 6), 0.9, tone, { velocity: 0.28, send: 0.45 });
    });
  });
  const tune = melody(
    `A5:1.5 G5:.5 F5:1 C5:1 | D5:2 F5:1 E5:1 |
     D5:1.5 C5:.5 Bb4:1 D5:1 | C5:3 r:1 |
     A5:1.5 G5:.5 F5:1 A5:1 | C6:2 A5:1 G5:1 |
     F5:1.5 G5:.5 A5:1 Bb5:1 | G5:3 r:1`,
  );
  s.play(softPiano, tune, { velocity: 0.5, send: 0.45 });
  // Two soft ticks of the clock at the end of each half: the countdown is coming.
  for (const bar of [3, 7]) {
    s.note(tick, s.bar(bar) + 3, 0.05, n('E6'), { velocity: 0.18, send: 0.3 });
    s.note(tick, s.bar(bar) + 3.5, 0.05, n('B5'), { velocity: 0.14, send: 0.3 });
  }
  return s.render({ room: { rt60: 2.0, damping: 0.45 }, wet: 0.38, loop: true, rms: 0.13 });
}

/** A light "thinking" groove under the questions: piano stabs, a clock's tick, a shaker. Original; D major; 100 BPM; 19.2 s. */
export function newYearQuiz(): Float32Array {
  const s = new Score(100, 8, 4, 702);
  const chords: Progression = [
    ['D3', 'maj'],
    ['B2', 'min'],
    ['G2', 'maj'],
    ['A2', 'maj'],
    ['D3', 'maj'],
    ['F#2', 'min'],
    ['G2', 'maj'],
    ['A2', 'sus4'],
  ];
  chords.forEach(([root, quality], bar) => {
    const start = s.bar(bar);
    const tones = chord(root, quality);
    const rootNote = tones[0] ?? n('D3');
    s.note(pluck, start, 0.8, rootNote - 12, { velocity: 0.5, send: 0.1 });
    s.note(pluck, start + 1.5, 0.4, rootNote - 5, { velocity: 0.38, send: 0.1 });
    s.note(pluck, start + 2, 0.8, rootNote - 12, { velocity: 0.45, send: 0.1 });
    s.note(pluck, start + 3.5, 0.4, rootNote - 5, { velocity: 0.33, send: 0.1 });
    const upper = chord(root.replace(/\d/, '4'), quality);
    for (const beat of [0.5, 2.5]) {
      s.note(softPiano, start + beat, 0.35, upper, { velocity: 0.22, send: 0.3 });
    }
    s.note(pad, start, 4, tones, { velocity: 0.22, send: 0.4 });
  });
  for (let beat = 0; beat < s.beats; beat += 1) {
    s.note(tick, beat, 0.05, beat % 2 === 0 ? n('E6') : n('B5'), { velocity: 0.2, send: 0.1 });
    s.note(shaker, beat + 0.5, 0.05, n('C5'), { velocity: 0.1, send: 0 });
  }
  return s.render({ room: { rt60: 1.0, damping: 0.4 }, wet: 0.22, loop: true, rms: 0.1 });
}

/**
 * The race through the block town: an upbeat party groove — four-on-the-floor drums, a brass hook and bouncing plucks.
 * Original; G major; 128 BPM; 16 bars = 30 s.
 */
export function newYearRace(): Float32Array {
  const s = new Score(128, 16, 4, 703);
  const harmony: Progression = [
    ['G', 'maj'],
    ['D', 'maj'],
    ['E', 'min'],
    ['C', 'maj'],
  ];
  const hook = melody(
    `D5:.5 D5:.5 B4:.5 D5:1 E5:.5 D5:1 | r:.5 B4:.5 A4:.5 G4:.5 A4:1 B4:1 |
     B4:.5 B4:.5 G4:.5 B4:1 C5:.5 B4:1 | r:.5 A4:.5 G4:.5 E4:.5 G4:2`,
  );
  const answer = melody(
    `G5:.5 G5:.5 F#5:.5 D5:1 E5:.5 D5:1 | r:.5 B4:.5 D5:.5 E5:.5 F#5:1 D5:1 |
     E5:.5 E5:.5 D5:.5 B4:1 C5:.5 B4:1 | r:.5 A4:.5 B4:.5 A4:.5 G4:2`,
  );
  for (const at of [0, 8]) {
    s.play(brass, shiftBy(hook, s.bar(at)), { velocity: 0.45, send: 0.25 });
    s.play(pluck, transpose(shiftBy(hook, s.bar(at)), 12), { velocity: 0.25, send: 0.25 });
  }
  for (const at of [4, 12]) {
    s.play(brass, shiftBy(answer, s.bar(at)), { velocity: 0.45, send: 0.25 });
    s.play(softPiano, shiftBy(answer, s.bar(at)), { velocity: 0.35, send: 0.25 });
  }
  for (let bar = 0; bar < 16; bar += 1) {
    const [name, quality] = harmony[bar % 4] ?? ['G', 'maj'];
    const start = s.bar(bar);
    const low = chord(`${name}2`, quality);
    const rootNote = low[0] ?? n('G2');
    // Octave-jumping bass on the off-beats, the dance-floor way.
    for (let eighth = 0; eighth < 8; eighth += 1) {
      s.note(bass, start + eighth * 0.5, 0.4, rootNote + (eighth % 2 === 0 ? 0 : 12), {
        velocity: eighth % 2 === 0 ? 0.55 : 0.4,
        send: 0.05,
      });
    }
    s.note(pad, start, 4, chord(`${name}3`, quality), { velocity: 0.25, send: 0.35 });
    for (let beat = 0; beat < 4; beat += 1) {
      s.note(kick, start + beat, 0.2, 40, { velocity: 0.6, send: 0 });
      s.note(openHat, start + beat + 0.5, 0.1, 40, { velocity: 0.14, send: 0 });
    }
    s.note(snare, start + 1, 0.2, 40, { velocity: 0.35, send: 0.1 });
    s.note(snare, start + 3, 0.2, 40, { velocity: 0.35, send: 0.1 });
    for (let sixteenth = 0; sixteenth < 16; sixteenth += 1) {
      s.note(closedHat, start + sixteenth * 0.25, 0.04, 40, {
        velocity: sixteenth % 2 === 0 ? 0.09 : 0.05,
        send: 0,
      });
    }
  }
  // A fill of toms leads into the second half and into the loop.
  for (const bar of [7, 15]) {
    [n('G3'), n('E3'), n('C3'), n('A2')].forEach((pitch, i) => {
      s.note(tom, s.bar(bar) + 3 + i * 0.25, 0.2, pitch, { velocity: 0.45 + i * 0.08, send: 0.2 });
    });
  }
  return s.render({ room: { rt60: 0.9, damping: 0.4 }, wet: 0.18, loop: true, rms: 0.14 });
}

/**
 * The podium: "Auld Lang Syne" (traditional, public domain), sung at midnight all over the world, as a warm and festive
 * celebration — piano first, then brass and strings with a gentle beat. F major; 120 BPM; 16 bars = 32 s.
 */
export function newYearVictory(): Float32Array {
  const s = new Score(120, 16, 4, 704);
  const verse = melody(
    `F4:1.5 F4:.5 F4:1 A4:1 | G4:1.5 F4:.5 G4:1 A4:1 | F4:1.5 F4:.5 A4:1 C5:1 | D5:3 D5:1 |
     C5:1.5 A4:.5 A4:1 F4:1 | G4:1.5 F4:.5 G4:1 A4:1 | F4:1.5 D4:.5 D4:1 C4:1 | F4:3 D5:1`,
  );
  const chorus = melody(
    `C5:1.5 A4:.5 A4:1 F4:1 | G4:1.5 F4:.5 G4:1 D5:1 | C5:1.5 A4:.5 A4:1 C5:1 | D5:3 F5:1 |
     C5:1.5 A4:.5 A4:1 F4:1 | G4:1.5 F4:.5 G4:1 A4:1 | F4:1.5 D4:.5 D4:1 C4:1 | F4:3 C4:1`,
  );
  const chorusAt = shiftBy(chorus, s.bar(8));
  s.play(softPiano, transpose(verse, 12), { velocity: 0.5, send: 0.4 });
  s.play(brass, chorusAt, { velocity: 0.5, send: 0.3 });
  s.play(softPiano, transpose(chorusAt, 12), { velocity: 0.35, send: 0.4 });

  const harmony: Progression = [
    ['F', 'maj'],
    ['C', 'dom7'],
    ['F', 'maj'],
    ['Bb', 'maj'],
    ['F', 'maj'],
    ['C', 'dom7'],
    ['D', 'min'],
    ['F', 'maj'],
  ];
  for (let bar = 0; bar < 16; bar += 1) {
    const [name, quality] = harmony[bar % 8] ?? ['F', 'maj'];
    const start = s.bar(bar);
    const low = chord(`${name}2`, quality);
    const rootNote = low[0] ?? n('F2');
    const second = bar >= 8;
    s.note(pad, start, 4, chord(`${name}3`, quality), { velocity: second ? 0.4 : 0.3, send: 0.5 });
    s.note(bass, start, 1.8, rootNote, { velocity: 0.55, send: 0.1 });
    s.note(bass, start + 2, 1.8, rootNote + 7, { velocity: 0.45, send: 0.1 });
    for (const beat of [1, 3]) {
      s.note(pluck, start + beat, 0.4, chord(`${name}4`, quality).slice(0, 3), {
        velocity: 0.25,
        send: 0.2,
      });
    }
    if (second) {
      s.note(kick, start, 0.2, 40, { velocity: 0.5, send: 0 });
      s.note(kick, start + 2, 0.2, 40, { velocity: 0.45, send: 0 });
      s.note(snare, start + 1, 0.2, 40, { velocity: 0.25, send: 0.1 });
      s.note(snare, start + 3, 0.2, 40, { velocity: 0.25, send: 0.1 });
      for (let eighth = 0; eighth < 8; eighth += 1) {
        s.note(closedHat, start + eighth * 0.5, 0.05, 40, { velocity: 0.08, send: 0 });
      }
    }
  }
  s.note(tom, s.bar(7) + 3.5, 0.2, n('C3'), { velocity: 0.5, send: 0.2 });
  return s.render({ room: { rt60: 1.6, damping: 0.4 }, wet: 0.3, loop: true, rms: 0.14 });
}
