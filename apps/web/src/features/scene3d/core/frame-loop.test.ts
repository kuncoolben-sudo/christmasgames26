import { describe, expect, it } from 'vitest';
import { frameLoopFor } from './frame-loop';

const SCREEN = { width: 1920, height: 1080 };

describe('frameLoopFor', () => {
  it('draws every frame in a scene that moves, and only on change in a still one', () => {
    expect(frameLoopFor({ animate: true, size: SCREEN })).toBe('always');
    expect(frameLoopFor({ animate: false, size: SCREEN })).toBe('demand');
  });

  it('draws nothing while the canvas has no height, however the scene moves', () => {
    // The projector window of the end-to-end run: the header takes all of it, so the scene gets 461 × 0.
    expect(frameLoopFor({ animate: true, size: { width: 461, height: 0 } })).toBe('never');
    expect(frameLoopFor({ animate: false, size: { width: 461, height: 0 } })).toBe('never');
  });

  it('draws nothing while the canvas has no width, or has not been measured', () => {
    expect(frameLoopFor({ animate: true, size: { width: 0, height: 270 } })).toBe('never');
    expect(frameLoopFor({ animate: true, size: { width: 0, height: 0 } })).toBe('never');
  });

  it('goes back to drawing as asked as soon as the canvas has room again', () => {
    const squeezed = { width: 461, height: 0 };
    expect(frameLoopFor({ animate: true, size: squeezed })).toBe('never');
    expect(frameLoopFor({ animate: true, size: { width: 461, height: 1 } })).toBe('always');
  });
});
