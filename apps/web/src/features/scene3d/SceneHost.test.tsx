import { act, render, screen } from '@testing-library/react';
import { lazy, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { displayView, flow } from '../../../test/fixtures';
import { BattleDirector } from './boss/BattleDirector';
import type * as SceneManager from './scene-manager';
import type { SceneProps } from './scene-manager';
import { SceneHost } from './SceneHost';

const mocks = vi.hoisted(() => ({ webgl: true }));

vi.mock('./webgl', () => ({ isWebGLAvailable: () => mocks.webgl }));

// Four stand-in scenes, one for each thing a real scene can do: draw, crash, take its time, lose the GPU.
vi.mock('./scene-manager', async (importOriginal) => {
  const original = await importOriginal<typeof SceneManager>();
  const Working = ({ onReady }: SceneProps) => {
    useEffect(() => onReady(), [onReady]);
    return <p>the scene draws</p>;
  };
  const Crashing = (): never => {
    throw new Error('GPU driver crashed');
  };
  const Slow = lazy(() => new Promise<{ default: typeof Working }>(() => undefined));
  const Losing = ({ onReady, onContextLost }: SceneProps) => {
    useEffect(() => {
      onReady();
      onContextLost(true);
    }, [onReady, onContextLost]);
    return <p>the scene lost its GPU</p>;
  };
  return {
    ...original,
    SCENE_COMPONENTS: {
      intro: Losing,
      race: Working,
      boss: Crashing,
      ending: Working,
      podium: Slow,
    },
  };
});

function renderHost(phase: 'lobby' | 'intro' | 'boss_intro' | 'podium', onFailedChange = vi.fn()) {
  const view = displayView({ flow: flow({ phase }) });
  const onStatusChange = vi.fn();
  const rendered = render(
    <SceneHost
      view={view}
      battle={new BattleDirector()}
      onFailedChange={onFailedChange}
      onStatusChange={onStatusChange}
    />,
  );
  return { onFailedChange, onStatusChange, ...rendered };
}

const scene = () => document.querySelector('[data-scene]');

beforeEach(() => {
  mocks.webgl = true;
});
afterEach(() => vi.restoreAllMocks());

describe('SceneHost', () => {
  it('shows the scene of the phase and says which one it is, once it has drawn its first frame', async () => {
    const { onFailedChange } = renderHost('lobby');
    expect(await screen.findByText('the scene draws')).toBeInTheDocument();
    expect(scene()).toHaveAttribute('data-scene', 'webgl');
    expect(scene()).toHaveAttribute('data-scene-id', 'race');
    expect(onFailedChange).toHaveBeenLastCalledWith(false);
    expect(onFailedChange).not.toHaveBeenCalledWith(true);
  });

  it('falls back to the static picture, and says so, when the computer has no WebGL', () => {
    mocks.webgl = false;
    const { onFailedChange } = renderHost('lobby');
    expect(scene()).toHaveAttribute('data-scene', 'fallback');
    expect(screen.queryByText('the scene draws')).not.toBeInTheDocument();
    expect(onFailedChange).toHaveBeenLastCalledWith(true);
  });

  it('falls back, and says so, when the scene crashes — the screen around it carries on', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { onFailedChange } = renderHost('boss_intro');
    expect(scene()).toHaveAttribute('data-scene', 'fallback');
    expect(scene()).toHaveAttribute('data-scene-id', 'boss');
    expect(onFailedChange).toHaveBeenLastCalledWith(true);
  });

  it('says the 3D view is being restored when the graphics card drops it, and keeps the scene mounted', async () => {
    const { onFailedChange } = renderHost('intro');
    expect(await screen.findByText('the scene lost its GPU')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Restoring the 3D view…');
    expect(scene()).toHaveAttribute('data-scene', 'webgl');
    expect(scene()).toHaveAttribute('data-scene-id', 'intro');
    // A lost context is not a failed scene: the name plates stay off the screen's own strip.
    expect(onFailedChange).not.toHaveBeenCalledWith(true);
  });

  it('shows the quiet fallback while a scene is still downloading, without calling that a failure', () => {
    const { onFailedChange } = renderHost('podium');
    expect(scene()).toHaveAttribute('data-scene', 'loading');
    expect(onFailedChange).toHaveBeenLastCalledWith(false);
    expect(onFailedChange).not.toHaveBeenCalledWith(true);
  });

  it('tells the screen the failure is over when the scene goes away, so the next scene starts clean', () => {
    mocks.webgl = false;
    const { onFailedChange, unmount } = renderHost('lobby');
    expect(onFailedChange).toHaveBeenLastCalledWith(true);
    unmount();
    expect(onFailedChange).toHaveBeenLastCalledWith(false);
  });

  it('reports how the scene is getting on: loading, then ready once it has drawn', async () => {
    const { onStatusChange } = renderHost('lobby');
    expect(await screen.findByText('the scene draws')).toBeInTheDocument();
    expect(onStatusChange).toHaveBeenCalledWith('ready');
    expect(onStatusChange).toHaveBeenLastCalledWith('ready');
  });

  it('reports a scene that is still downloading as loading, never as ready or failed', () => {
    const { onStatusChange } = renderHost('podium');
    expect(onStatusChange).toHaveBeenLastCalledWith('loading');
    expect(onStatusChange).not.toHaveBeenCalledWith('ready');
    expect(onStatusChange).not.toHaveBeenCalledWith('failed');
  });

  it('reports a scene that cannot be drawn as failed, so a film does not wait for it', () => {
    mocks.webgl = false;
    const { onStatusChange } = renderHost('lobby');
    expect(onStatusChange).toHaveBeenLastCalledWith('failed');
  });

  it('reports a scene that crashes as failed', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { onStatusChange } = renderHost('boss_intro');
    expect(onStatusChange).toHaveBeenLastCalledWith('failed');
  });

  it('reports loading again when the scene goes away, so the next one starts from a clean slate', async () => {
    const { onStatusChange, unmount } = renderHost('lobby');
    expect(await screen.findByText('the scene draws')).toBeInTheDocument();
    unmount();
    expect(onStatusChange).toHaveBeenLastCalledWith('loading');
  });

  it('does not need anybody to listen', () => {
    mocks.webgl = false;
    expect(() =>
      render(<SceneHost view={displayView()} battle={new BattleDirector()} />),
    ).not.toThrow();
    act(() => undefined);
  });
});
