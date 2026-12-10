import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { DecoderName, TrackerEvent } from '@reindeer/vision';
import type { CameraEnvironment, CameraRequest } from './camera/camera';
import { useCamera, type CameraState } from './camera/use-camera';
import { useWakeLock } from './camera/use-wake-lock';
import { createFrameGrabber, type FrameGrabber } from './pipeline/frame-grabber';
import {
  ScanPipeline,
  type BoostMode,
  type ScanSnapshot,
  type Scheduler,
} from './pipeline/scan-pipeline';
import type { BoostState } from './vision/protocol';
import { VisionClient, type VisionError, type WorkerPort } from './vision/vision-client';

/**
 * Everything the scanner screens need, in one hook: the phone's camera, the vision worker, the scan loop and the
 * tracker's view of the cards. Nothing starts until `start()` is called (from a tap).
 */

export type EngineStatus = 'idle' | 'starting' | 'ready' | 'failed';

export interface EngineState {
  status: EngineStatus;
  /** The decoder reading the frames, once known. */
  decoder: DecoderName | null;
  error: string | null;
}

export interface CardScannerOptions {
  /** Called for every change a card goes through: became steady, was turned away, left the picture. */
  onEvent?: (event: TrackerEvent) => void;
  /** Called with every new look at the picture (several times a second while scanning). */
  onSnapshot?: (snapshot: ScanSnapshot) => void;
  /** Test hooks: replace the browser pieces. */
  createWorker?: () => WorkerPort;
  createGrabber?: () => FrameGrabber;
  getEnvironment?: () => CameraEnvironment;
  scheduler?: Scheduler;
  now?: () => number;
}

export interface CardScanner {
  videoRef: RefObject<HTMLVideoElement | null>;
  camera: CameraState;
  engine: EngineState;
  /** The latest reading of the picture; `null` until the first frame has been analysed. */
  snapshot: ScanSnapshot | null;
  boostMode: BoostMode;
  boostState: BoostState;
  /** Why the extra clean-up could not start, when it could not. */
  boostReason: string | null;
  start(request?: CameraRequest): Promise<void>;
  stop(): void;
  setBoostMode(mode: BoostMode): void;
  /** Forgets the cards seen so far (a fresh start for a card check). */
  reset(): void;
}

const INITIAL_ENGINE: EngineState = { status: 'idle', decoder: null, error: null };

interface Prepared {
  client: VisionClient;
  decoder: DecoderName;
  /** Which start this belongs to; a newer start or a stop makes it stale. */
  token: number;
}
/** The worker is rebuilt this many times after it breaks before giving up. */
const MAX_ENGINE_RESTARTS = 2;

function defaultCreateWorker(): WorkerPort {
  return new Worker(new URL('./vision/vision.worker.ts', import.meta.url), {
    type: 'module',
  }) as unknown as WorkerPort;
}

export function useCardScanner(options: CardScannerOptions = {}): CardScanner {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const {
    state: camera,
    start: startCamera,
    stop: stopCamera,
  } = useCamera(videoRef, options.getEnvironment);
  const [engine, setEngine] = useState<EngineState>(INITIAL_ENGINE);
  const [snapshot, setSnapshot] = useState<ScanSnapshot | null>(null);
  const [boostMode, setBoostModeState] = useState<BoostMode>('auto');
  const [boostState, setBoostState] = useState<BoostState>('off');
  const [boostReason, setBoostReason] = useState<string | null>(null);

  // The latest callbacks and options, read when needed without restarting anything.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const boostModeRef = useRef<BoostMode>('auto');
  const client = useRef<VisionClient | null>(null);
  const pipeline = useRef<ScanPipeline | null>(null);
  const restarts = useRef(0);
  const session = useRef(0);

  const teardownEngine = useCallback(() => {
    pipeline.current?.stop();
    pipeline.current = null;
    client.current?.dispose();
    client.current = null;
  }, []);

  /** Starts the worker and waits until its decoder is warm. Nothing is analysed yet. */
  const prepareEngine = useCallback(async (): Promise<Prepared | null> => {
    session.current += 1;
    const mine = session.current;
    teardownEngine();
    setEngine({ status: 'starting', decoder: null, error: null });
    setBoostState('off');
    setBoostReason(null);

    let created: VisionClient;
    try {
      const worker = (latest.current.createWorker ?? defaultCreateWorker)();
      created = new VisionClient(worker, {
        onBoostState: (state, reason) => {
          setBoostState(state);
          setBoostReason(reason);
          pipeline.current?.noteBoostState(state);
        },
      });
    } catch (error) {
      setEngine({ status: 'failed', decoder: null, error: describe(error) });
      return null;
    }
    client.current = created;

    try {
      const decoder = await created.init();
      return session.current === mine ? { client: created, decoder, token: mine } : null;
    } catch (error) {
      if (session.current !== mine) return null;
      teardownEngine();
      setEngine({ status: 'failed', decoder: null, error: describe(error) });
      return null;
    }
  }, [teardownEngine]);

  /** Puts the scan loop on a prepared worker and the open camera. */
  const runEngine = useCallback(
    function run(prepared: Prepared): boolean {
      const video = videoRef.current;
      if (!video || session.current !== prepared.token) return false;
      const loop = new ScanPipeline({
        video,
        vision: prepared.client,
        grabber: (latest.current.createGrabber ?? createFrameGrabber)(),
        ...(latest.current.scheduler ? { scheduler: latest.current.scheduler } : {}),
        ...(latest.current.now ? { now: latest.current.now } : {}),
        boostMode: boostModeRef.current,
        onUpdate: (update) => {
          setSnapshot(update);
          latest.current.onSnapshot?.(update);
        },
        onEvent: (event) => latest.current.onEvent?.(event),
        onFatal: (error: VisionError) => {
          if (session.current !== prepared.token) return;
          teardownEngine();
          if (restarts.current < MAX_ENGINE_RESTARTS) {
            // A broken worker is replaced (a few times) without touching the camera.
            restarts.current += 1;
            void prepareEngine().then((next) => {
              if (next) run(next);
            });
          } else {
            setEngine({ status: 'failed', decoder: null, error: error.message });
          }
        },
      });
      pipeline.current = loop;
      setEngine({ status: 'ready', decoder: prepared.decoder, error: null });
      loop.start();
      return true;
    },
    [prepareEngine, teardownEngine],
  );

  const start = useCallback(
    async (request?: CameraRequest): Promise<void> => {
      restarts.current = 0;
      setSnapshot(null);
      // The worker warms up while the person answers the camera permission prompt, so no time is lost afterwards.
      const preparing = prepareEngine();
      const live = await startCamera(request);
      const prepared = await preparing;
      if (!live) {
        teardownEngine();
        return;
      }
      if (prepared) runEngine(prepared);
    },
    [prepareEngine, runEngine, startCamera, teardownEngine],
  );

  const stop = useCallback(() => {
    session.current += 1;
    teardownEngine();
    stopCamera();
    setEngine(INITIAL_ENGINE);
    setSnapshot(null);
    setBoostState('off');
    setBoostReason(null);
  }, [stopCamera, teardownEngine]);

  const setBoostMode = useCallback((mode: BoostMode) => {
    boostModeRef.current = mode;
    setBoostModeState(mode);
    pipeline.current?.setBoostMode(mode);
  }, []);

  const reset = useCallback(() => {
    pipeline.current?.reset();
  }, []);

  // The camera went away on its own (taken by the system): the loop has nothing to read any more.
  const cameraGone = camera.status === 'error' || camera.status === 'idle';
  useEffect(() => {
    if (!cameraGone) return;
    session.current += 1;
    teardownEngine();
  }, [cameraGone, teardownEngine]);

  useEffect(
    () => () => {
      session.current += 1;
      teardownEngine();
    },
    [teardownEngine],
  );

  useWakeLock(camera.status === 'live');

  return {
    videoRef,
    camera,
    // Without a camera there is nothing for the reader to be doing, whatever state it was left in.
    engine: cameraGone ? INITIAL_ENGINE : engine,
    snapshot,
    boostMode,
    boostState,
    boostReason,
    start,
    stop,
    setBoostMode,
    reset,
  };
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
