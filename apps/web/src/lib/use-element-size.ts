import { useLayoutEffect, useState } from 'react';

export interface ElementSize {
  width: number;
  height: number;
}

const UNMEASURED: ElementSize = { width: 0, height: 0 };

/**
 * The size of an element in CSS pixels, kept up to date while it resizes (a projector switching resolution, a window
 * dragged). `{0, 0}` until the element exists and has been measured. Falls back to the window's `resize` event where
 * `ResizeObserver` is missing.
 */
export function useElementSize(element: HTMLElement | null): ElementSize {
  const [size, setSize] = useState<ElementSize>(UNMEASURED);

  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return size;
}

/**
 * Whether a measured size has room to draw in. An element that is hidden, or that the layout around it has squeezed to
 * nothing, has none (and so has one that has not been measured yet).
 */
export function hasArea(size: ElementSize): boolean {
  return size.width > 0 && size.height > 0;
}

/** Width ÷ height of a measured size, or `fallback` while it is still unknown. */
export function aspectOf(size: ElementSize, fallback = 16 / 9): number {
  return hasArea(size) ? size.width / size.height : fallback;
}
