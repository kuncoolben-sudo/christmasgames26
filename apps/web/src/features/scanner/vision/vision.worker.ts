import {
  createEngine,
  createJsqrDecoder,
  createOpenCvEnhancer,
  createZxingDecoder,
  type Engine,
  type ImageDataLike,
  type QrDecoder,
} from '@reindeer/vision';
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { loadOpenCv } from './opencv-loader';
import type { BoostState, WorkerRequest, WorkerResponse } from './protocol';

/**
 * The vision worker: receives camera frames, finds the answer cards in them and sends back what it found.
 * No DOM here — only the engine from `@reindeer/vision`.
 */

/** The part of a dedicated worker's global scope that is used (the DOM typings, not the worker ones, are loaded). */
interface WorkerScope {
  postMessage(message: WorkerResponse): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
}
const scope = self as unknown as WorkerScope;

function send(message: WorkerResponse): void {
  scope.postMessage(message);
}

interface Built {
  engine: Engine;
  /** The decoder that reads the frames: WebAssembly ZXing, or the JavaScript one when that cannot run. */
  decoder: 'zxing' | 'jsqr';
}

let built: Built | null = null;
let starting: Promise<Built> | null = null;
let boost: BoostState = 'off';
let openCvLoad: Promise<unknown> | null = null;

function setBoost(state: BoostState, reason?: string): void {
  boost = state;
  send(reason === undefined ? { type: 'boost', state } : { type: 'boost', state, reason });
}

/** A blank frame: decoding it finds nothing, but forces the WebAssembly module to be compiled and instantiated. */
function blankFrame(): ImageDataLike {
  return { data: new Uint8ClampedArray(64 * 64 * 4).fill(255), width: 64, height: 64 };
}

async function build(): Promise<Built> {
  const jsqr = createJsqrDecoder();
  const zxing = createZxingDecoder({
    overrides: {
      // Our own copy of the file, fingerprinted by the bundler — never a third-party CDN.
      locateFile: (path: string, prefix: string) =>
        path.endsWith('.wasm') ? zxingWasmUrl : prefix + path,
    },
  });
  const enhancer = createOpenCvEnhancer({ loadOpenCv });
  const onEnhancerError = (error: unknown): void => setBoost('failed', describe(error));
  try {
    await zxing.decode(blankFrame(), 1);
    return {
      engine: createEngine({ primary: zxing, fallback: jsqr, enhancer, onEnhancerError }),
      decoder: 'zxing',
    };
  } catch {
    // WebAssembly is unavailable (an old phone, or a policy that forbids it): the pure-JavaScript decoder carries on.
    zxing.dispose?.();
    const primary: QrDecoder = jsqr;
    return { engine: createEngine({ primary, enhancer, onEnhancerError }), decoder: 'jsqr' };
  }
}

function ensureEngine(): Promise<Built> {
  starting ??= build().then((result) => {
    built = result;
    return result;
  });
  starting.catch(() => {
    starting = null;
  });
  return starting;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function startBoost(): void {
  if (boost === 'loading' || boost === 'ready') return;
  setBoost('loading');
  openCvLoad ??= loadOpenCv();
  openCvLoad.then(
    () => setBoost('ready'),
    (error: unknown) => {
      openCvLoad = null;
      setBoost('failed', describe(error));
    },
  );
}

async function analyse(request: Extract<WorkerRequest, { type: 'frame' }>): Promise<void> {
  try {
    const { engine } = built ?? (await ensureEngine());
    const frame: ImageDataLike = {
      data: new Uint8ClampedArray(request.pixels),
      width: request.width,
      height: request.height,
    };
    const analysis = await engine.analyze(frame, { enhance: request.enhance && boost === 'ready' });
    send({ type: 'result', id: request.id, analysis });
  } catch (error) {
    send({ type: 'failed', id: request.id, message: describe(error) });
  }
}

scope.onmessage = (event) => {
  const request = event.data;
  switch (request.type) {
    case 'init':
      ensureEngine().then(
        (result) => send({ type: 'ready', decoder: result.decoder }),
        (error: unknown) => send({ type: 'failed', id: null, message: describe(error) }),
      );
      break;
    case 'boost':
      if (request.enabled) startBoost();
      else if (boost !== 'failed') setBoost('off');
      break;
    case 'frame':
      void analyse(request);
      break;
    case 'dispose':
      built?.engine.dispose();
      built = null;
      starting = null;
      break;
  }
};
