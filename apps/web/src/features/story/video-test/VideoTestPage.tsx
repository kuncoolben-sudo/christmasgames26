import { useMemo, useRef, useState } from 'react';
import { BrandMark } from '../../../components/BrandMark';
import { Button } from '../../../components/Button';
import { INTRO_SCRIPT } from '../../cinematics/scripts/intro';
import {
  buildCues,
  cueAt,
  shotIndexAt,
  TEST_SHOT_STARTS,
  TEST_VIDEO_SRC,
  type VideoCue,
} from './cues';

/**
 * `/story-test` — the AI-made opening video, to look at before it goes anywhere near the game. It plays the file with the
 * opening film's captions (English and Thai) at the moments of the shots, and lets you jump to each shot. It is not wired
 * into the game: the projector still plays the 3D opening.
 */
export default function VideoTestPage() {
  const video = useRef<HTMLVideoElement>(null);
  const cues = useMemo(() => buildCues(), []);
  const [time, setTime] = useState(0);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [failed, setFailed] = useState(false);
  const cue: VideoCue | null = captionsOn ? cueAt(cues, time) : null;
  const shot = shotIndexAt(TEST_SHOT_STARTS, time);

  const jump = (seconds: number) => {
    const element = video.current;
    if (!element) return;
    element.currentTime = seconds;
    void element.play().catch(() => undefined);
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-col items-start gap-2">
        <BrandMark />
        <h1 className="text-3xl">Opening video test</h1>
      </header>
      <p className="max-w-3xl text-lg text-ink-soft">
        A test page for the video of the opening story. The game does not use it: the projector
        still plays the 3D opening film. Watch it with the captions on and check that each picture
        matches its line.
      </p>

      <div className="relative w-full overflow-hidden rounded-clay border-3 border-night-700 bg-black">
        {failed ? (
          <p role="alert" className="p-8 text-center text-lg text-white">
            The video could not be loaded.
          </p>
        ) : (
          <video
            ref={video}
            data-testid="test-video"
            src={TEST_VIDEO_SRC}
            controls
            playsInline
            preload="metadata"
            onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
            onSeeked={(event) => setTime(event.currentTarget.currentTime)}
            onError={() => setFailed(true)}
            className="aspect-video w-full bg-black"
          />
        )}
        {cue ? (
          <div
            data-testid="test-caption"
            data-shot={cue.shotId}
            aria-live="polite"
            className="pointer-events-none absolute inset-x-0 bottom-[12%] flex justify-center px-[5%]"
          >
            <div className="clay max-w-[92%] bg-night-950/85 px-[2vw] py-[0.9vw] text-center text-white [--edge:var(--color-night-950)]">
              <p lang="en" className="font-display text-xl font-bold text-balance sm:text-3xl">
                {cue.en}
              </p>
              <p
                lang="th"
                className="mt-1 text-lg font-semibold text-balance text-gold-400 sm:text-2xl"
              >
                {cue.th}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <p className="text-lg text-ink-soft">
        To compare, watch the opening the game uses now:{' '}
        <a
          href="/story?film=intro&play=1"
          className="font-semibold text-holly-700 underline underline-offset-4"
        >
          the original 3D opening
        </a>
        .
      </p>

      <label className="flex min-h-12 items-center gap-2 text-lg font-semibold text-ink">
        <input
          type="checkbox"
          checked={captionsOn}
          onChange={(event) => setCaptionsOn(event.target.checked)}
          className="size-6"
        />
        Show the captions
      </label>

      <section aria-label="Shots" className="flex flex-col gap-2">
        <h2 className="text-xl">Shots</h2>
        <ol className="grid gap-2 sm:grid-cols-2">
          {INTRO_SCRIPT.shots.map((entry, index) => {
            const start = TEST_SHOT_STARTS[index] ?? 0;
            return (
              <li key={entry.id}>
                <Button
                  variant={index === shot ? 'primary' : 'secondary'}
                  size="md"
                  fullWidth
                  aria-current={index === shot ? 'true' : undefined}
                  onClick={() => jump(start)}
                >
                  {index + 1}. {entry.summary} ({start.toFixed(1)} s)
                </Button>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
