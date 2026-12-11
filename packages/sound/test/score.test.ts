import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE, createRandom, peakOf, rmsOf, samplesFor } from '../src/dsp/core';
import { Timeline, jingle, noiseBurst, slide, whoosh } from '../src/effects';
import { VOICES, bell, musicBox, snare, tick, type VoiceName } from '../src/instruments';
import { Score, chord, melody, oneShotScore, shiftBy, transpose } from '../src/score';
import { MAX_EFFECT_RMS, finishEffect } from '../src/sfx/finish';
import { allFinite } from '../src/dsp/analysis';

describe('melody()', () => {
  it('reads notes, chords and rests with their lengths in beats', () => {
    const events = melody('E4:1 G4+B4:2 r:1 | C5:0.5');
    expect(events).toEqual([
      { beat: 0, duration: 1, pitches: [64] },
      { beat: 1, duration: 2, pitches: [67, 71] },
      { beat: 3, duration: 1, pitches: [] },
      { beat: 4, duration: 0.5, pitches: [72] },
    ]);
  });

  it('takes one beat when no length is written, and starts where it is told to', () => {
    expect(melody('C4 D4', 8)).toEqual([
      { beat: 8, duration: 1, pitches: [60] },
      { beat: 9, duration: 1, pitches: [62] },
    ]);
  });

  it('ignores extra spaces, line breaks and bar lines', () => {
    expect(melody('  C4:1 \n | \t D4:1  ')).toHaveLength(2);
    expect(melody('')).toEqual([]);
  });

  it.each(['X4:1', 'C4:0', 'C4:-1', 'C4:abc', 'C4+H4:1', 'R:1'])(
    'throws for the typo "%s" instead of letting it reach a file',
    (token) => {
      expect(() => melody(token)).toThrow();
    },
  );
});

describe('phrases', () => {
  it('shifts and transposes without touching the original', () => {
    const phrase = melody('C4:1 E4:1');
    const later = shiftBy(phrase, 4);
    const higher = transpose(phrase, 12);
    expect(later.map((e) => e.beat)).toEqual([4, 5]);
    expect(higher.map((e) => e.pitches)).toEqual([[72], [76]]);
    expect(phrase.map((e) => e.beat)).toEqual([0, 1]);
    expect(phrase.map((e) => e.pitches)).toEqual([[60], [64]]);
  });

  it('builds chords from a root and a quality', () => {
    expect(chord('C3', 'maj')).toEqual([48, 52, 55]);
    expect(chord('A2', 'min7')).toEqual([45, 48, 52, 55]);
    expect(chord('G2', 'dom7')).toEqual([43, 47, 50, 53]);
    expect(chord('C3', 'add9')).toEqual([48, 52, 55, 62]);
    expect(chord('B2', 'dim')).toEqual([47, 50, 53]);
  });
});

describe('Score', () => {
  it('knows its length from the tempo and the number of bars', () => {
    const score = new Score(120, 2); // 2 bars of 4 beats at 120 BPM
    expect(score.seconds).toBeCloseTo(4, 9);
    expect(score.beats).toBeCloseTo(8, 9);
    expect(score.bar(2)).toBe(8);
    expect(new Score(90, 3, 3).bar(2)).toBe(6);
    expect(oneShotScore(2).seconds).toBeCloseTo(2, 9);
    expect(oneShotScore(2).beats).toBeCloseTo(2, 9);
  });

  it('renders exactly the length of its bars, whatever rings past the end', () => {
    const score = new Score(120, 1);
    score.note(bell, 3, 8, 72); // a bell struck on the last beat and left to ring
    expect(score.render({ room: { rt60: 2, damping: 0.3 } })).toHaveLength(samplesFor(2));
    expect(score.render({ loop: true })).toHaveLength(samplesFor(2));
  });

  it('renders silence for an empty score and for rests', () => {
    const empty = new Score(120, 1).render();
    expect(peakOf(empty)).toBe(0);
    const rests = new Score(120, 1);
    rests.play(musicBox, melody('r:2 r:2'));
    expect(peakOf(rests.render())).toBe(0);
  });

  it('brings music to the loudness asked for', () => {
    const score = new Score(120, 2);
    score.play(musicBox, melody('C5:1 E5:1 G5:1 E5:1 C5:2 r:2'), { velocity: 0.6 });
    const out = score.render({ rms: 0.1 });
    expect(rmsOf(out)).toBeGreaterThan(0.085);
    expect(rmsOf(out)).toBeLessThanOrEqual(0.1 + 1e-6);
    expect(allFinite(out)).toBe(true);
  });

  it('keeps an effect under its peak and under the average-loudness ceiling', () => {
    const score = oneShotScore(1);
    score.note(tick, 0.1, 0.1, 80, { velocity: 0.8 });
    const click = score.render({ peak: 0.5 });
    expect(peakOf(click)).toBeCloseTo(0.5, 2);

    const held = oneShotScore(1);
    held.note(bell, 0, 1, 72, { velocity: 1 });
    held.note(bell, 0, 1, 76, { velocity: 1 });
    held.note(bell, 0, 1, 79, { velocity: 1 });
    const long = held.render({ peak: 0.9 });
    expect(rmsOf(long)).toBeLessThanOrEqual(MAX_EFFECT_RMS + 1e-6);
    expect(peakOf(long)).toBeLessThanOrEqual(0.9);
  });

  it('ends a one-shot at silence', () => {
    const score = new Score(120, 1);
    score.note(bell, 0, 4, 72);
    const out = score.render();
    expect(Math.abs(out[out.length - 1] ?? 1)).toBe(0);
  });

  it('folds the ring-out of a loop back onto its start, so the seam is not an edge', () => {
    const build = () => {
      const score = new Score(120, 1);
      score.note(bell, 3, 3, 76, { send: 0 }); // starts on the last beat, rings over the end
      return score;
    };
    const head = SAMPLE_RATE / 4;
    const once = build().render();
    const looped = build().render({ loop: true });
    expect(peakOf(once.subarray(0, head))).toBe(0); // a one-shot begins in silence …
    expect(peakOf(looped.subarray(0, head))).toBeGreaterThan(0.05); // … a loop carries the tail across the seam
  });

  it('is deterministic, and the seed changes the noisy voices', () => {
    const make = (seed: number) => {
      const score = new Score(120, 1, 4, seed);
      score.note(snare, 0, 0.5, 60, { velocity: 0.9 });
      return score.render();
    };
    expect(Array.from(make(7))).toEqual(Array.from(make(7)));
    expect(Array.from(make(7))).not.toEqual(Array.from(make(8)));
  });

  it('plays a phrase once or at several places', () => {
    const phrase = melody('C5:1');
    const single = new Score(120, 2);
    single.play(bell, phrase);
    const twice = new Score(120, 2);
    twice.playAt(bell, phrase, [0, 4]);
    const a = single.render({ rms: 0.1 });
    const b = twice.render({ rms: 0.1 });
    const half = samplesFor(2);
    // How much louder the first bar is than the second: a lot for one note, about equal for the same note twice.
    const lean = (out: Float32Array) => rmsOf(out.subarray(0, half)) / rmsOf(out.subarray(half));
    expect(lean(a)).toBeGreaterThan(2.5);
    expect(lean(b)).toBeGreaterThan(0.7);
    expect(lean(b)).toBeLessThan(1.5);
  });
});

describe('instruments', () => {
  const NAMES = Object.keys(VOICES) as VoiceName[];

  it.each(NAMES)('%s makes finite, bounded, audible, non-empty samples', (name) => {
    const voice = VOICES[name];
    const samples = voice(440, 0.4, 0.7, createRandom(1));
    expect(samples.length).toBeGreaterThan(SAMPLE_RATE * 0.02);
    expect(allFinite(samples)).toBe(true);
    expect(peakOf(samples)).toBeGreaterThan(0.005);
    expect(peakOf(samples)).toBeLessThan(2);
  });

  it.each(NAMES)('%s plays harder notes louder', (name) => {
    const voice = VOICES[name];
    const soft = peakOf(voice(330, 0.3, 0.3, createRandom(2)));
    const hard = peakOf(voice(330, 0.3, 0.9, createRandom(2)));
    expect(hard).toBeGreaterThan(soft);
  });

  it.each(NAMES)('%s survives the lowest and the highest notes', (name) => {
    const voice = VOICES[name];
    for (const hz of [27.5, 4186, 14000]) {
      const samples = voice(hz, 0.2, 0.8, createRandom(3));
      expect(allFinite(samples)).toBe(true);
    }
  });
});

describe('effect building blocks', () => {
  it('makes a burst of noise that dies away', () => {
    const burst = noiseBurst(0.5, createRandom(1), { tau: 0.05 });
    expect(burst).toHaveLength(samplesFor(0.5));
    const first = rmsOf(burst.subarray(0, SAMPLE_RATE / 10));
    const last = rmsOf(burst.subarray(SAMPLE_RATE * 0.4));
    expect(first).toBeGreaterThan(last * 20);
    expect(Math.abs(burst[0] ?? 1)).toBe(0); // the attack starts from nothing
  });

  it('makes a whoosh that swells and fades', () => {
    const swoosh = whoosh(1, 300, 3000, createRandom(2));
    expect(swoosh).toHaveLength(SAMPLE_RATE);
    const middle = rmsOf(swoosh.subarray(SAMPLE_RATE * 0.3, SAMPLE_RATE * 0.7));
    const start = rmsOf(swoosh.subarray(0, SAMPLE_RATE * 0.05));
    expect(middle).toBeGreaterThan(start * 3);
    expect(allFinite(swoosh)).toBe(true);
  });

  it('slides a tone along a pitch path: higher at the end of a rising path', () => {
    const rising = slide(
      [
        [0, 200],
        [1, 800],
      ],
      1,
      { wave: 'sine' },
    );
    const crossings = (buffer: Float32Array) => {
      let count = 0;
      for (let i = 1; i < buffer.length; i += 1) {
        if ((buffer[i - 1] ?? 0) < 0 && (buffer[i] ?? 0) >= 0) count += 1;
      }
      return count;
    };
    const quarter = SAMPLE_RATE / 4;
    // Rising-edge zero crossings per window are the number of cycles: the last quarter has many more than the first.
    expect(
      crossings(rising.subarray(SAMPLE_RATE - quarter - 800, SAMPLE_RATE - 800)),
    ).toBeGreaterThan(crossings(rising.subarray(800, quarter + 800)) * 2);
    expect(rising[rising.length - 1]).toBeCloseTo(0, 3); // released to silence
    expect(peakOf(rising)).toBeLessThanOrEqual(1.0001);
  });

  it('slides with a vibrato and a sawtooth without going unstable', () => {
    const brassy = slide(
      [
        [0, 150],
        [0.5, 90],
      ],
      0.5,
      { wave: 'saw', vibrato: { rate: 5, depth: 0.02, delay: 0.1 }, brightness: 2.5 },
    );
    expect(allFinite(brassy)).toBe(true);
    expect(peakOf(brassy)).toBeGreaterThan(0.05);
    expect(peakOf(brassy)).toBeLessThan(2);
  });

  it('jingles: one bell hit, short, and brighter with a pitch shift', () => {
    const hit = jingle(createRandom(4));
    expect(hit).toHaveLength(samplesFor(0.22));
    expect(peakOf(hit)).toBeGreaterThan(0.05);
    const high = jingle(createRandom(4), 1.4);
    expect(Array.from(high)).not.toEqual(Array.from(hit));
    expect(Array.from(jingle(createRandom(4)))).toEqual(Array.from(hit));
  });

  it('lays sounds on a timeline of an exact length, cutting what runs past the end', () => {
    const timeline = new Timeline(1);
    timeline.at(0, [1, 1, 1, 1]).at(0.5, new Float32Array(SAMPLE_RATE).fill(0.5), 2);
    const out = timeline.render();
    expect(out).toHaveLength(SAMPLE_RATE);
    expect(out[0]).toBe(1);
    expect(out[SAMPLE_RATE / 2]).toBe(1);
    expect(out[SAMPLE_RATE - 1]).toBe(1);
  });

  it('finishes an effect to an exact length, a peak and a loudness ceiling, with silent ends', () => {
    const random = createRandom(5);
    const loud = Float32Array.from({ length: SAMPLE_RATE }, () => random() * 2 - 1);
    const done = finishEffect(loud, 0.5, 0.8);
    expect(done).toHaveLength(samplesFor(0.5));
    expect(rmsOf(done)).toBeLessThanOrEqual(MAX_EFFECT_RMS + 1e-6);
    expect(peakOf(done)).toBeLessThanOrEqual(0.89);
    expect(Math.abs(done[0] ?? 1)).toBe(0);
    expect(Math.abs(done[done.length - 1] ?? 1)).toBe(0);
    // A short sound is padded with silence rather than stretched.
    const padded = finishEffect(Float32Array.from([0.5, -0.5, 0.5, -0.5]), 0.1);
    expect(padded).toHaveLength(samplesFor(0.1));
  });
});
