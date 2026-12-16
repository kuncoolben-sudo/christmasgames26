import type { CinematicScript, ScriptId, Shot } from '../script';

/** A film told by a video file (made with an AI video model) instead of the 3D scene. */
export interface StoryVideo {
  readonly id: ScriptId;
  /** Served from `apps/web/public/story/`. */
  readonly src: string;
  /** How long the film lasts, in seconds (the film stops here; the file itself can be a few hundredths longer). */
  readonly seconds: number;
  /**
   * Where each shot begins in the video, in seconds. The cuts of an AI-made video do not fall where the 3D film's do: these
   * are measured on the file (scene detection, then looked at). A new video needs new numbers.
   */
  readonly shotStarts: readonly number[];
  /**
   * Per shot, what the video changes from the 3D film's timing inside the shot: the moment of its still picture (for
   * reduced motion) and when each of its captions comes up. A shot of the video can be shorter than the 3D one, and every
   * caption must still be up long enough to be read.
   */
  readonly shotTiming?: readonly (ShotTiming | undefined)[];
}

export interface ShotTiming {
  /** Seconds into the shot of the frame shown for reduced motion. */
  readonly still?: number;
  /** Seconds into the shot at which each caption comes up, in order. */
  readonly captionsAt?: readonly number[];
}

const thousandth = (seconds: number) => Math.round(seconds * 1000) / 1000;

/**
 * The 3D film's shots and captions on the video's timing. The video carries its own music and noises, so the game adds
 * none: the film only switches off the music that was playing as it begins (the music goes on until something replaces it,
 * and would play under the video's). It is a normal script, so the clock, the captions, the pause and the teacher's
 * "Replay story" work on it as on the 3D film; `StoryVideoFilm` keeps the picture in step with that clock.
 */
export function retimeForVideo<Id extends string>(
  script: CinematicScript<Id>,
  video: StoryVideo,
): CinematicScript<Id> {
  return {
    id: script.id,
    shots: script.shots.map((shot, index) => {
      const start = video.shotStarts[index] ?? 0;
      const end = video.shotStarts[index + 1] ?? video.seconds;
      const sounds: Shot['sounds'] =
        index === 0 ? [{ at: 0, action: { kind: 'music', id: null, fadeMs: 600 } }] : [];
      const timing = video.shotTiming?.[index];
      const captions = shot.captions.map((entry, caption) => ({
        ...entry,
        at: timing?.captionsAt?.[caption] ?? entry.at,
      }));
      return {
        ...shot,
        seconds: thousandth(end - start),
        still: timing?.still ?? shot.still,
        captions,
        sounds,
      };
    }),
  };
}
