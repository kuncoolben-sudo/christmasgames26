import type { OptionKey } from '@reindeer/shared';
import { hintForRejection, hintsForDetection, type ScanHint } from './hints';
import type { FrameAnalysis, Point, Quad } from './types';

/**
 * Turns one noisy reading per frame into a steady answer per card.
 *
 * A letter counts as *steady* only after the same letter has been read in at least `minReadings` frames in a row,
 * over at least `minDwellMs` — so a card swept through B on its way from A to C never reports B. Once steady it
 * stays steady through single stray frames (motion blur, a thumb) and only changes after `changeReadings`
 * consecutive frames agree on a different letter. A card not seen for `holdMs` is forgotten.
 *
 * The tracker never invents a reading: it only decides when the per-frame readings are trustworthy enough to act on.
 */
export interface TrackerConfig {
  minReadings: number;
  minDwellMs: number;
  changeReadings: number;
  holdMs: number;
}

export const DEFAULT_TRACKER_CONFIG: TrackerConfig = {
  minReadings: 3,
  minDwellMs: 350,
  changeReadings: 2,
  holdMs: 1500,
};

export type CardState =
  /** The same letter has been read steadily. `option` is set. */
  | 'steady'
  /** A letter is being read but has not held long enough yet. */
  | 'settling'
  /** The card is between two letters. */
  | 'ambiguous';

export interface TrackedCard {
  cardCode: string;
  teamNo: number;
  state: CardState;
  /** The steady letter, otherwise null. */
  option: OptionKey | null;
  /** The letter read in the latest frame, steady or not. */
  latest: OptionKey | null;
  /** Latest outline and middle, in frame pixels, for drawing overlays. */
  quad: Quad;
  center: Point;
  moduleSizePx: number;
  /** True when seen in the most recent frame (false while it is only being remembered for `holdMs`). */
  visible: boolean;
  firstSeenMs: number;
  lastSeenMs: number;
  hints: ScanHint[];
}

/**
 * What changed in this update. Turning a card from A to B shows up as `unsteady` (it left A) followed, once B has
 * held, by `steady` (it is B); the consumer never has to compare snapshots itself.
 */
export type TrackerEvent =
  | { type: 'steady'; card: TrackedCard }
  | { type: 'unsteady'; card: TrackedCard; from: OptionKey }
  | { type: 'lost'; card: TrackedCard };

export interface TrackerUpdate {
  cards: TrackedCard[];
  events: TrackerEvent[];
  /** Frame-level problems worth telling the teacher about (a foreign QR code, a mirrored image…). */
  frameHints: ScanHint[];
}

interface Track {
  card: TrackedCard;
  steady: OptionKey | null;
  /** The letter currently being counted, how many frames in a row, and since when. */
  run: { option: OptionKey; count: number; sinceMs: number } | null;
  /** Consecutive frames reading a letter other than the steady one, and since when. */
  challenger: { option: OptionKey; count: number; sinceMs: number } | null;
}

export class CardTracker {
  private readonly tracks = new Map<string, Track>();

  constructor(private readonly config: TrackerConfig = DEFAULT_TRACKER_CONFIG) {}

  reset(): void {
    this.tracks.clear();
  }

  update(analysis: FrameAnalysis, nowMs: number): TrackerUpdate {
    const events: TrackerEvent[] = [];
    const seen = new Set<string>();

    for (const d of analysis.detections) {
      seen.add(d.cardCode);
      let track = this.tracks.get(d.cardCode);
      if (!track) {
        track = {
          card: {
            cardCode: d.cardCode,
            teamNo: d.teamNo,
            state: 'ambiguous',
            option: null,
            latest: null,
            quad: d.quad,
            center: d.center,
            moduleSizePx: d.moduleSizePx,
            visible: true,
            firstSeenMs: nowMs,
            lastSeenMs: nowMs,
            hints: [],
          },
          steady: null,
          run: null,
          challenger: null,
        };
        this.tracks.set(d.cardCode, track);
      }
      this.observe(track, d.option, nowMs, events);
      const { card } = track;
      card.latest = d.option;
      card.quad = d.quad;
      card.center = d.center;
      card.moduleSizePx = d.moduleSizePx;
      card.visible = true;
      card.lastSeenMs = nowMs;
      card.hints = hintsForDetection(d);
    }

    for (const [code, track] of this.tracks) {
      if (seen.has(code)) continue;
      track.card.visible = false;
      if (nowMs - track.card.lastSeenMs > this.config.holdMs) {
        this.tracks.delete(code);
        events.push({ type: 'lost', card: { ...track.card } });
      }
    }

    const frameHints = new Set<ScanHint>();
    for (const r of analysis.rejected) {
      const hint = hintForRejection(r.reason);
      if (hint) frameHints.add(hint);
    }

    const cards = [...this.tracks.values()]
      .map((t) => ({ ...t.card }))
      .sort((a, b) => a.teamNo - b.teamNo);
    return { cards, events, frameHints: [...frameHints] };
  }

  private observe(
    track: Track,
    option: OptionKey | null,
    nowMs: number,
    events: TrackerEvent[],
  ): void {
    const { card } = track;
    const cfg = this.config;

    if (option === null) {
      // Between two letters: neither confirms nor contradicts what we know.
      if (track.steady === null) {
        track.run = null;
        card.state = 'ambiguous';
      }
      return;
    }

    if (track.steady !== null) {
      if (option === track.steady) {
        track.challenger = null;
        return;
      }
      const previous = track.challenger;
      track.challenger =
        previous?.option === option
          ? { option, count: previous.count + 1, sinceMs: previous.sinceMs }
          : { option, count: 1, sinceMs: nowMs };
      if (track.challenger.count < cfg.changeReadings) return;
      // The card really has been turned to something else: the readings of the new letter so far count towards it.
      const from = track.steady;
      track.run = {
        option,
        count: track.challenger.count,
        sinceMs: track.challenger.sinceMs,
      };
      track.steady = null;
      track.challenger = null;
      card.option = null;
      card.state = 'settling';
      events.push({ type: 'unsteady', card: { ...card }, from });
      return;
    }

    if (track.run?.option === option) track.run.count += 1;
    else track.run = { option, count: 1, sinceMs: nowMs };

    if (track.run.count >= cfg.minReadings && nowMs - track.run.sinceMs >= cfg.minDwellMs) {
      track.steady = option;
      card.option = option;
      card.state = 'steady';
      events.push({ type: 'steady', card: { ...card } });
    } else {
      card.state = 'settling';
    }
  }
}
