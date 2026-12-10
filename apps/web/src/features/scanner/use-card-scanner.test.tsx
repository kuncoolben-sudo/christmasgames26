import { act, renderHook } from '@testing-library/react';
import type { TrackerEvent } from '@reindeer/vision';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeWorker, ManualScheduler, domError, fakeCamera, flush } from '../../../test/scan-fakes';
import { analysis, detection } from '../../../test/scan-fixtures';
import type { FrameGrabber } from './pipeline/frame-grabber';
import type { ScanSnapshot } from './pipeline/scan-pipeline';
import { useCardScanner } from './use-card-scanner';

const grabber: FrameGrabber = {
  grab: () => ({ width: 16, height: 9, pixels: new ArrayBuffer(16 * 9 * 4) }),
};

function mount(camera = fakeCamera()) {
  const workers: FakeWorker[] = [];
  const scheduler = new ManualScheduler();
  const events: TrackerEvent[] = [];
  const snapshots: ScanSnapshot[] = [];
  const clock = { now: 1_000 };
  const video = document.createElement('video');
  video.play = () => Promise.resolve();

  const hook = renderHook(() =>
    useCardScanner({
      createWorker: () => {
        const worker = new FakeWorker();
        workers.push(worker);
        return worker;
      },
      createGrabber: () => grabber,
      getEnvironment: () => camera.environment,
      scheduler,
      now: () => clock.now,
      onEvent: (event) => events.push(event),
      onSnapshot: (snapshot) => snapshots.push(snapshot),
    }),
  );
  hook.result.current.videoRef.current = video;

  const worker = (index = workers.length - 1): FakeWorker => {
    const found = workers[index];
    if (!found) throw new Error(`no worker ${index}`);
    return found;
  };

  /**
   * Taps "Start camera" and lets the camera open. `done` settles once the worker is ready as well (it is wrapped,
   * because awaiting a bare promise here would wait for the worker too).
   */
  const start = async (): Promise<{ done: Promise<void> }> => {
    let done: Promise<void> = Promise.resolve();
    await act(async () => {
      done = hook.result.current.start();
      await flush();
    });
    return { done };
  };
  /** The current worker finishes warming up. */
  const workerReady = async (started: Promise<void>, decoder: 'zxing' | 'jsqr' = 'zxing') => {
    await act(async () => {
      worker().reply({ type: 'ready', decoder });
      await started;
    });
  };
  /** One scan step, answered with what the camera "saw". */
  const scanFrame = async (seen = analysis()) => {
    clock.now += 100; // the loop takes at most 15 frames a second
    await act(async () => {
      await scheduler.tick();
    });
    await act(async () => {
      worker().reply({ type: 'result', id: worker().lastFrame().id, analysis: seen });
      await flush();
    });
  };

  return {
    ...hook,
    camera,
    workers,
    worker,
    scheduler,
    events,
    snapshots,
    clock,
    start,
    workerReady,
    scanFrame,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('before the tap', () => {
  it('opens nothing: no camera, no worker, no loop', () => {
    const s = mount();
    expect(s.result.current.camera.status).toBe('idle');
    expect(s.result.current.engine.status).toBe('idle');
    expect(s.result.current.snapshot).toBeNull();
    expect(s.workers).toHaveLength(0);
    expect(s.camera.getUserMedia).not.toHaveBeenCalled();
    expect(s.scheduler.waiting).toBe(false);
  });
});

describe('starting', () => {
  it('warms the worker up while the person is still answering the camera prompt', async () => {
    const s = mount(fakeCamera({ holdPermission: true }));
    let started: Promise<void> = Promise.resolve();
    await act(async () => {
      started = s.result.current.start();
      await flush();
    });
    // The permission prompt is still open, and the worker has already been asked to start.
    expect(s.result.current.camera.status).toBe('starting');
    expect(s.workers).toHaveLength(1);
    expect(s.worker().messages('init')).toHaveLength(1);

    await act(async () => {
      s.worker().reply({ type: 'ready', decoder: 'zxing' });
      await flush();
    });
    // The worker is ready but the camera is not yet: nothing is read until both are.
    expect(s.result.current.engine.status).toBe('starting');
    expect(s.scheduler.waiting).toBe(false);

    await act(async () => {
      s.camera.allow();
      await started;
    });
    expect(s.result.current.camera.status).toBe('live');
    expect(s.result.current.engine).toMatchObject({ status: 'ready', decoder: 'zxing' });
    expect(s.scheduler.waiting).toBe(true);
  });

  it('shows what the camera really gave, and plays the picture muted and inline for Safari', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);
    expect(s.result.current.camera.settings).toMatchObject({ width: 1920, height: 1080 });
    const video = s.result.current.videoRef.current;
    expect(video?.muted).toBe(true);
    expect(video?.playsInline).toBe(true);
  });

  it('reads frames and publishes the cards, once the camera and the worker are both ready', async () => {
    const s = mount();
    const { done: started } = await s.start();
    expect(s.result.current.engine.status).toBe('starting');
    expect(s.scheduler.waiting).toBe(false);

    await s.workerReady(started);
    await s.scanFrame(analysis([detection('T07', 'C')]));

    const frame = s.worker().lastFrame();
    expect(frame).toMatchObject({ width: 16, height: 9, enhance: false });
    const seen = s.result.current.snapshot;
    expect(seen?.cards.map((c) => [c.cardCode, c.latest])).toEqual([['T07', 'C']]);
    expect(seen?.stats.framesAnalyzed).toBe(1);
  });

  it('turns the extra clean-up on when asked, and uses it once the worker says it is loaded', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);

    act(() => s.result.current.setBoostMode('on'));
    expect(s.result.current.boostMode).toBe('on');
    expect(s.worker().messages('boost')).toEqual([{ type: 'boost', enabled: true }]);

    await act(async () => {
      s.worker().reply({ type: 'boost', state: 'ready' });
      await flush();
    });
    expect(s.result.current.boostState).toBe('ready');

    await s.scanFrame();
    expect(s.worker().lastFrame().enhance).toBe(true);
  });

  it('says why the extra clean-up could not start, keeps scanning without it, and forgets the reason on stop', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);

    act(() => s.result.current.setBoostMode('on'));
    await act(async () => {
      s.worker().reply({ type: 'boost', state: 'failed', reason: 'blocked by the page policy' });
      await flush();
    });
    expect(s.result.current.boostState).toBe('failed');
    expect(s.result.current.boostReason).toBe('blocked by the page policy');

    await s.scanFrame();
    expect(s.worker().lastFrame().enhance).toBe(false);
    expect(s.result.current.snapshot?.stats.framesAnalyzed).toBe(1);

    act(() => s.result.current.stop());
    expect(s.result.current.boostReason).toBeNull();
    expect(s.result.current.boostState).toBe('off');
  });

  it('tells its owner about every look at the picture, as it is analysed', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);
    expect(s.snapshots).toHaveLength(0);

    await s.scanFrame(analysis([detection('T07', 'C')]));
    await s.scanFrame(analysis([detection('T07', 'C')]));
    expect(s.snapshots).toHaveLength(2);
    expect(s.snapshots.map((snapshot) => snapshot.stats.framesAnalyzed)).toEqual([1, 2]);
    expect(s.snapshots.at(-1)?.cards.map((card) => card.cardCode)).toEqual(['T07']);
  });

  it('forgets the cards seen so far on reset', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);
    await s.scanFrame(analysis([detection('T02', 'B')]));
    expect(s.result.current.snapshot?.cards).toHaveLength(1);

    act(() => s.result.current.reset());
    expect(s.result.current.snapshot?.cards).toEqual([]);
  });
});

describe('when something is wrong', () => {
  it('names a refused camera, and shuts the worker down again', async () => {
    const s = mount(fakeCamera({ failWith: domError('NotAllowedError') }));
    const { done: started } = await s.start();
    await act(async () => {
      s.worker().reply({ type: 'ready', decoder: 'zxing' });
      await started;
    });
    expect(s.result.current.camera).toMatchObject({ status: 'error', error: 'denied' });
    expect(s.result.current.engine.status).toBe('idle');
    expect(s.worker().terminated).toBe(true);
    expect(s.scheduler.waiting).toBe(false);
  });

  it('reports a worker that cannot start, keeps the camera, and tries again on the next tap', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await act(async () => {
      s.worker().reply({ type: 'failed', id: null, message: 'WebAssembly is blocked' });
      await started;
    });
    expect(s.result.current.engine).toMatchObject({
      status: 'failed',
      error: 'WebAssembly is blocked',
    });
    expect(s.result.current.camera.status).toBe('live');
    expect(s.worker(0).terminated).toBe(true);

    const { done: again } = await s.start();
    expect(s.workers).toHaveLength(2);
    await s.workerReady(again);
    expect(s.result.current.engine.status).toBe('ready');
  });

  it('replaces a worker that breaks while scanning, twice at most, then says so', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);

    const breakCurrentWorker = async (): Promise<void> => {
      await act(async () => {
        s.worker().crash('out of memory');
        await flush();
      });
      // Three frames in a row fail before the worker is given up on.
      for (let i = 0; i < 3; i += 1) {
        s.clock.now += 100;
        await act(async () => {
          await s.scheduler.tick();
        });
      }
    };

    await breakCurrentWorker();
    expect(s.workers).toHaveLength(2);
    expect(s.worker(0).terminated).toBe(true);
    expect(s.result.current.engine.status).toBe('starting');
    await act(async () => {
      s.worker().reply({ type: 'ready', decoder: 'zxing' });
      await flush();
    });
    expect(s.result.current.engine.status).toBe('ready');
    expect(s.result.current.camera.status).toBe('live');

    await breakCurrentWorker();
    expect(s.workers).toHaveLength(3);
    await act(async () => {
      s.worker().reply({ type: 'ready', decoder: 'zxing' });
      await flush();
    });

    await breakCurrentWorker();
    expect(s.workers).toHaveLength(3);
    expect(s.result.current.engine).toMatchObject({ status: 'failed', error: 'out of memory' });
    expect(s.worker(2).terminated).toBe(true);
    expect(s.scheduler.waiting).toBe(false);
  });

  it('notices when the system takes the camera away, and stops reading', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);
    await s.scanFrame(analysis([detection('T07', 'C')]));

    act(() => s.camera.end());
    expect(s.result.current.camera).toMatchObject({ status: 'error', error: 'interrupted' });
    expect(s.result.current.engine.status).toBe('idle');
    expect(s.worker().terminated).toBe(true);
    expect(s.scheduler.waiting).toBe(false);
  });
});

describe('stopping', () => {
  it('releases the camera and the worker and forgets the picture', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);
    await s.scanFrame(analysis([detection('T07', 'C')]));

    act(() => s.result.current.stop());
    expect(s.camera.track.stop).toHaveBeenCalled();
    expect(s.worker().terminated).toBe(true);
    expect(s.result.current).toMatchObject({
      camera: { status: 'idle' },
      engine: { status: 'idle' },
      snapshot: null,
    });
    expect(s.scheduler.waiting).toBe(false);
  });

  it('while the worker is still warming up leaves nothing running', async () => {
    const s = mount();
    const { done: started } = await s.start();
    act(() => s.result.current.stop());
    expect(s.worker().terminated).toBe(true);
    await act(async () => {
      s.worker().reply({ type: 'ready', decoder: 'zxing' });
      await started;
    });
    expect(s.result.current.engine.status).toBe('idle');
    expect(s.scheduler.waiting).toBe(false);
  });

  it('happens by itself when the page is left', async () => {
    const s = mount();
    const { done: started } = await s.start();
    await s.workerReady(started);
    s.unmount();
    expect(s.camera.track.stop).toHaveBeenCalled();
    expect(s.worker().terminated).toBe(true);
    expect(s.scheduler.waiting).toBe(false);
  });
});
