import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { adaptDpr, DPR_RANGE, type AdaptiveState, type Quality } from './quality';

/** Seconds between two measurements. */
const WINDOW_SECONDS = 2;
/** The first seconds include shader compiling and texture upload; they say nothing about the machine's speed. */
const WARM_UP_SECONDS = 3;

/** The canvas element is the one place the end-to-end run (and a person with the developer tools) can read the figures. */
function publish(canvas: HTMLCanvasElement, values: Readonly<Record<string, string>>): void {
  for (const [name, value] of Object.entries(values)) canvas.dataset[name] = value;
}

/**
 * Two jobs that need the frame loop and have nothing to do with what is drawn:
 *
 *  1. Keep the picture smooth — lower the resolution step by step when frames take too long (`quality=auto`).
 *  2. Report what the GPU is being asked to do as `data-*` attributes on the canvas (`data-triangles`,
 *     `data-draw-calls`, `data-fps`, `data-dpr`): the end-to-end run reads them to check the performance budget
 *     (docs/GDD.md §8) on every build, which a person with a stopwatch would not.
 */
export function SceneProbe({ quality }: { quality: Quality }) {
  const canvas = useThree((state) => state.gl.domElement);
  const setDpr = useThree((state) => state.setDpr);
  const adaptive = useRef<AdaptiveState>({ dpr: DPR_RANGE.max, slowWindows: 0 });
  const clock = useRef({ age: 0, frames: 0, elapsed: 0 });

  useEffect(() => {
    publish(canvas, { quality });
  }, [canvas, quality]);

  useFrame((state, delta) => {
    const c = clock.current;
    c.age += delta;
    c.frames += 1;
    c.elapsed += delta;
    if (c.elapsed < WINDOW_SECONDS) return;

    const average = c.elapsed / c.frames;
    const render = state.gl.info.render;
    publish(canvas, {
      triangles: String(render.triangles),
      drawCalls: String(render.calls),
      fps: String(Math.round(c.frames / c.elapsed)),
    });
    c.frames = 0;
    c.elapsed = 0;

    if (quality === 'auto' && c.age > WARM_UP_SECONDS) {
      const next = adaptDpr(adaptive.current, average);
      if (next.dpr !== adaptive.current.dpr) setDpr(next.dpr);
      adaptive.current = next;
    }
    publish(canvas, { dpr: String(state.viewport.dpr) });
  });

  return null;
}
