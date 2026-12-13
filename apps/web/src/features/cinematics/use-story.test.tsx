import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DisplayView } from '@reindeer/shared';
import { displayView, flow } from '../../../test/fixtures';
import type { StoryAudio } from './director';
import { INTRO_SCRIPT, INTRO_VIDEO_SCRIPT } from './scripts';
import { useStory, useStorySnapshot } from './use-story';

function fakeAudio() {
  return {
    playCue: vi.fn<StoryAudio['playCue']>(),
    stopCue: vi.fn<StoryAudio['stopCue']>(),
    startMusic: vi.fn<StoryAudio['startMusic']>(),
  };
}

const viewIn = (phase: 'lobby' | 'intro' | 'ending', extra: Partial<DisplayView> = {}) =>
  displayView({ flow: flow({ phase }), ...extra });

describe('useStory', () => {
  let clock = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    clock = 0;
  });
  afterEach(() => vi.useRealTimers());
  const now = () => clock;
  const advance = (seconds: number) => {
    clock += seconds * 1000;
    act(() => {
      vi.advanceTimersByTime(seconds * 1000);
    });
  };

  it('is null on every screen but the opening and the ending', () => {
    const { result } = renderHook(() =>
      useStory(viewIn('lobby'), { ready: true, audio: fakeAudio(), now }),
    );
    expect(result.current).toBeNull();
    const none = renderHook(() => useStory(null, { ready: true, audio: fakeAudio(), now }));
    expect(none.result.current).toBeNull();
  });

  it('makes the opening when the screen enters it and starts it once the picture is ready', () => {
    const audio = fakeAudio();
    const { result, rerender } = renderHook(
      ({ ready }) => useStory(viewIn('intro'), { ready, audio, now, maxWaitMs: 60_000 }),
      { initialProps: { ready: false } },
    );
    expect(result.current?.getSnapshot().started).toBe(false);
    rerender({ ready: true });
    expect(result.current?.getSnapshot().started).toBe(true);
    advance(1);
    expect(audio.startMusic).toHaveBeenCalledWith('music-lobby', expect.anything());
  });

  it('does not wait for a picture that never reports in', () => {
    const { result } = renderHook(() =>
      useStory(viewIn('intro'), { ready: false, audio: fakeAudio(), now, maxWaitMs: 4000 }),
    );
    expect(result.current?.getSnapshot().started).toBe(false);
    advance(4);
    expect(result.current?.getSnapshot().started).toBe(true);
  });

  it('follows the pause of the game: the film holds still while the teacher pauses', () => {
    const audio = fakeAudio();
    const { result, rerender } = renderHook(
      ({ paused }) =>
        useStory(displayView({ flow: flow({ phase: 'intro', paused }) }), {
          ready: true,
          audio,
          now,
        }),
      { initialProps: { paused: false } },
    );
    advance(2);
    expect(result.current?.seconds).toBeCloseTo(2, 1);
    rerender({ paused: true });
    advance(5);
    expect(result.current?.seconds).toBeCloseTo(2, 1);
    rerender({ paused: false });
    advance(1);
    expect(result.current?.seconds).toBeCloseTo(3, 1);
  });

  it('ends the film, and silences its loops, when the game moves on', () => {
    const audio = fakeAudio();
    const { result, rerender } = renderHook(
      ({ phase }) => useStory(viewIn(phase), { ready: true, audio, now }),
      { initialProps: { phase: 'intro' as 'intro' | 'lobby' } },
    );
    advance(1);
    expect(result.current).not.toBeNull();
    rerender({ phase: 'lobby' });
    expect(result.current).toBeNull();
    expect(audio.stopCue).toHaveBeenCalledWith('amb-wind', expect.anything());
  });

  it('starts the film over from its first shot when the teacher replays it', () => {
    const audio = fakeAudio();
    const { result, rerender } = renderHook(
      ({ replays }) =>
        useStory(displayView({ flow: flow({ phase: 'intro', storyReplays: replays }) }), {
          ready: true,
          audio,
          now,
        }),
      { initialProps: { replays: 0 } },
    );
    advance(10);
    const first = result.current;
    expect(first?.seconds).toBeGreaterThan(9);
    rerender({ replays: 1 });
    advance(1);
    expect(result.current).not.toBe(first);
    expect(result.current?.seconds).toBeLessThan(2);
    // The same number again changes nothing.
    const second = result.current;
    rerender({ replays: 1 });
    expect(result.current).toBe(second);
  });

  it('tells the ending that fits the battle: beaten at 0 strength, worn out above it', () => {
    const caption = (hp: number) => {
      const { result } = renderHook(() => {
        const director = useStory(viewIn('ending', { boss: { hp, maxHp: 100 } }), {
          ready: true,
          audio: fakeAudio(),
          now,
        });
        return useStorySnapshot(director);
      });
      advance(1);
      return result.current.caption?.en ?? '';
    };
    expect(caption(0)).toMatch(/beaten/i);
    expect(caption(40)).toMatch(/worn out/i);
  });
  it('tells the opening with the video when asked, and goes back to the 3D film when that is no longer asked', () => {
    const audio = fakeAudio();
    const { result, rerender } = renderHook(
      ({ introVideo }) =>
        useStory(viewIn('intro'), { ready: true, audio, now, maxWaitMs: 60_000, introVideo }),
      { initialProps: { introVideo: true } },
    );
    expect(result.current?.script).toBe(INTRO_VIDEO_SCRIPT);
    // The video could not be loaded: the 3D film takes over, from its start.
    rerender({ introVideo: false });
    expect(result.current?.script).toBe(INTRO_SCRIPT);
  });
});
