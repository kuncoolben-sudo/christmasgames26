import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioManager, AudioState } from '../audio/audio-manager';
import { StoryClock } from './clock';
import { StoryDirector, type StoryAudio } from './director';
import { StoryVideoFilm, VIDEO_SYNC_MS } from './StoryVideoFilm';
import { ENDING_VIDEO, endingVideoScript } from './scripts/ending-video';
import { INTRO_VIDEO, INTRO_VIDEO_SCRIPT, INTRO_VIDEO_SRC } from './scripts/intro-video';
import type { CinematicScript } from './script';
import type { StoryVideo } from './scripts/story-video';

function setup(
  options: { reducedMotion?: boolean; film?: StoryVideo; script?: CinematicScript } = {},
) {
  const film = options.film ?? INTRO_VIDEO;
  let now = 1_000;
  const audio: StoryAudio = { playCue: vi.fn(), stopCue: vi.fn(), startMusic: vi.fn() };
  const director = new StoryDirector(
    options.script ?? INTRO_VIDEO_SCRIPT,
    audio,
    new StoryClock(() => now),
  );
  // The projector's sound switch, as a store a test can flip.
  let sound = { unlocked: false, muted: false, volume: 0.8 } as AudioState;
  const listeners = new Set<() => void>();
  const manager = {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => sound,
  } as unknown as AudioManager;
  const setSound = (patch: Partial<AudioState>) => {
    sound = { ...sound, ...patch };
    act(() => listeners.forEach((listener) => listener()));
  };
  const statuses: string[] = [];
  const onStatusChange = (status: string) => statuses.push(status);

  if (options.reducedMotion) {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  }

  render(
    <StoryVideoFilm
      video={film}
      director={director}
      onStatusChange={onStatusChange}
      manager={manager}
    />,
  );
  const video = screen.getByLabelText<HTMLVideoElement>(/./, { selector: 'video' });

  // jsdom plays nothing: a video that remembers what it was told.
  let current = 0;
  let paused = true;
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => current,
    set: (value: number) => {
      current = value;
    },
  });
  Object.defineProperty(video, 'paused', { configurable: true, get: () => paused });
  const play = vi.fn(() => {
    paused = false;
    return Promise.resolve();
  });
  const pause = vi.fn(() => {
    paused = true;
  });
  Object.defineProperty(video, 'play', { configurable: true, value: play });
  Object.defineProperty(video, 'pause', { configurable: true, value: pause });

  const run = (seconds: number) => {
    act(() => {
      now += seconds * 1000;
      // The picture of a playing video moves with the clock.
      if (!paused) current += seconds;
      director.update();
      vi.advanceTimersByTime(Math.max(seconds * 1000, VIDEO_SYNC_MS));
    });
  };
  const start = () => {
    act(() => {
      director.start();
      vi.advanceTimersByTime(VIDEO_SYNC_MS);
    });
  };
  return {
    director,
    setSound,
    video,
    statuses,
    play,
    pause,
    run,
    start,
    position: () => current,
    setPosition: (value: number) => {
      current = value;
    },
    isPaused: () => paused,
  };
}

describe('StoryVideoFilm', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  });

  it('shows the video file, and says when it can play and when it cannot', () => {
    const { video, statuses } = setup();
    expect(video.getAttribute('src')).toBe(INTRO_VIDEO_SRC);
    expect(statuses.at(-1)).toBe('loading');
    fireEvent.canPlay(video);
    expect(statuses.at(-1)).toBe('ready');
    fireEvent.error(video);
    expect(statuses.at(-1)).toBe('failed');
  });

  it('waits at the first frame until the film starts, then plays with it', () => {
    const { isPaused, start, play } = setup();
    expect(isPaused()).toBe(true);
    expect(play).not.toHaveBeenCalled();
    start();
    expect(play).toHaveBeenCalled();
    expect(isPaused()).toBe(false);
  });

  it('pauses with the film (the teacher paused the lesson) and plays on when it resumes', () => {
    const { director, start, run, isPaused } = setup();
    start();
    run(2);
    act(() => director.setPaused(true));
    run(1);
    expect(isPaused()).toBe(true);
    act(() => director.setPaused(false));
    run(1);
    expect(isPaused()).toBe(false);
  });

  it('is brought back in step when it drifts from the film clock', () => {
    const { start, run, position, setPosition, director } = setup();
    start();
    run(10);
    setPosition(3);
    run(0.2);
    expect(Math.abs(position() - director.seconds)).toBeLessThan(0.5);
  });

  it('starts over when the film does (the teacher asked to replay the story)', () => {
    const { director, start, run, position } = setup();
    start();
    run(20);
    act(() => {
      director.seek(0);
      vi.advanceTimersByTime(VIDEO_SYNC_MS);
    });
    run(0.2);
    expect(position()).toBeLessThan(1);
  });

  it('is silent until sound is enabled, then follows the master volume and mute', () => {
    const { video, setSound } = setup();
    expect(video.muted).toBe(true);
    setSound({ unlocked: true });
    expect(video.muted).toBe(false);
    expect(video.volume).toBeCloseTo(0.8);
    setSound({ volume: 0.4 });
    expect(video.volume).toBeCloseTo(0.4);
    setSound({ muted: true });
    expect(video.muted).toBe(true);
  });

  it('shows one still frame of each shot, and does not play, for a viewer who asked for reduced motion', () => {
    const { start, run, video, isPaused, play } = setup({ reducedMotion: true });
    start();
    run(9);
    expect(play).not.toHaveBeenCalled();
    expect(isPaused()).toBe(true);
    const second = INTRO_VIDEO_SCRIPT.shots[1];
    expect(video.currentTime).toBeCloseTo(
      (INTRO_VIDEO.shotStarts[1] ?? 0) + (second?.still ?? 0),
      1,
    );
  });

  it('plays the ending video, labelled as the closing film, with the stills of the ending', () => {
    const script = endingVideoScript('beaten');
    const { video, start, run } = setup({ film: ENDING_VIDEO, script, reducedMotion: true });
    expect(video.getAttribute('src')).toBe(ENDING_VIDEO.src);
    expect(screen.getByTestId('ending-video')).toBeInTheDocument();
    expect(video).toHaveAccessibleName(/closing film/);
    start();
    run(11);
    expect(video.currentTime).toBeCloseTo(
      (ENDING_VIDEO.shotStarts[1] ?? 0) + (script.shots[1]?.still ?? 0),
      1,
    );
  });
});
