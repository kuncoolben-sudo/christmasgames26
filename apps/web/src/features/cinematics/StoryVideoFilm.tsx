import { useEffect, useRef, useSyncExternalStore } from 'react';
import { usePrefersReducedMotion } from '../../lib/hooks';
import { useGameText } from '../../lib/game';
import { audioManager, type AudioManager } from '../audio/audio-manager';
import type { StoryDirector } from './director';
import type { StoryVideo } from './scripts/story-video';

export type StoryVideoStatus = 'loading' | 'ready' | 'failed';

/** How often the picture is brought into step with the film's clock. */
export const VIDEO_SYNC_MS = 100;
/** How far the picture may be from the clock before it is moved (seconds): a jump is more noticeable than a small lag. */
export const VIDEO_DRIFT_SECONDS = 0.5;

export interface StoryVideoFilmProps {
  /** Which video: the opening's or the ending's. */
  video: StoryVideo;
  /** The film's clock: the video plays, pauses, restarts and stops with it, and the captions follow the same clock. */
  director: StoryDirector | null;
  /** `loading` until the video can play, `ready` after, `failed` when it cannot be loaded (the game then tells the 3D film). */
  onStatusChange: (status: StoryVideoStatus) => void;
  manager?: AudioManager;
}

function pause(element: HTMLVideoElement): void {
  if (!element.paused) element.pause();
}

/**
 * A film (the opening or the ending) told by its video. The film's clock (the director, the same one the 3D film has) is the master: this only keeps
 * the video's picture and its sound in step with it, so the captions, the teacher's pause and "Replay story" work as they do
 * for the 3D film. The video's own sound follows the sound switch of the projector (silent until "Enable sound", then the
 * master volume and mute).
 *
 * Someone who asked for reduced motion gets one still frame per shot, as with the 3D film.
 */
export function StoryVideoFilm({
  video: film,
  director,
  onStatusChange,
  manager = audioManager,
}: StoryVideoFilmProps) {
  const video = useRef<HTMLVideoElement>(null);
  const text = useGameText();
  const reducedMotion = usePrefersReducedMotion();
  const sound = useSyncExternalStore(manager.subscribe, manager.getSnapshot);
  const report = useRef(onStatusChange);
  useEffect(() => {
    report.current = onStatusChange;
  });

  // A film that goes away reports `loading` again, so the next one starts from a clean slate.
  useEffect(() => {
    const element = video.current;
    report.current('loading');
    // A video that came from the cache may have been ready before this listener could hear it.
    if (element && element.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) report.current('ready');
    return () => report.current('loading');
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.muted = !sound.unlocked || sound.muted;
    element.volume = sound.volume;
  }, [sound.unlocked, sound.muted, sound.volume]);

  useEffect(() => {
    if (!director) return;
    const play = (element: HTMLVideoElement) => {
      void element.play().catch(() => {
        // Not allowed to play with sound (no click on this page yet): a silent picture is better than a frozen one.
        element.muted = true;
        void element.play().catch(() => undefined);
      });
    };
    const sync = () => {
      const element = video.current;
      if (!element) return;
      const snapshot = director.getSnapshot();

      if (reducedMotion) {
        pause(element);
        const start = film.shotStarts[snapshot.shot] ?? 0;
        const still = director.script.shots[snapshot.shot]?.still ?? 0;
        if (Math.abs(element.currentTime - (start + still)) > 0.1) {
          element.currentTime = start + still;
        }
        return;
      }
      if (!snapshot.started) {
        pause(element);
        if (element.currentTime > 0.3) element.currentTime = 0;
        return;
      }
      const wanted = director.seconds;
      if (snapshot.paused) {
        pause(element);
        if (Math.abs(element.currentTime - wanted) > 0.3) element.currentTime = wanted;
        return;
      }
      if (snapshot.finished) return;
      if (Math.abs(element.currentTime - wanted) > VIDEO_DRIFT_SECONDS) {
        element.currentTime = wanted;
      }
      if (element.paused) play(element);
    };
    sync();
    const timer = window.setInterval(sync, VIDEO_SYNC_MS);
    return () => window.clearInterval(timer);
  }, [director, reducedMotion, film]);

  return (
    <div
      data-testid={`${film.id}-video`}
      data-scene-id={`${film.id}-video`}
      className="relative size-full overflow-hidden rounded-clay border-3 border-night-700 bg-black"
    >
      <video
        ref={video}
        src={film.src}
        aria-label={text(`story.${film.id}.label`)}
        preload="auto"
        playsInline
        onCanPlay={() => report.current('ready')}
        onError={() => report.current('failed')}
        className="size-full object-contain"
      />
    </div>
  );
}
