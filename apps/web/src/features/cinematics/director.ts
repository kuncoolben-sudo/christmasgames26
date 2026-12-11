import { CUES, type SfxId } from '@reindeer/sound';
import type { AudioManager } from '../audio/audio-manager';
import { StoryClock } from './clock';
import {
  captionIndexAt,
  filmSounds,
  locate,
  scriptSeconds,
  type Caption,
  type CinematicScript,
  type FilmSound,
  type SoundAction,
} from './script';

/** What the film needs from the audio engine: a seam, so a test can watch without making a sound. */
export type StoryAudio = Pick<AudioManager, 'playCue' | 'stopCue' | 'startMusic'>;

/** What the screen needs to know between frames. It changes only when a shot, a caption or the play state changes. */
export interface StorySnapshot {
  /** The clock is running or paused after a start: the film has begun. */
  readonly started: boolean;
  readonly paused: boolean;
  /** The film has played to its end; the last picture holds until the teacher moves on. */
  readonly finished: boolean;
  readonly shot: number;
  readonly shotId: string;
  /** The caption now up (`null` before the first one). */
  readonly caption: Caption | null;
  /** Changes whenever the caption does (to animate it in again). */
  readonly captionKey: string;
}

/** A sound more than this late is skipped: it would no longer fit the picture (the page was hidden, the computer stalled). */
export const LATE_SECONDS = 0.75;

function isOneShot(action: SoundAction): boolean {
  return action.kind === 'cue' && !CUES[action.id].loop;
}

const NOT_STARTED: StorySnapshot = {
  started: false,
  paused: false,
  finished: false,
  shot: 0,
  shotId: '',
  caption: null,
  captionKey: 'none',
};

/**
 * Runs one film: it owns the clock, plays each sound of the script at its time, and says which shot and caption are up.
 *
 * The 3D stage reads `seconds` on every frame (no React in the loop); the page calls `update()` a few times a second for the
 * sounds and the captions, and subscribes to the snapshot, which only changes at a caption or a shot.
 */
export class StoryDirector<Id extends string = string> {
  readonly total: number;
  private readonly events: readonly FilmSound[];
  private nextEvent = 0;
  private readonly playingLoops = new Set<SfxId>();
  private readonly listeners = new Set<() => void>();
  private snapshot: StorySnapshot = NOT_STARTED;
  private started = false;
  private paused = false;
  private disposed = false;

  constructor(
    readonly script: CinematicScript<Id>,
    private readonly audio: StoryAudio,
    readonly clock: StoryClock = new StoryClock(),
  ) {
    this.total = scriptSeconds(script);
    this.events = filmSounds(script);
  }

  /** Seconds of film played, never more than the film's length. */
  get seconds(): number {
    return Math.min(this.clock.seconds, this.total);
  }

  getSnapshot = (): StorySnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Begins the film (the picture is up). Does nothing the second time. */
  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    if (!this.paused) this.clock.start();
    this.update();
  }

  setPaused(paused: boolean): void {
    if (this.disposed || paused === this.paused) return;
    this.paused = paused;
    if (this.started) {
      if (paused) this.clock.pause();
      else this.clock.start();
    }
    this.refresh();
  }

  /** Plays what has come due and brings the snapshot up to date. Cheap: call it as often as you like. */
  update(): void {
    if (this.disposed || !this.started) return;
    const now = this.seconds;
    let latestMusic: SoundAction | null = null;
    while (this.nextEvent < this.events.length) {
      const event = this.events[this.nextEvent] as FilmSound;
      if (event.at > now) break;
      this.nextEvent += 1;
      const { action } = event;
      if (action.kind === 'music') {
        // Only the music that should be playing NOW matters, however late it is.
        latestMusic = action;
      } else if (!isOneShot(action) || now - event.at <= LATE_SECONDS) {
        // A one-shot effect that is late would no longer fit the picture and is dropped. A change of state (a loop starting
        // or stopping) is always made: skipping it would leave the wind blowing into the next screen.
        this.apply(action);
      }
    }
    if (latestMusic) this.apply(latestMusic);
    this.refresh();
  }

  /**
   * Jumps to a moment (the story preview). Sounds that belong to the past are not replayed, but the music and the looping
   * ambience that would be playing at that moment are.
   */
  seek(seconds: number): void {
    if (this.disposed) return;
    const target = Math.min(this.total, Math.max(0, seconds));
    this.clock.seek(target);
    this.nextEvent = this.events.findIndex((event) => event.at > target);
    if (this.nextEvent === -1) this.nextEvent = this.events.length;

    let music: SoundAction | null = null;
    const loops = new Set<SfxId>();
    for (const event of this.events.slice(0, this.nextEvent)) {
      const { action } = event;
      if (action.kind === 'music') music = action;
      else if (action.kind === 'cue' && CUES[action.id].loop) loops.add(action.id);
      else if (action.kind === 'stop') loops.delete(action.id);
    }
    for (const id of [...this.playingLoops]) {
      if (!loops.has(id)) this.apply({ kind: 'stop', id, fadeMs: 0 });
    }
    for (const id of loops) {
      if (!this.playingLoops.has(id)) this.apply({ kind: 'cue', id });
    }
    if (music) this.apply(music);
    this.refresh();
  }

  /** The film is over for this screen: stop what loops. The next screen's own music takes over from the story's. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clock.pause();
    for (const id of this.playingLoops) this.audio.stopCue(id, 500);
    this.playingLoops.clear();
    this.listeners.clear();
  }

  private apply(action: SoundAction): void {
    switch (action.kind) {
      case 'cue':
        this.audio.playCue(action.id, { rate: action.rate, volume: action.volume });
        if (CUES[action.id].loop) this.playingLoops.add(action.id);
        break;
      case 'stop':
        this.audio.stopCue(action.id, action.fadeMs ?? 400);
        this.playingLoops.delete(action.id);
        break;
      case 'music':
        this.audio.startMusic(
          action.id,
          action.fadeMs === undefined ? undefined : { fadeMs: action.fadeMs },
        );
        break;
    }
  }

  private refresh(): void {
    const next = this.read();
    const before = this.snapshot;
    if (
      next.started === before.started &&
      next.paused === before.paused &&
      next.finished === before.finished &&
      next.captionKey === before.captionKey
    ) {
      return;
    }
    this.snapshot = next;
    for (const listener of [...this.listeners]) listener();
  }

  private read(): StorySnapshot {
    if (!this.started) return { ...NOT_STARTED, paused: this.paused };
    const where = locate(this.script, this.seconds);
    const shot = this.script.shots[where.index];
    if (!shot) return { ...NOT_STARTED, started: true, paused: this.paused, finished: true };
    const captionIndex = captionIndexAt(shot, where.local);
    const entry = captionIndex >= 0 ? shot.captions[captionIndex] : undefined;
    return {
      started: true,
      paused: this.paused,
      finished: where.finished,
      shot: where.index,
      shotId: shot.id,
      caption: entry?.caption ?? null,
      captionKey: `${this.script.id}:${where.index}:${captionIndex}`,
    };
  }
}
