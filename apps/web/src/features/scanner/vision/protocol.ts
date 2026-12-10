import type { DecoderName, FrameAnalysis } from '@reindeer/vision';

/**
 * The messages between the page and the vision worker. The worker does the heavy work (finding and reading the QR
 * symbols in a camera frame) so the page stays responsive; frames travel as transferable buffers, so they are moved,
 * not copied.
 */

/** State of the optional OpenCV "rescue" stage (a 13 MB library, loaded only when the scanner struggles). */
export type BoostState = 'off' | 'loading' | 'ready' | 'failed';

export type WorkerRequest =
  /** Start the decoder and warm it up, so the first real frame is not slowed down by compiling WebAssembly. */
  | { type: 'init' }
  | {
      type: 'frame';
      id: number;
      width: number;
      height: number;
      /** RGBA bytes, row-major (the buffer of an `ImageData`). Transferred. */
      pixels: ArrayBuffer;
      /** Allow the rescue stage if the plain frame shows nothing. */
      enhance: boolean;
    }
  /** Load (true) the rescue stage. Turning it off only stops asking for it; the library stays loaded. */
  | { type: 'boost'; enabled: boolean }
  | { type: 'dispose' };

export type WorkerResponse =
  | { type: 'ready'; decoder: DecoderName }
  | { type: 'result'; id: number; analysis: FrameAnalysis }
  /** `id` is null for a failure that belongs to no frame (starting up). */
  | { type: 'failed'; id: number | null; message: string }
  /** `reason` accompanies `failed`: why the rescue stage could not start (shown to whoever is diagnosing a phone). */
  | { type: 'boost'; state: BoostState; reason?: string };
