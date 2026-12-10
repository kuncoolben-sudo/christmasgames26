import type { OptionKey, OrientationReading } from '@reindeer/shared';

/** A point in image pixels (x right, y DOWN). */
export interface Point {
  x: number;
  y: number;
}

/**
 * The four corners of a QR symbol in the symbol's OWN order — top-left, top-right, bottom-right, bottom-left as the
 * symbol itself defines them (decoders work this out from the three finder patterns) — expressed in image pixels.
 * Because the QR is printed upright on the card, this order is what tells us how the card is turned.
 */
export interface Quad {
  tl: Point;
  tr: Point;
  br: Point;
  bl: Point;
}

/** The part of the browser's `ImageData` the engine needs: RGBA bytes, row-major. */
export interface ImageDataLike {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

export type DecoderName = 'zxing' | 'jsqr' | 'opencv';

/** What a decoder found, before we know whether it is one of our cards. */
export interface RawSymbol {
  text: string;
  quad: Quad;
  decoder: DecoderName;
  /** The symbol was read as a mirror image (never true for a card seen through a normal camera). */
  mirrored: boolean;
}

export interface QrDecoder {
  readonly name: DecoderName;
  decode(frame: ImageDataLike, maxSymbols: number): Promise<RawSymbol[]>;
  dispose?(): void;
}

/** How the printed marker dots (docs/CARDS.md) agree with the symbol's geometry. */
export type MarkerStatus = 'confirmed' | 'unverified' | 'contradicted';
export interface MarkerCheck {
  status: MarkerStatus;
  /** Share of the sampled dots that look as the printed card says they should (0…1). */
  score: number;
  /** How many of the 16 dots could be judged (the others were off-frame or too close to call). */
  sampled: number;
}

export interface CardDetection {
  /** The text in the QR symbol. */
  payload: string;
  cardCode: string;
  teamNo: number;
  quad: Quad;
  /** Image position of the middle of the symbol. */
  center: Point;
  /** How the card is turned, degrees clockwise (see `@reindeer/shared` cards.ts for the convention). */
  angleDeg: number;
  reading: OrientationReading;
  /** The letter, when the reading is clear; otherwise null. */
  option: OptionKey | null;
  /** Edge length of one QR module in image pixels — the main predictor of whether a decode will be reliable. */
  moduleSizePx: number;
  /** 0 = the card faces the camera squarely … towards 1 = seen at a very shallow angle. */
  skew: number;
  marker: MarkerCheck;
  decoder: DecoderName;
}

export type RejectionReason =
  'not-a-card' | 'mirrored' | 'bad-geometry' | 'too-tilted' | 'marker-mismatch' | 'duplicate';

export interface RejectedSymbol {
  reason: RejectionReason;
  quad: Quad;
  /** Only for reasons where the text is one of our cards (never logged by the callers). */
  cardCode?: string;
}

export interface FrameTimings {
  /** Time spent in the decoders (ms). */
  decodeMs: number;
  /** Total time for the frame (ms). */
  totalMs: number;
}

export interface FrameAnalysis {
  width: number;
  height: number;
  detections: CardDetection[];
  rejected: RejectedSymbol[];
  timings: FrameTimings;
  /** Which decoder produced the symbols of this frame (`null` when nothing was found). */
  decoder: DecoderName | null;
  /** Set when the symbols were only found on a cleaned-up copy of the frame (`opencv:flat`, …). */
  enhancement: string | null;
}
