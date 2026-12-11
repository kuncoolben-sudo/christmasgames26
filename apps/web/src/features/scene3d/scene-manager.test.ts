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

  it('shows the race scene for the lobby, the activity intros and races, and the result of the battle', () => {
    for (const phase of [
      'lobby',
      'emoji_intro',
      'emoji_question',
      'emoji_race',
      'picture_intro',
      'picture_question',
      'picture_race',
      'boss_result',
    ] as const) {
      expect(sceneForPhase(phase)).toBe('race');
    }
  });

  it('shows the arena for the introduction of the battle and its questions', () => {
    expect(sceneForPhase('boss_intro')).toBe('boss');
    expect(sceneForPhase('boss_question')).toBe('boss');
  });

  it('shows the podium for the final screen and after it', () => {
    expect(sceneForPhase('podium')).toBe('podium');
    expect(sceneForPhase('finished')).toBe('podium');
  });

  it('tells the opening and the ending as films, and every other phase as one of the game scenes', () => {
    expect(sceneForPhase('intro')).toBe('intro');
    expect(sceneForPhase('ending')).toBe('ending');
    // Nothing else is a film: the story scenes are exactly the phases the story director plays.
    const films = PHASES.filter((phase) => ['intro', 'ending'].includes(sceneForPhase(phase)));
    expect(films).toEqual(['intro', 'ending']);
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
