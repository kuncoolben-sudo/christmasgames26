import { Howl } from 'howler';
import { CUES, CUE_IDS, cueSources, type CueId } from '@reindeer/sound';

/**
 * The sound files of the game, one Howler `Howl` per cue, created on first use. A cue's length, loop flag and mix level
 * come from the registry in `@reindeer/sound`, so this module knows no sound by name.
 *
 * A file that cannot be loaded (a missing file, a network drop) is counted and reported once, and the cue simply stays
 * silent: a lesson never stops because a sound did not arrive.
 */
export class CueBank {
  private readonly howls = new Map<CueId, Howl>();
  private readonly failed = new Set<CueId>();

  constructor(
    private readonly onLoadError: (id: CueId) => void,
    private readonly base?: string,
  ) {}

  /** The player of a cue (loading starts now if it has not yet). */
  howl(id: CueId): Howl {
    let howl = this.howls.get(id);
    if (!howl) {
      const spec = CUES[id];
      howl = new Howl({
        src: [...cueSources(id, this.base)],
        preload: true,
        loop: spec.loop,
        volume: spec.gain,
      });
      howl.on('loaderror', () => this.report(id));
      this.howls.set(id, howl);
    }
    return howl;
  }

  /** Starts loading every cue, so none of them has to be fetched at the moment it is needed. */
  warmUp(): void {
    for (const id of CUE_IDS) this.howl(id);
  }

  /** Cues whose file could not be loaded. */
  get failedCues(): readonly CueId[] {
    return [...this.failed];
  }

  dispose(): void {
    for (const howl of this.howls.values()) howl.unload();
    this.howls.clear();
    this.failed.clear();
  }

  private report(id: CueId): void {
    if (this.failed.has(id)) return;
    this.failed.add(id);
    this.onLoadError(id);
  }
}
