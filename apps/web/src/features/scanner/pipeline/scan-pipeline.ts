import {
  CardTracker,
  type CardDetection,
  type DecoderName,
  type RejectedSymbol,
  type ScanHint,
  type TrackedCard,
  type TrackerConfig,
  type TrackerEvent,
} from '@reindeer/vision';
import type { BoostState } from '../vision/protocol';
import { VisionError, type FramePixels, type VisionPort } from '../vision/vision-client';
import type { FrameGrabber, GrabbableVideo } from './frame-grabber';

/**
 * The scan loop: take a frame from the camera, have the worker read it, give the answer to the tracker, repeat.
 *
 * Properties that matter in a classroom:
 *  - **One frame in flight.** The next frame is only taken after the previous answer is back, so a slow phone gets
 *    fewer frames per second, never a growing queue and a picture that is seconds old.
 *  - **Throttled.** No more than `targetFps` frames a second, to spare the battery and the phone's temperature.
 *  - **Adaptive.** If frames keep taking too long, the analysed size steps down (1920 → 1280 → 960 pixels on the
 *    long side). Smaller frames are quicker but reach less far; the screen says so.
 *  - **Self-rescuing.** When nothing has been read for a while, the OpenCV rescue stage is switched on (auto mode).
 *  - **Honest about failure.** A frame that fails is skipped; a stuck or broken worker is reported once (`onFatal`),
 *    so the owner can restart it, instead of the picture silently freezing.
 *
 * It knows nothing about React, the DOM beyond the video it is given, or Socket.IO.
 */

export type BoostMode = 'auto' | 'on' | 'off';

export interface PipelineConfig {
  /** Most frames analysed per second. */
  targetFps: number;
  /** Longest side of the analysed frame, in pixels. Steps down on slow phones, never below `minLongSide`. */
  maxLongSide: number;
  minLongSide: number;
  /** A frame slower than this (ms, send → answer) counts as slow. */
  slowFrameMs: number;
  /** This many slow frames in a row step the resolution down. */
  slowFramesBeforeStepDown: number;
  /** In `auto` mode: nothing read for this long (ms) switches the rescue stage on. */
  boostAfterMs: number;
  /** Frames that fail in a row before the worker is reported as broken. */
  failuresBeforeFatal: number;
  tracker?: TrackerConfig;
}

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  targetFps: 15,
  maxLongSide: 1920,
  minLongSide: 960,
  slowFrameMs: 160,
  slowFramesBeforeStepDown: 8,
  boostAfterMs: 5_000,
  failuresBeforeFatal: 3,
};

export interface ScanStats {
  /** Frames analysed per second (smoothed). */
  fps: number;
  /** Time in the decoder, and the whole frame in the worker (ms, smoothed). */
  decodeMs: number;
  totalMs: number;
  /** Size of the frames being analysed. */
  frame: { width: number; height: number } | null;
  /** The decoder that read the latest frame that had a symbol in it. */
  decoder: DecoderName | null;
  enhancement: string | null;
  boost: BoostState;
  framesAnalyzed: number;
  /** True once the analysed size was reduced because the phone could not keep up. */
  resolutionLimited: boolean;
}

export interface ScanSnapshot {
  cards: TrackedCard[];
  /** Problems with the picture as a whole (a foreign QR code, a mirrored picture …). */
  frameHints: ScanHint[];
  /** What the latest frame showed, before the tracker smoothed it (angle, skew, dots …) — for the diagnostics. */
  detections: CardDetection[];
  /** Symbols the latest frame had that were thrown out, and why (a card put together wrongly, a foreign QR code …). */
  rejected: RejectedSymbol[];
  stats: ScanStats;
}

/** Calls `callback` at the next opportunity to look at a new video frame; returns a function that cancels it. */
export interface Scheduler {
  next(callback: () => void): () => void;
}

export interface PipelineDeps {
  video: GrabbableVideo;
  vision: VisionPort;
  grabber: FrameGrabber;
  onUpdate: (snapshot: ScanSnapshot) => void;
  onEvent?: (event: TrackerEvent) => void;
  /** The worker is stuck or broken. The pipeline has stopped; build a new worker to carry on. */
  onFatal?: (error: VisionError) => void;
  scheduler?: Scheduler;
  now?: () => number;
  /** Is the page in view? Nothing is analysed while it is hidden (the camera is paused by the system anyway). */
  isVisible?: () => boolean;
  config?: Partial<PipelineConfig>;
  boostMode?: BoostMode;
}

const SMOOTHING = 0.2;
const smooth = (previous: number, sample: number): number =>
  previous === 0 ? sample : previous + (sample - previous) * SMOOTHING;

export class ScanPipeline {
  private readonly config: PipelineConfig;
  private readonly tracker: CardTracker;
  private readonly scheduler: Scheduler;
  private readonly now: () => number;
  private readonly isVisible: () => boolean;

  private running = false;
  private cancelNext: (() => void) | null = null;
  private longSide: number;
  private boostMode: BoostMode;
  private boostState: BoostState = 'off';
  private boostRequested = false;

  private startedAt = 0;
  private lastFrameStartedAt = Number.NEGATIVE_INFINITY;
  private lastCardAt = 0;
  private slowRun = 0;
  private failureRun = 0;
  private resolutionLimited = false;
  private lastDecoder: DecoderName | null = null;
  private stats: ScanStats = {
    fps: 0,
    decodeMs: 0,
    totalMs: 0,
    frame: null,
    decoder: null,
    enhancement: null,
    boost: 'off',
    framesAnalyzed: 0,
    resolutionLimited: false,
  };
  private lastAnswerAt: number | null = null;

  constructor(private readonly deps: PipelineDeps) {
    this.config = { ...DEFAULT_PIPELINE_CONFIG, ...deps.config };
    this.tracker = new CardTracker(this.config.tracker);
    this.scheduler = deps.scheduler ?? videoFrameScheduler(deps.video);
    this.now = deps.now ?? (() => performance.now());
    this.isVisible = deps.isVisible ?? (() => document.visibilityState !== 'hidden');
    this.longSide = this.config.maxLongSide;
    this.boostMode = deps.boostMode ?? 'auto';
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.startedAt = this.now();
    this.lastCardAt = this.startedAt;
    this.syncBoost(this.startedAt);
    this.schedule();
  }

  stop(): void {
    this.running = false;
    this.cancelNext?.();
    this.cancelNext = null;
  }

  /** Forgets every card the tracker knows (a fresh start for a card check, say). */
  reset(): void {
    this.tracker.reset();
    this.publish([], [], [], []);
  }

  setBoostMode(mode: BoostMode): void {
    this.boostMode = mode;
    this.syncBoost(this.now());
  }

  /** Told by the worker: the rescue stage is loading / ready / failed. */
  noteBoostState(state: BoostState): void {
    this.boostState = state;
    this.stats = { ...this.stats, boost: state };
  }

  private schedule(): void {
    if (!this.running) return;
    this.cancelNext = this.scheduler.next(() => {
      this.cancelNext = null;
      void this.step()
        .catch((error: unknown) => this.handleFailure(error))
        .finally(() => this.schedule());
    });
  }

  private async step(): Promise<void> {
    if (!this.running || !this.isVisible()) return;
    const started = this.now();
    if (started - this.lastFrameStartedAt < 1000 / this.config.targetFps) return;

    const frame = this.deps.grabber.grab(this.deps.video, this.longSide);
    if (!frame) return;
    this.lastFrameStartedAt = started;
    this.syncBoost(started);

    let analysis;
    try {
      analysis = await this.deps.vision.analyze(
        frame,
        this.boostMode !== 'off' && this.boostState === 'ready',
      );
    } catch (error) {
      this.handleFailure(error);
      return;
    }
    if (!this.running) return;

    const answeredAt = this.now();
    this.failureRun = 0;
    this.noteTiming(answeredAt - started);

    const update = this.tracker.update(analysis, answeredAt);
    if (analysis.detections.length > 0 || update.cards.some((c) => c.visible)) {
      this.lastCardAt = answeredAt;
    }
    if (analysis.decoder) this.lastDecoder = analysis.decoder;
    this.stats = {
      fps:
        this.lastAnswerAt === null
          ? 0
          : smooth(this.stats.fps, 1000 / Math.max(1, answeredAt - this.lastAnswerAt)),
      decodeMs: smooth(this.stats.decodeMs, analysis.timings.decodeMs),
      totalMs: smooth(this.stats.totalMs, analysis.timings.totalMs),
      frame: { width: frame.width, height: frame.height },
      decoder: this.lastDecoder,
      enhancement: analysis.enhancement,
      boost: this.boostState,
      framesAnalyzed: this.stats.framesAnalyzed + 1,
      resolutionLimited: this.resolutionLimited,
    };
    this.lastAnswerAt = answeredAt;

    this.publish(update.cards, update.frameHints, analysis.detections, analysis.rejected);
    for (const event of update.events) this.deps.onEvent?.(event);
  }

  private publish(
    cards: TrackedCard[],
    frameHints: ScanHint[],
    detections: CardDetection[],
    rejected: RejectedSymbol[],
  ): void {
    this.deps.onUpdate({ cards, frameHints, detections, rejected, stats: this.stats });
  }

  /** Switches the rescue stage on or off as the mode and the situation ask. Asks the worker only on a change. */
  private syncBoost(at: number): void {
    // Once on, `auto` stays on: the rescue stage only ever runs on frames the plain decoder found nothing in, so
    // leaving it on costs nothing while cards are being read, and switching it back and forth would only flap.
    const effective =
      this.boostMode !== 'off' &&
      (this.boostMode === 'on' ||
        this.boostRequested ||
        at - this.lastCardAt >= this.config.boostAfterMs);
    if (effective === this.boostRequested) return;
    this.boostRequested = effective;
    this.deps.vision.setBoost(effective);
  }

  private noteTiming(elapsedMs: number): void {
    this.slowRun = elapsedMs > this.config.slowFrameMs ? this.slowRun + 1 : 0;
    if (
      this.slowRun >= this.config.slowFramesBeforeStepDown &&
      this.longSide > this.config.minLongSide
    ) {
      this.longSide = Math.max(
        this.config.minLongSide,
        Math.round((this.longSide * 2) / 3 / 8) * 8,
      );
      this.resolutionLimited = true;
      this.slowRun = 0;
    }
  }

  private handleFailure(error: unknown): void {
    if (!this.running) return;
    if (error instanceof VisionError) {
      if (error.kind === 'busy') return;
      if (error.kind === 'disposed') return;
      if (error.kind === 'timeout') {
        this.fatal(error);
        return;
      }
    }
    this.failureRun += 1;
    if (this.failureRun >= this.config.failuresBeforeFatal) {
      this.fatal(
        error instanceof VisionError
          ? error
          : new VisionError(
              'worker-failed',
              error instanceof Error ? error.message : String(error),
            ),
      );
    }
  }

  private fatal(error: VisionError): void {
    this.stop();
    this.deps.onFatal?.(error);
  }
}

/**
 * The default timing: the video's own frame clock where the browser has one (`requestVideoFrameCallback`, Safari 15.4+
 * and Chrome), otherwise the display's. A timer backs both up, because a callback that never comes (a paused video, a
 * browser quirk) would otherwise stop the scanner without a word.
 */
export function videoFrameScheduler(video: unknown): Scheduler {
  const withCallback = video as {
    requestVideoFrameCallback?: (callback: () => void) => number;
    cancelVideoFrameCallback?: (handle: number) => void;
  };
  return {
    next(callback) {
      let done = false;
      let frameHandle: number | null = null;
      let useVideo = false;
      const fire = (): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (frameHandle !== null) {
          if (useVideo) withCallback.cancelVideoFrameCallback?.(frameHandle);
          else cancelAnimationFrame(frameHandle);
        }
        callback();
      };
      const timer = setTimeout(fire, 250);
      if (typeof withCallback.requestVideoFrameCallback === 'function') {
        useVideo = true;
        frameHandle = withCallback.requestVideoFrameCallback(fire);
      } else if (typeof requestAnimationFrame === 'function') {
        frameHandle = requestAnimationFrame(fire);
      }
      return () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (frameHandle !== null) {
          if (useVideo) withCallback.cancelVideoFrameCallback?.(frameHandle);
          else cancelAnimationFrame(frameHandle);
        }
      };
    },
  };
}

export type { FramePixels };
