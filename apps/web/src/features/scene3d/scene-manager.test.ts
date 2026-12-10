import { PHASES } from '@reindeer/shared';
import { describe, expect, it, vi } from 'vitest';
import { SCENE_COMPONENTS, SCENE_IDS, sceneForPhase } from './scene-manager';
import { isWebGLAvailable } from './webgl';

describe('scene manager', () => {
  it('maps every phase to a registered scene', () => {
    for (const phase of PHASES) expect(SCENE_IDS).toContain(sceneForPhase(phase));
  });

  it('has a lazy component for every scene id', () => {
    for (const id of SCENE_IDS) expect(SCENE_COMPONENTS[id]).toBeDefined();
  });
});

describe('isWebGLAvailable', () => {
  function docWith(getContext: (kind: string) => unknown): Document {
    return { createElement: () => ({ getContext }) } as unknown as Document;
  }

  it('is true when a WebGL context can be created, and releases it', () => {
    const loseContext = vi.fn();
    const doc = docWith((kind) =>
      kind === 'webgl2' ? { getExtension: () => ({ loseContext }) } : null,
    );
    expect(isWebGLAvailable(doc)).toBe(true);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('falls back to webgl1 when webgl2 is missing', () => {
    const doc = docWith((kind) => (kind === 'webgl' ? { getExtension: () => null } : null));
    expect(isWebGLAvailable(doc)).toBe(true);
  });

  it('is false when no context can be created or the browser throws', () => {
    expect(isWebGLAvailable(docWith(() => null))).toBe(false);
    expect(
      isWebGLAvailable(
        docWith(() => {
          throw new Error('blocked');
        }),
      ),
    ).toBe(false);
  });
});
