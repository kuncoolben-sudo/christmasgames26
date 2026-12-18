import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { BrandMark } from '../../components/BrandMark';
import { Button } from '../../components/Button';
import { audioManager, type AudioManager } from '../audio/audio-manager';
import { StoryCaptions } from '../cinematics/StoryCaptions';
import type { StoryDirector } from '../cinematics/director';
import { shotStarts } from '../cinematics/script';
import { StoryRunner } from '../cinematics/story-runner';
import { STORY_TICK_MS, useStorySnapshot } from '../cinematics/use-story';
import { SoundControl } from '../display/SoundControl';
import { SceneErrorBoundary } from '../scene3d/SceneErrorBoundary';
import { SceneFallback } from '../scene3d/SceneFallback';
import { GAME_IDS, type GameId } from '@reindeer/shared';
import { GameProvider } from '../../components/GameProvider';
import { cx } from '../../lib/cx';
import { t, type MessageKey } from '../../i18n';
import { textFor } from '../../i18n/game-text';
import { FILMS } from './films';
import { previewTeams } from './preview-teams';
import {
  FILM_CHOICES,
  openingTime,
  parsePreviewQuery,
  scriptFor,
  type FilmChoice,
} from './preview-query';

const GAME_LABEL: Record<GameId, MessageKey> = {
  christmas: 'game.short.christmas',
  new_year: 'game.short.new_year',
};

const FILM_LABEL: Record<FilmChoice, MessageKey> = {
  intro: 'story.page.film.intro',
  'ending-beaten': 'story.page.film.ending-beaten',
  'ending-worn-out': 'story.page.film.ending-worn-out',
};

/** The film's time, a few times a second, for the position readout and the slider. */
function useFilmSeconds(director: StoryDirector | null): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!director) return;
    const timer = window.setInterval(() => setSeconds(director.seconds), 100);
    return () => window.clearInterval(timer);
  }, [director]);
  return director ? seconds : 0;
}

export interface StoryPreviewPageProps {
  /** The audio engine the film's sounds play on; the shared one in the app. */
  manager?: AudioManager;
}

/**
 * `/story` — the opening and the ending films, to watch before a lesson (and to look at one shot at a time: the address
 * takes `?film=intro&shot=3&still=1&chrome=0`). It plays the same films with the same engine as the game, on ten sample
 * reindeer, and changes no game.
 */
export default function StoryPreviewPage({ manager = audioManager }: StoryPreviewPageProps) {
  const query = useMemo(() => parsePreviewQuery(window.location.search), []);
  const [game, setGame] = useState<GameId>(query.game);
  const [film, setFilm] = useState<FilmChoice>(query.film);
  const [stills, setStills] = useState(query.still);
  const [failed, setFailed] = useState(false);
  const [pictureUp, setPictureUp] = useState(false);
  const script = useMemo(() => scriptFor(game, film), [game, film]);
  // The words that name the story (the film titles, the lead) are the chosen game's.
  const words = textFor(game);
  const starts = useMemo(() => shotStarts(script), [script]);

  const [runner] = useState(() => new StoryRunner());
  const director = useSyncExternalStore(runner.subscribe, runner.getDirector, () => null);
  const snapshot = useStorySnapshot(director);
  const seconds = useFilmSeconds(director);

  useEffect(() => {
    const created = runner.enter(script, manager);
    const asked = film === query.film && game === query.game;
    const from = asked ? openingTime(script, query) : 0;
    created.seek(from);
    created.setPaused(!(query.play && asked));
    created.start();
    const timer = window.setInterval(() => created.update(), STORY_TICK_MS);
    return () => {
      window.clearInterval(timer);
      runner.leave();
    };
  }, [runner, script, manager, film, game, query]);

  const Film = FILMS[game][script.id];
  const paused = snapshot.paused || !snapshot.started;
  // A film that has played to its end offers to play again.
  const offerPlay = paused || snapshot.finished;
  const picture = (
    <div
      data-testid="story-picture"
      data-film={film}
      data-game={game}
      data-ready={pictureUp ? 'true' : 'false'}
      data-failed={failed ? 'true' : 'false'}
      style={{ aspectRatio: query.aspect === '4:3' ? '4 / 3' : '16 / 9' }}
      className={cx(
        'relative w-full overflow-hidden bg-night-900',
        query.chrome ? 'rounded-clay border-3 border-night-700' : 'mx-auto',
      )}
    >
      {failed ? (
        <SceneFallback />
      ) : (
        <SceneErrorBoundary fallback={<SceneFallback />} onError={() => setFailed(true)}>
          <Suspense fallback={<SceneFallback quiet />}>
            <Film
              key={game}
              teams={previewTeams(game)}
              variant={film === 'ending-worn-out' ? 'worn-out' : 'beaten'}
              director={director}
              paused={paused}
              reducedMotion={stills}
              onReady={() => setPictureUp(true)}
              onContextLost={() => undefined}
            />
          </Suspense>
        </SceneErrorBoundary>
      )}
      <StoryCaptions director={director} />
    </div>
  );

  if (!query.chrome) {
    return (
      <GameProvider game={game}>
        <div className="grid min-h-dvh place-items-center bg-black">{picture}</div>
      </GameProvider>
    );
  }

  return (
    <GameProvider game={game}>
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col items-start gap-2">
            <BrandMark />
            <h1 className="text-3xl">{t('story.page.title')}</h1>
          </div>
          <SoundControl manager={manager} />
        </header>
        <p className="max-w-3xl text-lg text-ink-soft">{words('story.page.lead')}</p>

        {picture}

        <section aria-label={t('story.page.controls')} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              size="lg"
              icon={offerPlay ? 'play' : 'pause'}
              onClick={() => {
                if (!director) return;
                // A finished film starts over; any other film switches between playing and paused.
                if (snapshot.finished) director.seek(0);
                director.setPaused(snapshot.finished ? false : !paused);
              }}
            >
              {offerPlay ? t('story.page.play') : t('story.page.pause')}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              icon="refresh"
              onClick={() => {
                director?.seek(0);
                director?.setPaused(false);
              }}
            >
              {t('story.page.restart')}
            </Button>
            <label className="flex items-center gap-2 text-lg font-semibold text-ink">
              {t('story.page.game')}
              <select
                value={game}
                onChange={(event) => {
                  const next = GAME_IDS.find((choice) => choice === event.target.value);
                  if (next) setGame(next);
                }}
                className="min-h-12 rounded-xl border-2 border-ink bg-white px-3 text-base"
              >
                {GAME_IDS.map((choice) => (
                  <option key={choice} value={choice}>
                    {t(GAME_LABEL[choice])}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-lg font-semibold text-ink">
              {t('story.page.film')}
              <select
                value={film}
                onChange={(event) => {
                  const next = FILM_CHOICES.find((choice) => choice === event.target.value);
                  if (next) setFilm(next);
                }}
                className="min-h-12 rounded-xl border-2 border-ink bg-white px-3 text-base"
              >
                {FILM_CHOICES.map((choice) => (
                  <option key={choice} value={choice}>
                    {words(FILM_LABEL[choice])}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-12 items-center gap-2 text-lg font-semibold text-ink">
              <input
                type="checkbox"
                checked={stills}
                onChange={(event) => setStills(event.target.checked)}
                className="size-6"
              />
              {t('story.page.stills')}
            </label>
          </div>

          <label className="flex flex-col gap-1 text-lg font-semibold text-ink">
            <span>
              {t('story.page.position')} ·{' '}
              <span className="font-normal text-ink-soft">
                {t('story.page.time', {
                  now: seconds.toFixed(1),
                  total: director ? director.total.toFixed(0) : '–',
                })}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={director?.total ?? 1}
              step={0.1}
              value={Math.min(seconds, director?.total ?? 1)}
              disabled={!director}
              onChange={(event) => {
                director?.seek(Number(event.target.value));
              }}
              className="h-8 w-full"
            />
          </label>

          <div className="flex flex-col gap-2">
            <h2 className="text-xl">{t('story.page.shots')}</h2>
            <ol className="flex flex-wrap gap-2">
              {script.shots.map((shot, index) => (
                <li key={shot.id}>
                  <Button
                    variant={snapshot.started && snapshot.shot === index ? 'accent' : 'secondary'}
                    aria-current={snapshot.started && snapshot.shot === index ? 'step' : undefined}
                    onClick={() => director?.seek((starts[index] ?? 0) + 0.01)}
                  >
                    {index + 1}. {shot.id}
                  </Button>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <Link to="/" className="mt-2 self-start text-lg font-semibold text-ice-700 underline">
          {t('story.page.back')}
        </Link>
      </div>
    </GameProvider>
  );
}
