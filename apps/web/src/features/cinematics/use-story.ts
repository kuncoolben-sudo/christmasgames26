import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DisplayView } from '@reindeer/shared';
import { audioManager } from '../audio/audio-manager';
import type { StoryAudio, StoryDirector, StorySnapshot } from './director';
import { scriptForView } from './scripts';
import { StoryRunner } from './story-runner';

export interface UseStoryOptions {
  /** The picture is up (or it failed and the static one is shown): the film may begin. */
  ready: boolean;
  audio?: StoryAudio;
  /** Tell the opening with the video (its timing, no sounds of its own) instead of the 3D film. */
  introVideo?: boolean;
  /** The clock's source, in milliseconds (a test supplies its own). */
  now?: () => number;
  /** How often the sounds and the captions are brought up to date. */
  intervalMs?: number;
  /** Begin anyway after this long, if the picture never reports in (a slow download must not hold the story back for ever). */
  maxWaitMs?: number;
}

export const STORY_TICK_MS = 50;
export const STORY_MAX_WAIT_MS = 5000;

const WAITING: StorySnapshot = {
  started: false,
  paused: false,
  finished: false,
  shot: 0,
  shotId: '',
  caption: null,
  captionKey: 'none',
};

/**
 * The film of this moment of the game: made when the screen enters the opening or the ending, run while it stays there and
 * stopped (its loops silenced) the moment the game moves on. Returns `null` on every other screen.
 *
 * It lives here, not inside the 3D scene, so that the story still plays — the sounds, the captions — over the static picture
 * when the 3D cannot be drawn.
 */
export function useStory(view: DisplayView | null, options: UseStoryOptions): StoryDirector | null {
  const {
    ready,
    audio = audioManager,
    introVideo = false,
    now,
    intervalMs = STORY_TICK_MS,
    maxWaitMs = STORY_MAX_WAIT_MS,
  } = options;
  const phase = view?.flow.phase;
  const filmPhase = phase === 'intro' || phase === 'ending' ? phase : null;
  const paused = view?.flow.paused ?? false;
  // The teacher asked for the film again: a new number starts a new film.
  const replays = view?.flow.storyReplays ?? 0;
  const [runner] = useState(() => new StoryRunner());
  const director = useSyncExternalStore(runner.subscribe, runner.getDirector, () => null);

  // What the film is made from is read once, when it begins: a later view must not restart it (the ending's variant, beaten
  // or worn out, is decided at its start), and a caller that builds its options afresh every render must not either.
  const latest = useRef({ view, audio, now });
  useEffect(() => {
    latest.current = { view, audio, now };
  });

  // One film per visit to the opening or the ending, and a new one each time the teacher replays it (or the opening has to
  // fall back from the video to the 3D film).
  useEffect(() => {
    if (!filmPhase) return;
    const { view: startView, audio: startAudio, now: startNow } = latest.current;
    const script = scriptForView(startView, { introVideo });
    if (!script) return;
    runner.enter(script, startAudio, startNow);
    return () => runner.leave();
  }, [runner, filmPhase, replays, introVideo]);

  useEffect(() => {
    director?.setPaused(paused);
  }, [director, paused]);

  useEffect(() => {
    if (!director) return;
    if (ready) {
      director.start();
      return;
    }
    const timer = setTimeout(() => director.start(), maxWaitMs);
    return () => clearTimeout(timer);
  }, [director, ready, maxWaitMs]);

  useEffect(() => {
    if (!director) return;
    const timer = setInterval(() => director.update(), intervalMs);
    return () => clearInterval(timer);
  }, [director, intervalMs]);

  return director;
}

const NO_SUBSCRIPTION = () => () => undefined;

/** What the film is showing now (shot, caption, play state). Changes only at a caption or a shot, never per frame. */
export function useStorySnapshot(director: StoryDirector | null): StorySnapshot {
  return useSyncExternalStore(
    director ? director.subscribe : NO_SUBSCRIPTION,
    director ? director.getSnapshot : () => WAITING,
    () => WAITING,
  );
}
