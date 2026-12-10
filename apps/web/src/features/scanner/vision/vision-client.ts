import type { DecoderName, FrameAnalysis } from '@reindeer/vision';
import type { BoostState, WorkerRequest, WorkerResponse } from './protocol';

/** The few things of a `Worker` that are used — so tests can stand in a fake one. */
export interface WorkerPort {
  postMessage(message: WorkerRequest, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
}

export interface FramePixels {
  width: number;
  height: number;
  /** RGBA bytes. Ownership passes to the worker (the buffer is transferred, not copied). */
  pixels: ArrayBuffer;
}

/** What the scan loop needs from the vision side (and what tests replace). */
export interface VisionPort {
  analyze(frame: FramePixels, enhance: boolean): Promise<FrameAnalysis>;
  setBoost(enabled: boolean): void;
}

export class VisionError extends Error {
  constructor(
    readonly kind: 'worker-failed' | 'timeout' | 'busy' | 'disposed',
    message: string,
  ) {
    super(message);
    this.name = 'VisionError';
  }
}

export interface VisionClientOptions {
  /** How long one frame may take before the worker is considered stuck. */
  analyzeTimeoutMs?: number;
  /** `reason` is set when the state is `failed`. */
  onBoostState?: (state: BoostState, reason: string | null) => void;
  setTimer?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}

interface Pending {
  id: number;
  resolve: (analysis: FrameAnalysis) => void;
  reject: (error: VisionError) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * The page's side of the vision worker: one frame in flight at a time (the caller waits for the answer before
 * sending the next, so frames never pile up behind a slow decode), a timeout in case the worker hangs, and every
 * failure turned into a rejected promise instead of a silent stall.
 */
export class VisionClient implements VisionPort {
  private nextId = 1;
  private pending: Pending | null = null;
  private disposed = false;
  private readyWaiters: { resolve: (d: DecoderName) => void; reject: (e: VisionError) => void }[] =
    [];
  private readyDecoder: DecoderName | null = null;
  private failure: VisionError | null = null;

  private readonly analyzeTimeoutMs: number;
  private readonly setTimer: NonNullable<VisionClientOptions['setTimer']>;
  private readonly clearTimer: NonNullable<VisionClientOptions['clearTimer']>;

  constructor(
    private readonly port: WorkerPort,
    private readonly options: VisionClientOptions = {},
  ) {
    this.analyzeTimeoutMs = options.analyzeTimeoutMs ?? 8_000;
    this.setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
    this.clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));
    port.onmessage = (event) => this.handle(event.data);
    port.onerror = (event) =>
      this.fail(new VisionError('worker-failed', event.message || 'The vision worker crashed'));
    port.onmessageerror = () =>
      this.fail(new VisionError('worker-failed', 'The vision worker sent something unreadable'));
  }

  /** Starts the decoder in the worker; resolves with the decoder that will read the frames. */
  init(): Promise<DecoderName> {
    if (this.failure) return Promise.reject(this.failure);
    if (this.readyDecoder) return Promise.resolve(this.readyDecoder);
    return new Promise((resolve, reject) => {
      this.readyWaiters.push({ resolve, reject });
      if (this.readyWaiters.length === 1) this.port.postMessage({ type: 'init' });
    });
  }

  analyze(frame: FramePixels, enhance: boolean): Promise<FrameAnalysis> {
    if (this.disposed) return Promise.reject(new VisionError('disposed', 'The scanner is stopped'));
    if (this.failure) return Promise.reject(this.failure);
    if (this.pending) {
      return Promise.reject(new VisionError('busy', 'A frame is still being analysed'));
    }
    const id = this.nextId++;
    return new Promise<FrameAnalysis>((resolve, reject) => {
      const timer = this.setTimer(() => {
        if (this.pending?.id !== id) return;
        this.fail(new VisionError('timeout', 'The vision worker did not answer in time'));
      }, this.analyzeTimeoutMs);
      this.pending = { id, resolve, reject, timer };
      this.port.postMessage(
        {
          type: 'frame',
          id,
          width: frame.width,
          height: frame.height,
          pixels: frame.pixels,
          enhance,
        },
        [frame.pixels],
      );
    });
  }

  setBoost(enabled: boolean): void {
    if (this.disposed || this.failure) return;
    this.port.postMessage({ type: 'boost', enabled });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const error = new VisionError('disposed', 'The scanner is stopped');
    this.rejectAll(error);
    try {
      this.port.postMessage({ type: 'dispose' });
    } finally {
      this.port.terminate();
    }
  }

  private handle(message: WorkerResponse): void {
    switch (message.type) {
      case 'ready': {
        this.readyDecoder = message.decoder;
        for (const waiter of this.readyWaiters.splice(0)) waiter.resolve(message.decoder);
        break;
      }
      case 'boost':
        this.options.onBoostState?.(message.state, message.reason ?? null);
        break;
      case 'result': {
        const pending = this.pending;
        if (pending?.id !== message.id) return; // a late answer to a frame we already gave up on
        this.settle();
        pending.resolve(message.analysis);
        break;
      }
      case 'failed': {
        const error = new VisionError('worker-failed', message.message);
        if (message.id === null) {
          this.fail(error);
          return;
        }
        const pending = this.pending;
        if (pending?.id !== message.id) return;
        // A frame that cannot be analysed is not the end of the scanner: only this one frame is lost.
        this.settle();
        pending.reject(error);
        break;
      }
    }
  }

  private settle(): void {
    if (this.pending) this.clearTimer(this.pending.timer);
    this.pending = null;
  }

  /** The worker is broken or stuck: everything waiting on it fails, and so does everything after. */
  private fail(error: VisionError): void {
    if (this.disposed) return;
    this.failure = error;
    this.rejectAll(error);
  }

  private rejectAll(error: VisionError): void {
    const pending = this.pending;
    this.settle();
    pending?.reject(error);
    for (const waiter of this.readyWaiters.splice(0)) waiter.reject(error);
  }
}
