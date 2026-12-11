/**
 * A stand-in for Howler.js in tests: records what the game asked of it and lets a test play the part of the browser
 * (a file that fails to load, a clip that is still playing). Import `howlerModule` from a `vi.mock('howler', …)` factory.
 */

export interface FakeHowlOptions {
  src: string[];
  preload?: boolean;
  loop?: boolean;
  volume?: number;
}

export interface FakeFade {
  from: number;
  to: number;
  ms: number;
}

export class FakeHowl {
  played = 0;
  stopped = 0;
  unloaded = 0;
  isPlaying = false;
  /** The Howl-wide volume (what `volume()` reads); a fade jumps straight to its target. */
  level: number;
  /** Volumes set for one particular playing sound (`volume(level, soundId)`). */
  readonly soundVolumes: number[] = [];
  readonly rates: number[] = [];
  readonly fades: FakeFade[] = [];
  private readonly handlers = new Map<string, (() => void)[]>();

  constructor(readonly options: FakeHowlOptions) {
    this.level = options.volume ?? 1;
    howlerFake.howls.push(this);
  }

  play(): number {
    this.played += 1;
    this.isPlaying = true;
    return this.played;
  }

  stop(): this {
    this.stopped += 1;
    this.isPlaying = false;
    return this;
  }

  playing(): boolean {
    return this.isPlaying;
  }

  unload(): null {
    this.unloaded += 1;
    return null;
  }

  volume(): number;
  volume(level: number, soundId?: number): this;
  volume(level?: number, soundId?: number): number | this {
    if (level === undefined) return this.level;
    if (soundId === undefined) this.level = level;
    else this.soundVolumes.push(level);
    return this;
  }

  rate(value: number): this {
    this.rates.push(value);
    return this;
  }

  fade(from: number, to: number, ms: number): this {
    this.fades.push({ from, to, ms });
    this.level = to;
    return this;
  }

  on(event: string, handler: () => void): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }

  /** The test plays the browser: "this event happened". */
  emit(event: string): void {
    for (const handler of this.handlers.get(event) ?? []) handler();
  }

  get file(): string {
    return this.options.src[0] ?? '';
  }
}

export const howlerFake = {
  howls: [] as FakeHowl[],
  ctx: undefined as unknown,
  masterGain: {} as unknown,
  volumes: [] as number[],
  mutes: [] as boolean[],
  autoSuspend: true,

  /** Back to a clean slate: call from `beforeEach`. */
  reset(): void {
    this.howls.length = 0;
    this.volumes.length = 0;
    this.mutes.length = 0;
    this.ctx = undefined;
    this.autoSuspend = true;
  },

  /** The player created for the cue with this id (its Ogg file), if any. */
  forCue(id: string): FakeHowl | undefined {
    return this.howls.find((howl) => howl.file.endsWith(`/${id}.ogg`));
  },
};

/** What `vi.mock('howler', …)` returns. */
export function howlerModule() {
  return {
    Howl: FakeHowl,
    Howler: {
      get ctx() {
        return howlerFake.ctx;
      },
      get masterGain() {
        return howlerFake.masterGain;
      },
      get autoSuspend() {
        return howlerFake.autoSuspend;
      },
      set autoSuspend(value: boolean) {
        howlerFake.autoSuspend = value;
      },
      volume: (value: number) => void howlerFake.volumes.push(value),
      mute: (value: boolean) => void howlerFake.mutes.push(value),
    },
  };
}
