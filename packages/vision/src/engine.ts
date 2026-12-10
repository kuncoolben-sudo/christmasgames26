import { CARD_TUNING, parseCardPayload, readOrientation } from '@reindeer/shared';
import { distance, quadArea } from './geometry';
import { checkMarkers, DEFAULT_MARKER_CONFIG, type MarkerConfig } from './markers';
import { estimatePose } from './pose';
import { toGray, type GrayImage } from './luma';
import type {
  CardDetection,
  FrameAnalysis,
  ImageDataLike,
  QrDecoder,
  Quad,
  RawSymbol,
  RejectedSymbol,
} from './types';

/** A frame the enhancer produced, and how much larger (> 1) or smaller (< 1) it is than the original. */
export interface EnhancedFrame {
  frame: ImageDataLike;
  scale: number;
  label: string;
}

/**
 * The "rescue" stage: when the plain frame does not decode, try cleaned-up versions of it (sharpened, enlarged)
 * before giving up. Implemented with OpenCV.js in the browser (`decoders/opencv.ts`); the engine only needs this
 * interface, so it can be exercised without the 13 MB library. Variants are produced one at a time and only as
 * far as needed: once one of them decodes, the engine stops asking for more.
 */
export interface Enhancer {
  readonly name: string;
  variants(frame: ImageDataLike): AsyncIterable<EnhancedFrame>;
  dispose?(): void;
}

export interface EngineOptions {
  primary: QrDecoder;
  /** Used when the primary decoder cannot run (for example the WebAssembly module failed to start). */
  fallback?: QrDecoder;
  enhancer?: Enhancer;
  /**
   * Called when the enhancer throws (OpenCV could not load, ran out of memory …). The rescue stage is an extra: its
   * failure never fails the frame, and after `ENHANCER_FAILURES_BEFORE_DISABLE` failures in a row it is not asked again.
   */
  onEnhancerError?: (error: unknown) => void;
  /** Most cards read from one frame (default 10 — one per team). */
  maxCards?: number;
  /** How far from a quarter turn a card may be and still be read (default: the shared contract, 25°). */
  maxAxisDeviationDeg?: number;
  /** Marker cross-check settings, or `false` to skip it (benchmarks that measure the QR geometry alone). */
  markers?: Partial<MarkerConfig> | false;
  /** Monotonic clock in milliseconds (injected in tests). */
  now?: () => number;
}

export interface AnalyzeOptions {
  /** Allow the enhancer (if there is one) when the plain frame yields no card. */
  enhance?: boolean;
}

export interface Engine {
  analyze(frame: ImageDataLike, options?: AnalyzeOptions): Promise<FrameAnalysis>;
  dispose(): void;
}

/** More oblique than this (about 75° off square-on) and the corner positions are too uncertain to trust. */
export const MAX_SKEW = 0.75;
/** Primary decoder failures in a row before the engine stops asking it and uses the fallback directly. */
const PRIMARY_FAILURES_BEFORE_SWITCH = 3;
/** Enhancer failures in a row before the engine stops asking it. */
export const ENHANCER_FAILURES_BEFORE_DISABLE = 3;

const defaultNow = (): number =>
  typeof performance !== 'undefined' ? performance.now() : Date.now();

function scaleQuad(q: Quad, k: number): Quad {
  const s = (p: { x: number; y: number }): { x: number; y: number } => ({ x: p.x * k, y: p.y * k });
  return { tl: s(q.tl), tr: s(q.tr), br: s(q.br), bl: s(q.bl) };
}

export function createEngine(options: EngineOptions): Engine {
  const now = options.now ?? defaultNow;
  const maxCards = options.maxCards ?? 10;
  const maxDeviation = options.maxAxisDeviationDeg ?? CARD_TUNING.maxAxisDeviationDeg;
  const markerConfig: MarkerConfig | null =
    options.markers === false ? null : { ...DEFAULT_MARKER_CONFIG, ...options.markers };
  let primaryFailures = 0;
  let enhancerFailures = 0;

  async function decode(frame: ImageDataLike): Promise<{ symbols: RawSymbol[]; used: QrDecoder }> {
    const { primary, fallback } = options;
    const switched = fallback !== undefined && primaryFailures >= PRIMARY_FAILURES_BEFORE_SWITCH;
    if (!switched) {
      try {
        const symbols = await primary.decode(frame, maxCards);
        primaryFailures = 0;
        return { symbols, used: primary };
      } catch (error) {
        primaryFailures += 1;
        if (!fallback) throw error;
      }
    }
    if (!fallback) throw new Error('No QR decoder is available');
    return { symbols: await fallback.decode(frame, maxCards), used: fallback };
  }

  /** Validates and measures what a decoder found, in the pixel coordinates of the frame it was found in. */
  function interpret(
    symbols: RawSymbol[],
    gray: () => GrayImage,
    scale: number,
  ): { detections: CardDetection[]; rejected: RejectedSymbol[] } {
    const detections: CardDetection[] = [];
    const rejected: RejectedSymbol[] = [];
    const back = (q: Quad): Quad => (scale === 1 ? q : scaleQuad(q, 1 / scale));

    for (const symbol of symbols) {
      const quad = back(symbol.quad);
      if (symbol.mirrored) {
        rejected.push({ reason: 'mirrored', quad });
        continue;
      }
      const parsed = parseCardPayload(symbol.text);
      if (!parsed.ok) {
        rejected.push({ reason: 'not-a-card', quad });
        continue;
      }
      const pose = estimatePose(symbol.quad);
      if (!pose) {
        rejected.push({ reason: 'bad-geometry', quad, cardCode: parsed.cardCode });
        continue;
      }
      if (pose.skew > MAX_SKEW) {
        rejected.push({ reason: 'too-tilted', quad, cardCode: parsed.cardCode });
        continue;
      }
      const marker = markerConfig
        ? checkMarkers(gray(), symbol.quad, markerConfig)
        : { status: 'unverified' as const, score: 0, sampled: 0 };
      if (marker.status === 'contradicted') {
        rejected.push({ reason: 'marker-mismatch', quad, cardCode: parsed.cardCode });
        continue;
      }
      const reading = readOrientation(pose.angleDeg, maxDeviation);
      detections.push({
        payload: symbol.text,
        cardCode: parsed.cardCode,
        teamNo: parsed.teamNo,
        quad,
        center: { x: pose.center.x / scale, y: pose.center.y / scale },
        angleDeg: reading.angleDeg,
        reading,
        option: reading.status === 'ok' ? reading.option : null,
        moduleSizePx: pose.moduleSizePx / scale,
        skew: pose.skew,
        marker,
        decoder: symbol.decoder,
      });
    }
    return { detections: dedupe(detections, rejected), rejected };
  }

  async function analyze(frame: ImageDataLike, opts: AnalyzeOptions = {}): Promise<FrameAnalysis> {
    const started = now();
    let decodeMs = 0;
    const timed = async (f: ImageDataLike): ReturnType<typeof decode> => {
      const t = now();
      try {
        return await decode(f);
      } finally {
        decodeMs += now() - t;
      }
    };

    let grayCache: GrayImage | null = null;
    const originalGray = (): GrayImage => (grayCache ??= toGray(frame));

    const first = await timed(frame);
    let result = interpret(first.symbols, originalGray, 1);
    let decoder = first.symbols.length > 0 ? first.used.name : null;
    let enhancement: string | null = null;

    const { enhancer } = options;
    if (
      opts.enhance === true &&
      enhancer &&
      enhancerFailures < ENHANCER_FAILURES_BEFORE_DISABLE &&
      first.symbols.length === 0
    ) {
      try {
        for await (const variant of enhancer.variants(frame)) {
          const attempt = await timed(variant.frame);
          if (attempt.symbols.length === 0) continue;
          let variantGray: GrayImage | null = null;
          result = interpret(
            attempt.symbols,
            () => (variantGray ??= toGray(variant.frame)),
            variant.scale,
          );
          decoder = attempt.used.name;
          enhancement = `${enhancer.name}:${variant.label}`;
          break;
        }
        enhancerFailures = 0;
      } catch (error) {
        // The rescue stage is an extra: whatever went wrong in it, the plain result of this frame still stands.
        enhancerFailures += 1;
        options.onEnhancerError?.(error);
      }
    }

    return {
      width: frame.width,
      height: frame.height,
      detections: result.detections,
      rejected: result.rejected,
      timings: { decodeMs, totalMs: now() - started },
      decoder,
      enhancement,
    };
  }

  return {
    analyze,
    dispose(): void {
      options.primary.dispose?.();
      options.fallback?.dispose?.();
      options.enhancer?.dispose?.();
    },
  };
}

/**
 * One physical card must give one detection. The same symbol reported twice (two decoder passes) collapses to the
 * larger one. The same team's code at two different places is either a reflection or two printed copies: if they
 * agree on the letter the nearer one is kept, if they disagree both are dropped — the scanner never guesses.
 */
function dedupe(detections: CardDetection[], rejected: RejectedSymbol[]): CardDetection[] {
  const byCard = new Map<string, CardDetection[]>();
  for (const d of detections) {
    const list = byCard.get(d.cardCode);
    if (list) list.push(d);
    else byCard.set(d.cardCode, [d]);
  }
  const kept: CardDetection[] = [];
  for (const group of byCard.values()) {
    const biggestFirst = [...group].sort((a, b) => quadArea(b.quad) - quadArea(a.quad));
    const lead = biggestFirst[0];
    if (!lead) continue;
    const separate = biggestFirst.filter(
      (d) => d !== lead && distance(d.center, lead.center) > 10.5 * lead.moduleSizePx,
    );
    const sameLetter = separate.every((d) => d.option === lead.option);
    if (separate.length === 0 || sameLetter) {
      kept.push(lead);
      for (const d of separate)
        rejected.push({ reason: 'duplicate', quad: d.quad, cardCode: d.cardCode });
    } else {
      for (const d of [lead, ...separate]) {
        rejected.push({ reason: 'duplicate', quad: d.quad, cardCode: d.cardCode });
      }
    }
  }
  return kept;
}
