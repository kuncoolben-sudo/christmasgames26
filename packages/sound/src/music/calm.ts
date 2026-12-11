import { noteToMidi as n } from '../dsp/core';
import { bass, glockenspiel, musicBox, pad, pluck, shaker, tick } from '../instruments';
import { chord, melody, Score, type ChordQuality } from '../score';

type Progression = readonly (readonly [root: string, quality: ChordQuality])[];

/** A calm music-box tune for waiting in the lobby, and for the first part of the story. Original; C major; 24 s. */
export function lobby(): Float32Array {
  const s = new Score(80, 8, 4, 101);
  const chords: Progression = [
    ['C3', 'maj'],
    ['A2', 'min'],
    ['F2', 'maj'],
    ['G2', 'maj'],
  ];
  chords.forEach(([root, quality], index) => {
    const start = s.bar(index * 2);
    s.note(pad, start, 8, chord(root, quality), { velocity: 0.5, send: 0.5 });
    // Two bars of gentle arpeggio per chord: root, third, fifth, third (an octave above the pad).
    const tones = chord(root.replace(/\d/, '4'), quality);
    for (let bar = 0; bar < 2; bar += 1) {
      for (let step = 0; step < 8; step += 1) {
        const tone = tones[[0, 1, 2, 1, 0, 1, 2, 1][step] ?? 0] ?? tones[0] ?? n('C4');
        s.note(pluck, start + bar * 4 + step * 0.5, 0.4, tone + 12, { velocity: 0.3, send: 0.4 });
      }
      s.note(bass, start + bar * 4, 2, tones[0] ? tones[0] - 24 : n('C2'), {
        velocity: 0.45,
        send: 0.1,
      });
      s.note(bass, start + bar * 4 + 2, 2, tones[0] ? tones[0] - 24 : n('C2'), {
        velocity: 0.35,
        send: 0.1,
      });
    }
  });
  const tune = melody(
    `E5:1.5 G5:.5 A5:1 G5:1 | E5:2 D5:1 C5:1 |
     C5:1.5 E5:.5 A5:1 G5:1 | E5:2 C5:1 D5:1 |
     A5:1.5 C6:.5 A5:1 G5:1 | F5:2 A5:1 G5:1 |
     B5:1.5 D6:.5 B5:1 A5:1 | G5:3 r:1`,
  );
  s.play(musicBox, tune, { velocity: 0.6, send: 0.5 });
  s.note(glockenspiel, s.bar(3) + 3, 0.5, n('E6'), { velocity: 0.25, send: 0.6 });
  s.note(glockenspiel, s.bar(7) + 3, 0.5, n('G6'), { velocity: 0.25, send: 0.6 });
  return s.render({ room: { rt60: 2.2, damping: 0.4 }, wet: 0.4, loop: true, rms: 0.13 });
}

/** A light, bouncy "thinking" groove for the questions: plucked bass, woodblock ticks, a shaker. G major; 19.2 s. */
export function quiz(): Float32Array {
  const s = new Score(100, 8, 4, 102);
  const chords: Progression = [
    ['G2', 'maj'],
    ['E2', 'min'],
    ['C2', 'maj'],
    ['D2', 'maj'],
    ['G2', 'maj'],
    ['E2', 'min'],
    ['A2', 'min'],
    ['D2', 'maj'],
  ];
  chords.forEach(([root, quality], bar) => {
    const start = s.bar(bar);
    const notes = chord(root, quality);
    const rootNote = notes[0] ?? n('G2');
    s.note(pluck, start, 0.8, rootNote, { velocity: 0.5, send: 0.1 });
    s.note(pluck, start + 1.5, 0.4, rootNote + 7, { velocity: 0.4, send: 0.1 });
    s.note(pluck, start + 2, 0.8, rootNote, { velocity: 0.45, send: 0.1 });
    s.note(pluck, start + 3.5, 0.4, rootNote + 7, { velocity: 0.35, send: 0.1 });
    s.note(pad, start, 4, chord(root.replace(/\d/, '3'), quality), { velocity: 0.3, send: 0.4 });
    const upper = chord(root.replace(/\d/, '5'), quality);
    [0, 1, 2, 1, 2, 1, 0, 1].forEach((index, step) => {
      s.note(musicBox, start + step * 0.5, 0.3, upper[index] ?? n('G5'), {
        velocity: 0.22,
        send: 0.3,
      });
    });
  });
  for (let beat = 0; beat < s.beats; beat += 1) {
    s.note(tick, beat + 0.5, 0.05, n('D6'), { velocity: 0.22, send: 0.1 });
    s.note(shaker, beat, 0.05, n('C5'), { velocity: 0.12, send: 0 });
    s.note(shaker, beat + 0.5, 0.05, n('C5'), { velocity: 0.08, send: 0 });
  }
  return s.render({ room: { rt60: 1.0, damping: 0.4 }, wet: 0.25, loop: true, rms: 0.1 });
}
