import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas, type RootState } from '@react-three/fiber';
import { useElementSize } from '../../../lib/use-element-size';
import { frameLoopFor, type FrameLoop } from './frame-loop';
import type { Vec3 } from './geometry';
import { DPR_RANGE, qualityFromSearch } from './quality';
import { SceneProbe } from './SceneProbe';
import { ToonKitProvider } from './ToonKitProvider';

export interface SceneCanvasProps {
  /** What the picture shows, in words (a screen reader reads the canvas as one image). */
  label: string;
  /**
   * Draw continuously. `false` draws one frame whenever something changes — a still scene costs nearly nothing. Either
   * way nothing is drawn while the canvas has no room (see `frameLoopFor`).
   */
  animate: boolean;
  background: string;
  fog?: { color: string; near: number; far: number };
  /** Where the camera starts; a scene's camera rig moves it once the size of the canvas is known. */
  camera: { position: Vec3; fov: number };
  /** How far the camera sees, in world units. The scenes of the race fit in 80; the story's village and mountain need more. */
  far?: number;
  onReady: () => void;
  onContextLost: (lost: boolean) => void;
  children: ReactNode;
}

/**
 * The one place a 3D canvas is configured, so all scenes behave the same way: toon colours without tone mapping (the
 * palette on screen is the palette in the code), a resolution that adapts to a slow computer, a loop that rests when
 * nothing moves, the toon kit for the scene below, and the two events the page needs — "a first frame exists" and "the
 * GPU context was lost / came back".
 */
export function SceneCanvas({
  label,
  animate,
  background,
  fog,
  camera,
  far = 80,
  onReady,
  onContextLost,
  children,
}: SceneCanvasProps) {
  const [quality] = useState(() => qualityFromSearch(window.location.search));
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const size = useElementSize(frame);
  const loop = frameLoopFor({ animate, size });
  const root = useRef<RootState | null>(null);
  const wanted = useRef<FrameLoop>(loop);

  // The loop is switched through the canvas's own store, not through the `frameloop` prop: React Three Fiber applies props
  // only while its container has a size, and a container with none is exactly when the drawing has to stop. A change made
  // here lasts until the prop changes (`animate` flipping while the canvas has room is the prop's business).
  useEffect(() => {
    wanted.current = loop;
    const state = root.current;
    if (!state) return;
    state.setFrameloop(loop);
    state.invalidate();
  }, [loop]);

  return (
    <div ref={setFrame} role="img" aria-label={label} className="size-full">
      <Canvas
        flat
        frameloop={animate ? 'always' : 'demand'}
        dpr={[DPR_RANGE.min, DPR_RANGE.max]}
        camera={{ position: [...camera.position], fov: camera.fov, near: 0.1, far }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={(state) => {
          root.current = state;
          // The canvas can come to be after the window was squeezed.
          if (wanted.current === 'never') state.setFrameloop('never');
          const element = state.gl.domElement;
          element.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            onContextLost(true);
          });
          element.addEventListener('webglcontextrestored', () => onContextLost(false));
          onReady();
        }}
      >
        <color attach="background" args={[background]} />
        {fog ? <fog attach="fog" args={[fog.color, fog.near, fog.far]} /> : null}
        <ToonKitProvider>
          <SceneProbe quality={quality} />
          {children}
        </ToonKitProvider>
      </Canvas>
    </div>
  );
}
