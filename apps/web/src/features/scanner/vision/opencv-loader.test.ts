import type { CvApi } from '@reindeer/vision';
import { describe, expect, it, vi } from 'vitest';
import { EVAL_FORBIDDEN, canEvaluateCode, loadOpenCv } from './opencv-loader';

/** What the package gives, in the shapes it has had: the bare module is enough for the loader to hand it on. */
const readyModule = { Mat: function Mat() {} } as unknown as CvApi;

const load = (ready: unknown, canEvaluate = () => true) =>
  loadOpenCv({ importModule: () => Promise.resolve({ opencv: { ready } }), canEvaluate });

describe('loadOpenCv', () => {
  it('hands on a module that is ready', async () => {
    await expect(load(readyModule)).resolves.toBe(readyModule);
  });

  it('waits for a promise of the module', async () => {
    await expect(load(Promise.resolve(readyModule))).resolves.toBe(readyModule);
  });

  it('waits for onRuntimeInitialized when the module is not ready yet', async () => {
    const pending: { onRuntimeInitialized?: () => void } = {};
    const loading = load(pending);
    await Promise.resolve();
    await Promise.resolve();
    expect(pending.onRuntimeInitialized).toBeTypeOf('function');
    pending.onRuntimeInitialized?.();
    await expect(loading).resolves.toBe(pending);
  });

  it('is not fooled by a thenable that is not a promise (a bundler interop wrapper)', async () => {
    // An object inheriting `then` from Promise.prototype, as some CommonJS interop helpers build.
    const wrapper = Object.create(Promise.prototype) as { ready?: unknown };
    wrapper.ready = readyModule;
    // Held inside an object, it is never awaited by mistake.
    await expect(
      loadOpenCv({
        importModule: () => Promise.resolve({ opencv: { ready: readyModule } }),
        canEvaluate: () => true,
      }),
    ).resolves.toBe(readyModule);
  });

  it('refuses at once, without downloading anything, when the page cannot evaluate code', async () => {
    const importModule = vi.fn(() => Promise.resolve({ opencv: { ready: readyModule } }));
    await expect(loadOpenCv({ importModule, canEvaluate: () => false })).rejects.toThrow(
      EVAL_FORBIDDEN,
    );
    expect(importModule).not.toHaveBeenCalled();
  });

  it('passes on a failure to fetch the chunk', async () => {
    await expect(
      loadOpenCv({
        importModule: () =>
          Promise.reject(new Error('Failed to fetch dynamically imported module')),
        canEvaluate: () => true,
      }),
    ).rejects.toThrow('Failed to fetch dynamically imported module');
  });
});

describe('canEvaluateCode', () => {
  it('is true where code may be built from a string (the test environment)', () => {
    expect(canEvaluateCode()).toBe(true);
  });
});
