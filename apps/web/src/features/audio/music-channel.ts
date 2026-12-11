import type { MusicId } from '@reindeer/sound';

/** The part of a Howler `Howl` the music channel drives: a port, so a test can stand in for the real thing. */
export interface Playable {
  play(): number;
  stop(): unknown;
  playing(): boolean;
  volume(): number;
  volume(level: number): unknown;
  fade(from: number, to: number, durationMs: number): unknown;
}

export interface MusicChannelOptions {
  setTimer?: (callback: () => void, milliseconds: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

interface Entry {
  voice: Playable;
  /** Pending "stop once the fade-out has finished", cancelled when the loop is wanted again. */
  stopTimer: unknown;
  /** The volume the loop is fading to, or has reached: asking for the same again changes nothing. */
  target: number;
}

/**
 * The one place music plays. Exactly one loop is the music at a time; changing it fades the old loop out while the new
 * one fades in, and asking for the loop that already plays changes nothing (no restart, no jump). The same loop asked
 * for again in the middle of its fade-out simply fades back up.
 */
export class MusicChannel {
  private readonly entries = new Map<MusicId, Entry>();
  private readonly setTimer: (callback: () => void, milliseconds: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private currentId: MusicId | null = null;

  constructor(
    private readonly voiceFor: (id: MusicId) => Playable,
    options: MusicChannelOptions = {},
  ) {
    this.setTimer = options.setTimer ?? ((callback, ms) => globalThis.setTimeout(callback, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => globalThis.clearTimeout(handle as number));
  }

  /** The loop that is the music now (fading in or playing), or `null`. */
  get current(): MusicId | null {
    return this.currentId;
  }

  /** Makes `id` the music, at the volume `level`, fading over `fadeMs`. */
  start(id: MusicId, level: number, fadeMs: number): void {
    if (this.currentId !== null && this.currentId !== id) this.fadeOut(this.currentId, fadeMs);
    const entry = this.entry(id);
    if (entry.stopTimer !== null) {
      this.clearTimer(entry.stopTimer);
      entry.stopTimer = null;
    }
    if (this.currentId === id && entry.voice.playing()) {
      this.setLevel(level, fadeMs);
      return;
    }
    this.currentId = id;
    if (!entry.voice.playing()) {
      entry.voice.volume(0);
      entry.voice.play();
    }
    this.ease(entry, level, fadeMs);
  }

  /** Eases the current music to a new volume (ducking under speech, pausing, coming back). */
  setLevel(level: number, fadeMs: number): void {
    if (this.currentId === null) return;
    const entry = this.entries.get(this.currentId);
    if (entry) this.ease(entry, level, fadeMs);
  }

  /** Fades the music out and stops it. */
  stop(fadeMs: number): void {
    if (this.currentId === null) return;
    this.fadeOut(this.currentId, fadeMs);
    this.currentId = null;
  }

  /** Stops everything at once (the page is going away). */
  dispose(): void {
    for (const entry of this.entries.values()) {
      if (entry.stopTimer !== null) this.clearTimer(entry.stopTimer);
      entry.voice.stop();
    }
    this.entries.clear();
    this.currentId = null;
  }

  private entry(id: MusicId): Entry {
    let entry = this.entries.get(id);
    if (!entry) {
      entry = { voice: this.voiceFor(id), stopTimer: null, target: 0 };
      this.entries.set(id, entry);
    }
    return entry;
  }

  /** Fades from wherever the loop is now (a fade may be under way) to `level`; a request for the level it is heading to is a no-op. */
  private ease(entry: Entry, level: number, fadeMs: number): void {
    if (entry.target === level && entry.voice.playing()) return;
    entry.target = level;
    entry.voice.fade(entry.voice.volume(), level, fadeMs);
  }

  private fadeOut(id: MusicId, fadeMs: number): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.stopTimer !== null) {
      this.clearTimer(entry.stopTimer);
      entry.stopTimer = null;
    }
    entry.target = 0;
    if (fadeMs <= 0) {
      entry.voice.stop();
      return;
    }
    entry.voice.fade(entry.voice.volume(), 0, fadeMs);
    // A little longer than the fade, so the loop is silent when it is stopped.
    entry.stopTimer = this.setTimer(() => {
      entry.stopTimer = null;
      entry.voice.stop();
    }, fadeMs + 60);
  }
}
