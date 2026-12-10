import type { FrameAnalysis } from '@reindeer/vision';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeWorker } from '../../../../test/scan-fakes';
import { VisionClient } from './vision-client';

const ANALYSIS: FrameAnalysis = {
  width: 4,
  height: 4,
  detections: [],
  rejected: [],
  timings: { decodeMs: 1, totalMs: 2 },
  decoder: null,
  enhancement: null,
};

const frame = (): { width: number; height: number; pixels: ArrayBuffer } => ({
  width: 4,
  height: 4,
  pixels: new ArrayBuffer(64),
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('starting the decoder', () => {
  it('asks the worker once and resolves with the decoder it reports', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker);
    const first = client.init();
    const second = client.init();
    expect(worker.sent.filter((s) => s.message.type === 'init')).toHaveLength(1);
    worker.reply({ type: 'ready', decoder: 'zxing' });
    await expect(first).resolves.toBe('zxing');
    await expect(second).resolves.toBe('zxing');
    await expect(client.init()).resolves.toBe('zxing');
  });

  it('rejects when the worker cannot start', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker);
    const started = client.init();
    worker.reply({ type: 'failed', id: null, message: 'wasm blocked' });
    await expect(started).rejects.toMatchObject({ kind: 'worker-failed', message: 'wasm blocked' });
    await expect(client.init()).rejects.toMatchObject({ kind: 'worker-failed' });
  });
});

describe('analysing frames', () => {
  it('transfers the pixels (no copy) and resolves with the matching answer', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker);
    const pixels = frame();
    const result = client.analyze(pixels, true);

    const sent = worker.sent.at(-1);
    expect(sent?.transfer).toEqual([pixels.pixels]);
    const message = worker.lastFrame();
    expect(message).toMatchObject({ width: 4, height: 4, enhance: true });

    worker.reply({ type: 'result', id: message.id, analysis: ANALYSIS });
    await expect(result).resolves.toBe(ANALYSIS);
  });

  it('allows one frame at a time', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker);
    const first = client.analyze(frame(), false);
    await expect(client.analyze(frame(), false)).rejects.toMatchObject({ kind: 'busy' });
    worker.reply({ type: 'result', id: worker.lastFrame().id, analysis: ANALYSIS });
    await first;
    const next = client.analyze(frame(), false);
    worker.reply({ type: 'result', id: worker.lastFrame().id, analysis: ANALYSIS });
    await expect(next).resolves.toBe(ANALYSIS);
  });

  it('ignores an answer that belongs to another frame', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker);
    const result = client.analyze(frame(), false);
    const id = worker.lastFrame().id;
    worker.reply({ type: 'result', id: id + 100, analysis: ANALYSIS });
    let settled = false;
    void result.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    worker.reply({ type: 'result', id, analysis: ANALYSIS });
    await expect(result).resolves.toBe(ANALYSIS);
  });

  it('loses only one frame when the engine fails on it', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker);
    const bad = client.analyze(frame(), false);
    worker.reply({ type: 'failed', id: worker.lastFrame().id, message: 'bad frame' });
    await expect(bad).rejects.toMatchObject({ kind: 'worker-failed', message: 'bad frame' });

    const good = client.analyze(frame(), false);
    worker.reply({ type: 'result', id: worker.lastFrame().id, analysis: ANALYSIS });
    await expect(good).resolves.toBe(ANALYSIS);
  });

  it('gives up on a worker that does not answer, and stays failed', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker, { analyzeTimeoutMs: 1000 });
    const stuck = client.analyze(frame(), false);
    const assertion = expect(stuck).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(1001);
    await assertion;
    await expect(client.analyze(frame(), false)).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('fails what is waiting when the worker crashes', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker);
    const waiting = client.analyze(frame(), false);
    worker.crash('boom');
    await expect(waiting).rejects.toMatchObject({ kind: 'worker-failed', message: 'boom' });
    await expect(client.analyze(frame(), false)).rejects.toMatchObject({ kind: 'worker-failed' });
  });
});

describe('the rescue stage and shutting down', () => {
  it('forwards the boost switch and reports its state', () => {
    const worker = new FakeWorker();
    const states: string[] = [];
    const client = new VisionClient(worker, { onBoostState: (s) => states.push(s) });
    client.setBoost(true);
    expect(worker.sent.at(-1)?.message).toEqual({ type: 'boost', enabled: true });
    worker.reply({ type: 'boost', state: 'loading' });
    worker.reply({ type: 'boost', state: 'ready' });
    expect(states).toEqual(['loading', 'ready']);
  });

  it('passes on why the extra clean-up could not start', () => {
    const worker = new FakeWorker();
    const seen: Array<[string, string | null]> = [];
    new VisionClient(worker, { onBoostState: (state, reason) => seen.push([state, reason]) });
    worker.reply({ type: 'boost', state: 'loading' });
    worker.reply({ type: 'boost', state: 'failed', reason: 'blocked by the page policy' });
    expect(seen).toEqual([
      ['loading', null],
      ['failed', 'blocked by the page policy'],
    ]);
  });

  it('terminates the worker, fails what waits, and refuses more work', async () => {
    const worker = new FakeWorker();
    const client = new VisionClient(worker);
    const waiting = client.analyze(frame(), false);
    client.dispose();
    await expect(waiting).rejects.toMatchObject({ kind: 'disposed' });
    expect(worker.terminated).toBe(true);
    expect(worker.sent.at(-1)?.message).toEqual({ type: 'dispose' });
    await expect(client.analyze(frame(), false)).rejects.toMatchObject({ kind: 'disposed' });
    client.dispose(); // twice is fine
  });
});
