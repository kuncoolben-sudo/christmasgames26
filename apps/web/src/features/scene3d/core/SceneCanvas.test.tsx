import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SceneCanvas } from './SceneCanvas';

/**
 * The 3D canvas cannot run in jsdom (no WebGL), so React Three Fiber's `Canvas` is a stand-in that records what it was
 * asked for and lets the test announce "the canvas has been created" with a store whose `setFrameloop` is a spy.
 */
const mocks = vi.hoisted(() => ({
  canvasProps: [] as Array<Record<string, unknown>>,
}));

vi.mock('@react-three/fiber', () => ({
  Canvas: (props: Record<string, unknown> & { children?: ReactNode }) => {
    mocks.canvasProps.push(props);
    return <div data-testid="r3f-canvas" />;
  },
}));
vi.mock('./SceneProbe', () => ({ SceneProbe: () => null }));
vi.mock('./ToonKitProvider', () => ({
  ToonKitProvider: ({ children }: { children: ReactNode }) => children,
}));

/** What the test says the element around the canvas measures. */
const room = { width: 1920, height: 1080 };

function fakeStore() {
  return {
    gl: { domElement: document.createElement('canvas') },
    setFrameloop: vi.fn(),
    invalidate: vi.fn(),
  };
}

type Store = ReturnType<typeof fakeStore>;

function createCanvas(store: Store): void {
  const props = mocks.canvasProps.at(-1);
  if (!props || typeof props.onCreated !== 'function') throw new Error('no canvas was rendered');
  act(() => {
    (props.onCreated as (state: unknown) => void)(store);
  });
}

/** The window changes size: the element is measured again (jsdom has no ResizeObserver, so the hook listens to `resize`). */
function resizeTo(width: number, height: number): void {
  room.width = width;
  room.height = height;
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

function renderCanvas(animate = true) {
  const ui = (animate: boolean) => (
    <SceneCanvas
      label="A scene"
      animate={animate}
      background="#000"
      camera={{ position: [0, 0, 10], fov: 40 }}
      onReady={() => undefined}
      onContextLost={() => undefined}
    >
      {null}
    </SceneCanvas>
  );
  const view = render(ui(animate));
  return { ...view, rerenderWith: (next: boolean) => view.rerender(ui(next)) };
}

describe('SceneCanvas', () => {
  beforeEach(() => {
    mocks.canvasProps.length = 0;
    room.width = 1920;
    room.height = 1080;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
      width: room.width,
      height: room.height,
      top: 0,
      left: 0,
      right: room.width,
      bottom: room.height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks for a drawing loop that follows the scene: every frame when it moves, on change when it rests', () => {
    const { rerenderWith } = renderCanvas(true);
    expect(mocks.canvasProps.at(-1)?.frameloop).toBe('always');
    rerenderWith(false);
    expect(mocks.canvasProps.at(-1)?.frameloop).toBe('demand');
  });

  it('leaves a canvas with room alone: nothing switches the loop', () => {
    renderCanvas(true);
    const store = fakeStore();
    createCanvas(store);
    expect(store.setFrameloop).not.toHaveBeenCalled();
  });

  it('switches the drawing off when the window leaves the canvas no room, and on again when it has room', () => {
    renderCanvas(true);
    const store = fakeStore();
    createCanvas(store);

    resizeTo(461, 0);
    expect(store.setFrameloop).toHaveBeenLastCalledWith('never');

    resizeTo(1920, 1080);
    expect(store.setFrameloop).toHaveBeenLastCalledWith('always');
    expect(store.invalidate).toHaveBeenCalled();
  });

  it('puts a scene that only changes now and then back on demand, not on every frame', () => {
    renderCanvas(false);
    const store = fakeStore();
    createCanvas(store);

    resizeTo(0, 0);
    expect(store.setFrameloop).toHaveBeenLastCalledWith('never');
    resizeTo(1280, 720);
    expect(store.setFrameloop).toHaveBeenLastCalledWith('demand');
  });

  it('does not draw a canvas that comes to be while the window has no room for it', () => {
    room.height = 0;
    renderCanvas(true);
    const store = fakeStore();
    createCanvas(store);
    expect(store.setFrameloop).toHaveBeenCalledWith('never');
  });
});
