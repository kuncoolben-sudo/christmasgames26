import type { SpeechOptions, SpeechPort } from '../audio-manager';

interface Note {
  frequency: number;
  type: string;
  startAt: number | null;
  stopAt: number | null;
}

/** A Web Audio context a test can suspend and resume, with just enough oscillators for the test jingle. */
export class FakeAudioContext extends EventTarget {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 10;
  resumeWorks = true;
  stayRunning = true;
  readonly notes: Note[] = [];

  resume(): Promise<void> {
    if (!this.resumeWorks) return Promise.reject(new Error('NotAllowedError'));
    if (this.stayRunning) this.setState('running');
    return Promise.resolve();
  }

  setState(next: 'suspended' | 'running'): void {
    this.state = next;
    this.dispatchEvent(new Event('statechange'));
  }

  createOscillator() {
    const note: Note = { frequency: 0, type: '', startAt: null, stopAt: null };
    this.notes.push(note);
    return {
      set type(value: string) {
        note.type = value;
      },
      frequency: {
        set value(hz: number) {
          note.frequency = hz;
        },
      },
      connect: () => undefined,
      start: (at: number) => {
        note.startAt = at;
      },
      stop: (at: number) => {
        note.stopAt = at;
      },
    };
  }

  createGain() {
    return {
      gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
      connect: () => undefined,
    };
  }
}

/** What the browser's voice was asked to do, in order; a test ends the words by hand with `finish`. */
export class FakeSpeech implements SpeechPort {
  readonly log: string[] = [];
  readonly spoken: { text: string; lang: string; volume: number; rate: number }[] = [];
  private readonly ends: (() => void)[] = [];
  private readonly starts: (() => void)[] = [];

  speak(text: string, { onStart, onEnd, ...options }: SpeechOptions): void {
    this.spoken.push({ text, ...options });
    this.log.push(`say:${text}`);
    if (onStart) this.starts.push(onStart);
    if (onEnd) this.ends.push(onEnd);
  }

  /** The browser reports that the next word that was waiting has started to be heard. */
  start(count = 1): void {
    for (let i = 0; i < count; i += 1) this.starts.shift()?.();
  }

  cancel(): void {
    this.log.push('cancel');
  }

  /** The browser reports that the next word that was still pending has been spoken. */
  finish(count = 1): void {
    for (let i = 0; i < count; i += 1) this.ends.shift()?.();
  }

  /** The browser reports an end for every word still pending (spoken or cut off), in order. */
  finishAll(): void {
    while (this.ends.length > 0) this.ends.shift()?.();
  }
}

/** Timers a test runs by hand: nothing fires until `advance` says time has passed. */
export class ManualTimers {
  private now = 0;
  private nextHandle = 1;
  private readonly pending = new Map<number, { at: number; callback: () => void }>();

  readonly setTimer = (callback: () => void, milliseconds: number): unknown => {
    const handle = this.nextHandle;
    this.nextHandle += 1;
    this.pending.set(handle, { at: this.now + milliseconds, callback });
    return handle;
  };

  readonly clearTimer = (handle: unknown): void => {
    this.pending.delete(handle as number);
  };

  /** Lets `milliseconds` pass, firing the timers that come due, in order. */
  advance(milliseconds: number): void {
    const until = this.now + milliseconds;
    for (;;) {
      let nextHandle: number | null = null;
      let nextAt = Infinity;
      for (const [handle, timer] of this.pending) {
        if (timer.at <= until && timer.at < nextAt) {
          nextHandle = handle;
          nextAt = timer.at;
        }
      }
      if (nextHandle === null) break;
      const timer = this.pending.get(nextHandle);
      this.pending.delete(nextHandle);
      this.now = nextAt;
      timer?.callback();
    }
    this.now = until;
  }

  get count(): number {
    return this.pending.size;
  }

  /** Milliseconds that have passed on this clock. */
  get time(): number {
    return this.now;
  }
}
