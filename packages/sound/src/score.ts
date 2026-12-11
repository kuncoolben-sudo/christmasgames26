import {
  SAMPLE_RATE,
  addInto,
  createRandom,
  midiToHz,
  noteToMidi,
  capRms,
  normalizePeak,
  normalizeRms,
  samplesFor,
  softLimit,
} from './dsp/core';
import { reverb, type ReverbOptions } from './dsp/space';
import type { Voice } from './instruments';

/** One thing played at one moment: a note, a chord (several pitches) or a rest (none). Beats, not seconds. */
export interface NoteEvent {
  beat: number;
  duration: number;
  pitches: readonly number[];
}

/**
 * Reads a tune from text, so a melody in the source looks like the melody it is:
 * `"E4:1 E4:1 E4:2 | G4+B4:2 r:1"` — a note name, then `:` and the length in beats (1 if left out); `+` joins the notes
 * of a chord; `r` is a rest; `|` is only for the eye. A typo in a note name throws, so it cannot reach a file.
 */
export function melody(spec: string, startBeat = 0): NoteEvent[] {
  const events: NoteEvent[] = [];
  let beat = startBeat;
  for (const token of spec.split(/\s+/)) {
    if (token === '' || token === '|') continue;
    const [pitchText = '', lengthText] = token.split(':');
    const duration = lengthText === undefined ? 1 : Number(lengthText);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error(`Bad length in "${token}"`);
    const pitches = pitchText === 'r' ? [] : pitchText.split('+').map(noteToMidi);
    events.push({ beat, duration, pitches });
    beat += duration;
  }
  return events;
}

/** Moves every event of a phrase later by `beats`. */
export function shiftBy(events: readonly NoteEvent[], beats: number): NoteEvent[] {
  return events.map((event) => ({ ...event, beat: event.beat + beats }));
}

/** Moves every pitch of a phrase by `semitones`. */
export function transpose(events: readonly NoteEvent[], semitones: number): NoteEvent[] {
  return events.map((event) => ({
    ...event,
    pitches: event.pitches.map((pitch) => pitch + semitones),
  }));
}

const QUALITIES = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dom7: [0, 4, 7, 10],
  add9: [0, 4, 7, 14],
} as const;

export type ChordQuality = keyof typeof QUALITIES;

/** The MIDI notes of a chord: `chord('C3', 'maj')`. */
export function chord(root: string, quality: ChordQuality): number[] {
  const base = noteToMidi(root);
  return QUALITIES[quality].map((interval) => base + interval);
}

export interface PlayOptions {
  /** How hard the note is played, 0 – 1. */
  velocity?: number;
  /** How much of the note goes to the reverb, 0 – 1. */
  send?: number;
}

export interface RenderOptions {
  /** The room: omit for a dry sound. */
  room?: ReverbOptions;
  /** How loud the reflections are compared with the dry sound. */
  wet?: number;
  /** A loop: whatever rings past the end is folded back onto the start, so the seam cannot be heard. */
  loop?: boolean;
  /** Average loudness the result is brought to (0 – 1), before the limiter. Music is balanced by this. */
  rms?: number;
  /** Loudest sample the result is brought to (0 – 1) instead: for effects, whose loudness is a moment, not an average. */
  peak?: number;
  /** Seconds the end of a one-shot is eased out over, so it never stops with a click. */
  fade?: number;
}

/** An effect rendered by peak is also kept below this average loudness (see `finishEffect`). */
const MAX_ONE_SHOT_RMS = 0.13;

/** Seconds of ringing allowed after the last bar (reverb tail, a held note's release). */
const TAIL_SECONDS = 4;

/**
 * A piece of music, bar by bar. Notes are placed on a beat grid, voiced by an instrument, summed into a dry bus and a
 * reverb send, and rendered to a mono buffer whose length is exactly the whole number of bars asked for.
 */
export class Score {
  readonly seconds: number;
  private readonly secondsPerBeat: number;
  private readonly length: number;
  private readonly dry: Float32Array;
  private readonly wet: Float32Array;
  private readonly random: () => number;

  constructor(
    bpm: number,
    bars: number,
    private readonly beatsPerBar = 4,
    seed = 7,
  ) {
    this.secondsPerBeat = 60 / bpm;
    this.seconds = bars * beatsPerBar * this.secondsPerBeat;
    this.length = samplesFor(this.seconds);
    this.dry = new Float32Array(this.length + samplesFor(TAIL_SECONDS));
    this.wet = new Float32Array(this.dry.length);
    this.random = createRandom(seed);
  }

  get beats(): number {
    return this.seconds / this.secondsPerBeat;
  }

  /** Places one note or chord. */
  note(
    voice: Voice,
    beat: number,
    durationBeats: number,
    pitches: number | readonly number[],
    { velocity = 0.7, send = 0.3 }: PlayOptions = {},
  ): void {
    const list = typeof pitches === 'number' ? [pitches] : pitches;
    const start = samplesFor(beat * this.secondsPerBeat);
    for (const pitch of list) {
      const samples = voice(
        midiToHz(pitch),
        durationBeats * this.secondsPerBeat,
        velocity,
        this.random,
      );
      addInto(this.dry, samples, start);
      if (send > 0) addInto(this.wet, samples, start, send);
    }
  }

  /** Plays a phrase (see `melody`) with one instrument. */
  play(voice: Voice, events: readonly NoteEvent[], options: PlayOptions = {}): void {
    for (const event of events) {
      if (event.pitches.length > 0)
        this.note(voice, event.beat, event.duration, event.pitches, options);
    }
  }

  /** The same phrase at each of the given beats (a bar line is `bar * beatsPerBar`). */
  playAt(
    voice: Voice,
    events: readonly NoteEvent[],
    beats: readonly number[],
    options: PlayOptions = {},
  ): void {
    for (const at of beats) this.play(voice, shiftBy(events, at), options);
  }

  /** The beat on which bar `index` (0-based) begins. */
  bar(index: number): number {
    return index * this.beatsPerBar;
  }

  render({
    room,
    wet = 0.35,
    loop = false,
    rms = 0.14,
    peak,
    fade = 0.1,
  }: RenderOptions = {}): Float32Array {
    const mixed = Float32Array.from(this.dry);
    if (room) addInto(mixed, reverb(this.wet, room), 0, wet);
    let out: Float32Array;
    if (loop) {
      out = mixed.slice(0, this.length);
      for (let i = this.length; i < mixed.length; i += 1) {
        const at = (i - this.length) % this.length;
        out[at] = (out[at] ?? 0) + (mixed[i] ?? 0);
      }
    } else {
      out = mixed.slice(0, this.length);
      // A one-shot ends quietly: ease the last moment out.
      const easing = Math.min(out.length, samplesFor(fade));
      for (let i = 0; i < easing; i += 1) {
        const at = out.length - 1 - i;
        out[at] = (out[at] ?? 0) * (i / easing);
      }
    }
    return softLimit(
      peak === undefined
        ? normalizeRms(out, rms)
        : capRms(normalizePeak(out, peak), MAX_ONE_SHOT_RMS),
    );
  }
}

/** A sound effect laid out in seconds: one beat is one second, so notes are placed at times. */
export function oneShotScore(seconds: number, seed = 5): Score {
  return new Score(60, seconds, 1, seed);
}

export { SAMPLE_RATE };
