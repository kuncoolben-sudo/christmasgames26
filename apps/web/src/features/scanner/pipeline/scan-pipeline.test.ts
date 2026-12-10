import type { FrameAnalysis, TrackerEvent } from '@reindeer/vision';
import { describe, expect, it, vi } from 'vitest';
import { ManualScheduler, flush } from '../../../../test/scan-fakes';
import { analysis, detection } from '../../../../test/scan-fixtures';
import type { BoostState } from '../vision/protocol';
import { VisionError, type FramePixels, type VisionPort } from '../vision/vision-client';
import type { FrameGrabber } from './frame-grabber';
import { ScanPipeline, type BoostMode, type ScanSnapshot } from './scan-pipeline';

class FakeVision implements VisionPort {
  readonly frames: { frame: FramePixels; enhance: boolean }[] = [];
  readonly boostCalls: boolean[] = [];
  /** What the next `analyze` does. */
  next: () => Promise<FrameAnalysis> = () => Promise.resolve(analysis());
  hold: { resolve: (a: FrameAnalysis) => void } | null = null;
  analyze(frame: FramePixels, enhance: boolean): Promise<FrameAnalysis> {
    this.frames.push({ frame, enhance });
    return this.next();
  }
  setBoost(enabled: boolean): void {
    this.boostCalls.push(enabled);
  }
}

const video = { videoWidth: 1920, videoHeight: 1080, readyState: 4 };
const grabber: FrameGrabber = {
  grab: (_video, maxLongSide) => ({
    width: Math.min(1920, maxLongSide),
    height: Math.round((Math.min(1920, maxLongSide) * 9) / 16),
    pixels: new ArrayBuffer(16),
  }),
};

interface Setup {
  pipeline: ScanPipeline;
  vision: FakeVision;
  scheduler: ManualScheduler;
  clock: { now: number };
  snapshots: ScanSnapshot[];
  events: TrackerEvent[];
  fatal: VisionError[];
  visible: { value: boolean };
}

function setup(
  options: { boostMode?: BoostMode; config?: Parameters<typeof make>[0] } = {},
): Setup {
  return make(options.config, options.boostMode);
}

function make(
  config: ConstructorParameters<typeof ScanPipeline>[0]['config'],
  boostMode?: BoostMode,
): Setup {
  const vision = new FakeVision();
  const scheduler = new ManualScheduler();
  const clock = { now: 1_000 };
  const snapshots: ScanSnapshot[] = [];
  const events: TrackerEvent[] = [];
  const fatal: VisionError[] = [];
  const visible = { value: true };
  const pipeline = new ScanPipeline({
    video,
    vision,
    grabber,
    scheduler,
    now: () => clock.now,
    isVisible: () => visible.value,
    config,
    boostMode,
    onUpdate: (s) => snapshots.push(s),
    onEvent: (e) => events.push(e),
    onFatal: (e) => fatal.push(e),
  });
  return { pipeline, vision, scheduler, clock, snapshots, events, fatal, visible };
}

describe('the loop', () => {
  it('does nothing until it is started, and nothing after it is stopped', async () => {
    const s = setup();
    expect(s.scheduler.waiting).toBe(false);
    s.pipeline.start();
    expect(s.scheduler.waiting).toBe(true);
    s.pipeline.stop();
    expect(s.scheduler.waiting).toBe(false);
    await s.scheduler.tick();
    expect(s.vision.frames).toHaveLength(0);
  });

  it('analyses a frame, publishes what the tracker made of it, and asks for the next', async () => {
    const s = setup();
    s.vision.next = () => Promise.resolve(analysis([detection('T07', 'C')]));
    s.pipeline.start();
    await s.scheduler.tick();

    expect(s.vision.frames).toHaveLength(1);
    const snapshot = s.snapshots.at(-1);
    expect(snapshot?.cards.map((c) => [c.cardCode, c.state])).toEqual([['T07', 'settling']]);
    expect(snapshot?.detections).toHaveLength(1);
    expect(snapshot?.stats.frame).toEqual({ width: 1920, height: 1080 });
    expect(snapshot?.stats.framesAnalyzed).toBe(1);
    expect(snapshot?.stats.decoder).toBe('zxing');
    expect(s.scheduler.waiting).toBe(true);
  });

  it('never has two frames in flight: the next one waits for the answer', async () => {
    const s = setup();
    let release: (a: FrameAnalysis) => void = () => undefined;
    s.vision.next = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    s.pipeline.start();
    await s.scheduler.tick();
    expect(s.vision.frames).toHaveLength(1);
    expect(s.scheduler.waiting).toBe(false); // not rescheduled until the answer is in

    release(analysis());
    await flush();
    expect(s.scheduler.waiting).toBe(true);
  });

  it('keeps to the frame rate it was given', async () => {
    const s = setup({ config: { targetFps: 10 } });
    s.pipeline.start();
    await s.scheduler.tick();
    s.clock.now += 40; // too soon for 10 fps (100 ms apart)
    await s.scheduler.tick();
    expect(s.vision.frames).toHaveLength(1);
    s.clock.now += 70;
    await s.scheduler.tick();
    expect(s.vision.frames).toHaveLength(2);
  });

  it('does not look while the page is hidden, and resumes when it is shown', async () => {
    const s = setup();
    s.pipeline.start();
    s.visible.value = false;
    await s.scheduler.tick();
    expect(s.vision.frames).toHaveLength(0);
    expect(s.scheduler.waiting).toBe(true);
    s.visible.value = true;
    s.clock.now += 200;
    await s.scheduler.tick();
    expect(s.vision.frames).toHaveLength(1);
  });

  it('turns a card steady after a few agreeing frames and says so once', async () => {
    const s = setup();
    s.vision.next = () => Promise.resolve(analysis([detection('T03', 'B')]));
    s.pipeline.start();
    for (let i = 0; i < 4; i += 1) {
      await s.scheduler.tick();
      s.clock.now += 120;
    }
    expect(s.events.filter((e) => e.type === 'steady')).toHaveLength(1);
    expect(s.snapshots.at(-1)?.cards[0]).toMatchObject({
      cardCode: 'T03',
      option: 'B',
      state: 'steady',
    });
  });

  it('forgets the cards on reset', async () => {
    const s = setup();
    s.vision.next = () => Promise.resolve(analysis([detection('T03', 'B')]));
    s.pipeline.start();
    await s.scheduler.tick();
    s.pipeline.reset();
    expect(s.snapshots.at(-1)?.cards).toEqual([]);
  });
});

describe('when frames are slow', () => {
  it('steps the analysed size down, tells the screen, and stops at the floor', async () => {
    const s = setup({ config: { slowFramesBeforeStepDown: 2, slowFrameMs: 100 } });
    s.vision.next = () => {
      s.clock.now += 150; // every frame takes 150 ms
      return Promise.resolve(analysis());
    };
    s.pipeline.start();
    const sizes: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      await s.scheduler.tick();
      sizes.push(s.vision.frames.at(-1)?.frame.width ?? 0);
    }
    expect(sizes[0]).toBe(1920);
    expect(sizes).toContain(1280);
    expect(Math.min(...sizes)).toBe(960);
    expect(sizes.at(-1)).toBe(960);
    expect(s.snapshots.at(-1)?.stats.resolutionLimited).toBe(true);
  });

  it('does not reduce anything while frames are quick', async () => {
    const s = setup();
    s.pipeline.start();
    for (let i = 0; i < 20; i += 1) {
      await s.scheduler.tick();
      s.clock.now += 100;
    }
    expect(new Set(s.vision.frames.map((f) => f.frame.width))).toEqual(new Set([1920]));
    expect(s.snapshots.at(-1)?.stats.resolutionLimited).toBe(false);
  });
});

describe('the rescue stage', () => {
  it('in auto mode is requested after a few quiet seconds, once, and used when it is ready', async () => {
    const s = setup({ boostMode: 'auto', config: { boostAfterMs: 5_000 } });
    s.pipeline.start();
    await s.scheduler.tick();
    expect(s.vision.boostCalls).toEqual([]);

    s.clock.now += 5_001;
    await s.scheduler.tick();
    expect(s.vision.boostCalls).toEqual([true]);
    expect(s.vision.frames.at(-1)?.enhance).toBe(false); // still loading

    s.pipeline.noteBoostState('loading');
    s.clock.now += 200;
    await s.scheduler.tick();
    expect(s.vision.boostCalls).toEqual([true]); // asked only once

    s.pipeline.noteBoostState('ready');
    s.clock.now += 200;
    await s.scheduler.tick();
    expect(s.vision.frames.at(-1)?.enhance).toBe(true);
    expect(s.snapshots.at(-1)?.stats.boost).toBe('ready');
  });

  it('is not requested while cards are being read', async () => {
    const s = setup({ boostMode: 'auto', config: { boostAfterMs: 5_000 } });
    s.vision.next = () => Promise.resolve(analysis([detection('T01', 'A')]));
    s.pipeline.start();
    for (let i = 0; i < 100; i += 1) {
      await s.scheduler.tick();
      s.clock.now += 200; // 20 s in all
    }
    expect(s.vision.boostCalls).toEqual([]);
  });

  it('is requested at once in "on" mode and never in "off" mode', async () => {
    const on = setup({ boostMode: 'on' });
    on.pipeline.start();
    expect(on.vision.boostCalls).toEqual([true]);

    const off = setup({ boostMode: 'off', config: { boostAfterMs: 10 } });
    off.pipeline.start();
    off.clock.now += 1_000;
    await off.scheduler.tick();
    off.pipeline.noteBoostState('ready');
    off.clock.now += 200;
    await off.scheduler.tick();
    expect(off.vision.boostCalls).toEqual([]);
    expect(off.vision.frames.at(-1)?.enhance).toBe(false);
  });

  it('can be switched off again', async () => {
    const s = setup({ boostMode: 'on' });
    s.pipeline.start();
    s.pipeline.setBoostMode('off');
    expect(s.vision.boostCalls).toEqual([true, false]);
  });
});

describe('failures', () => {
  it('skips a frame that failed and carries on', async () => {
    const s = setup();
    s.vision.next = () => Promise.reject(new VisionError('worker-failed', 'bad frame'));
    s.pipeline.start();
    await s.scheduler.tick();
    s.vision.next = () => Promise.resolve(analysis());
    s.clock.now += 200;
    await s.scheduler.tick();
    expect(s.fatal).toEqual([]);
    expect(s.snapshots).toHaveLength(1);
  });

  it('reports a worker that keeps failing, once, and stops', async () => {
    const s = setup({ config: { failuresBeforeFatal: 3 } });
    s.vision.next = () => Promise.reject(new VisionError('worker-failed', 'dead'));
    s.pipeline.start();
    for (let i = 0; i < 5; i += 1) {
      await s.scheduler.tick();
      s.clock.now += 200;
    }
    expect(s.fatal).toHaveLength(1);
    expect(s.fatal[0]?.message).toBe('dead');
    expect(s.scheduler.waiting).toBe(false);
  });

  it('a good frame in between resets the count', async () => {
    const s = setup({ config: { failuresBeforeFatal: 3 } });
    const sequence = ['bad', 'bad', 'good', 'bad', 'bad', 'good'];
    s.vision.next = () =>
      sequence.shift() === 'bad'
        ? Promise.reject(new VisionError('worker-failed', 'x'))
        : Promise.resolve(analysis());
    s.pipeline.start();
    for (let i = 0; i < 6; i += 1) {
      await s.scheduler.tick();
      s.clock.now += 200;
    }
    expect(s.fatal).toEqual([]);
  });

  it('treats a stuck worker as fatal at once', async () => {
    const s = setup();
    s.vision.next = () => Promise.reject(new VisionError('timeout', 'no answer'));
    s.pipeline.start();
    await s.scheduler.tick();
    expect(s.fatal).toHaveLength(1);
    expect(s.fatal[0]?.kind).toBe('timeout');
  });

  it('ignores "busy" and "disposed", which are not the worker\'s fault', async () => {
    const s = setup();
    const kinds: VisionError['kind'][] = ['busy', 'disposed'];
    s.vision.next = () => Promise.reject(new VisionError(kinds.shift() ?? 'busy', 'x'));
    s.pipeline.start();
    await s.scheduler.tick();
    s.clock.now += 200;
    await s.scheduler.tick();
    expect(s.fatal).toEqual([]);
  });

  it('does not publish an answer that arrives after it was stopped', async () => {
    const s = setup();
    let release: (a: FrameAnalysis) => void = () => undefined;
    s.vision.next = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    s.pipeline.start();
    await s.scheduler.tick();
    s.pipeline.stop();
    const before = s.snapshots.length;
    release(analysis([detection('T01', 'A')]));
    await flush();
    expect(s.snapshots).toHaveLength(before);
  });
});

describe('boost state bookkeeping', () => {
  it('reports the latest state in the stats', async () => {
    const s = setup();
    const states: BoostState[] = ['loading', 'failed'];
    s.pipeline.start();
    for (const state of states) {
      s.pipeline.noteBoostState(state);
      s.clock.now += 200;
      await s.scheduler.tick();
      expect(s.snapshots.at(-1)?.stats.boost).toBe(state);
    }
  });

  it('is quiet about boost calls when nothing asked', () => {
    const s = setup();
    const spy = vi.spyOn(s.vision, 'setBoost');
    s.pipeline.start();
    expect(spy).not.toHaveBeenCalled();
  });
});
