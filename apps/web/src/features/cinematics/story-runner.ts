import { StoryClock } from './clock';
import { StoryDirector, type StoryAudio } from './director';
import type { CinematicScript } from './script';

/**
 * Holds the film that is running right now, outside React: `enter` starts a new one (ending any earlier one), `leave` ends it,
 * and whoever is subscribed is told. React reads it with `useSyncExternalStore`, so a film coming and going never needs a
 * state update inside an effect, and a development double-mount (enter, leave, enter) simply makes a second, fresh film.
 */
export class StoryRunner {
  private current: StoryDirector | null = null;
  private readonly listeners = new Set<() => void>();

  /** The film now running, or `null`. The same object until the film changes. */
  readonly getDirector = (): StoryDirector | null => this.current;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  enter(script: CinematicScript, audio: StoryAudio, now?: () => number): StoryDirector {
    this.current?.dispose();
    const director = new StoryDirector(script, audio, new StoryClock(now));
    this.current = director;
    this.emit();
    return director;
  }

  leave(): void {
    if (!this.current) return;
    this.current.dispose();
    this.current = null;
    this.emit();
  }

  private emit(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
