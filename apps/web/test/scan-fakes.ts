import type { WorkerRequest, WorkerResponse } from '../src/features/scanner/vision/protocol';
import type { WorkerPort } from '../src/features/scanner/vision/vision-client';
import type { Scheduler } from '../src/features/scanner/pipeline/scan-pipeline';
import type { CameraEnvironment } from '../src/features/scanner/camera/camera';
import { vi } from 'vitest';

/** A vision worker the test talks to by hand: it records what the page sent and answers when told to. */
export class FakeWorker implements WorkerPort {
  readonly sent: { message: WorkerRequest; transfer: Transferable[] | undefined }[] = [];
  terminated = false;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;

  postMessage(message: WorkerRequest, transfer?: Transferable[]): void {
    this.sent.push({ message, transfer });
  }
  terminate(): void {
    this.terminated = true;
  }
  /** The worker answers. */
  reply(message: WorkerResponse): void {
    this.onmessage?.({ data: message } as MessageEvent<WorkerResponse>);
  }
  /** The worker dies. */
  crash(text: string): void {
    this.onerror?.({ message: text } as ErrorEvent);
  }
  messages(type: WorkerRequest['type']): WorkerRequest[] {
    return this.sent.map((s) => s.message).filter((m) => m.type === type);
  }
  lastFrame(): Extract<WorkerRequest, { type: 'frame' }> {
    const last = this.messages('frame').at(-1);
    if (last?.type !== 'frame') throw new Error('no frame was sent');
    return last;
  }
}

/** Lets promise chains that are already resolvable run to their end. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

/** A scheduler the test drives by hand: nothing runs until `tick()`. */
export class ManualScheduler implements Scheduler {
  private callback: (() => void) | null = null;
  next(callback: () => void): () => void {
    this.callback = callback;
    return () => {
      if (this.callback === callback) this.callback = null;
    };
  }
  get waiting(): boolean {
    return this.callback !== null;
  }
  /** Fires the waiting callback and lets the asynchronous step it starts run to its end. */
  async tick(): Promise<void> {
    const callback = this.callback;
    this.callback = null;
    callback?.();
    await flush();
  }
}

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

export function domError(name: string): Error {
  return Object.assign(new Error(name), { name });
}

/** A camera the test opens and ends by hand. */
export function fakeCamera(options: { holdPermission?: boolean; failWith?: Error } = {}) {
  const listeners = new Map<string, () => void>();
  const track = {
    label: 'Back Camera',
    readyState: 'live',
    stop: vi.fn(),
    getSettings: () => ({ width: 1920, height: 1080, frameRate: 30, deviceId: 'cam-1' }),
    addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
  };
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  let allow: () => void = () => undefined;
  const getUserMedia = vi.fn(() => {
    if (options.failWith) return Promise.reject(options.failWith);
    if (options.holdPermission) {
      return new Promise<MediaStream>((resolve) => {
        allow = () => resolve(stream as unknown as MediaStream);
      });
    }
    return Promise.resolve(stream as unknown as MediaStream);
  });
  const environment: CameraEnvironment = {
    mediaDevices: { getUserMedia },
    isSecureContext: true,
    userAgent: IPHONE_SAFARI,
  };
  return {
    track,
    getUserMedia,
    environment,
    /** The person taps "Allow". */
    allow: () => allow(),
    /** The system takes the camera away (a phone call, say). */
    end: () => listeners.get('ended')?.(),
  };
}
