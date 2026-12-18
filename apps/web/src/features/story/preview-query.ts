import { DEFAULT_GAME_ID, isGameId, type GameId } from '@reindeer/shared';
import { filmScript } from '../cinematics/scripts';
import type { CinematicScript } from '../cinematics/script';

/** The three films the preview can play: the opening, and the ending in either of its two tellings. */
export const FILM_CHOICES = ['intro', 'ending-beaten', 'ending-worn-out'] as const;
export type FilmChoice = (typeof FILM_CHOICES)[number];

export type PreviewAspect = '16:9' | '4:3';

export interface PreviewQuery {
  /** Whose films: game 1's (Christmas) or game 2's (New Year). */
  game: GameId;
  film: FilmChoice;
  /** A shot to open on: its number (from 1) or its id. `null` = the start of the film. */
  shot: string | null;
  /** Seconds into the shot to open on; `null` = the shot's still. */
  at: number | null;
  /** Seconds into the whole film to open on (instead of a shot). */
  time: number | null;
  /** Show each shot as one still picture (what a viewer who asked for reduced motion sees). */
  still: boolean;
  /** Start playing at once. */
  play: boolean;
  /** Show the controls (off = only the picture, for a screenshot). */
  chrome: boolean;
  aspect: PreviewAspect;
}

export function scriptFor(game: GameId, film: FilmChoice): CinematicScript {
  switch (film) {
    case 'intro':
      return filmScript(game, 'intro');
    case 'ending-beaten':
      return filmScript(game, 'ending', 'beaten');
    case 'ending-worn-out':
      return filmScript(game, 'ending', 'worn-out');
  }
}

function seconds(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

const flag = (value: string | null) => value === '1' || value === 'true';

/**
 * Reads the page's address:
 * `?game=christmas|new_year&film=intro|ending&variant=beaten|worn-out&shot=3&at=2.5&still=1&play=1&chrome=0&aspect=4:3`.
 * Anything that makes no sense is ignored, never an error: the page must open whatever was typed.
 */
export function parsePreviewQuery(search: string): PreviewQuery {
  const params = new URLSearchParams(search);
  const film = params.get('film');
  const variant = params.get('variant');
  const choice: FilmChoice =
    film === 'ending'
      ? variant === 'worn-out'
        ? 'ending-worn-out'
        : 'ending-beaten'
      : (FILM_CHOICES.find((c) => c === film) ?? 'intro');
  const shot = params.get('shot');
  const game = params.get('game');
  return {
    game: game !== null && isGameId(game) ? game : DEFAULT_GAME_ID,
    film: choice,
    shot: shot && shot.trim() !== '' ? shot.trim() : null,
    at: seconds(params.get('at')),
    time: seconds(params.get('t')),
    still: flag(params.get('still')),
    play: flag(params.get('play')),
    chrome: params.get('chrome') !== '0',
    aspect: params.get('aspect') === '4:3' ? '4:3' : '16:9',
  };
}

/** The moment of the film the page opens on (seconds from the start), or 0. */
export function openingTime(script: CinematicScript, query: PreviewQuery): number {
  const starts: number[] = [];
  let running = 0;
  for (const shot of script.shots) {
    starts.push(running);
    running += shot.seconds;
  }
  if (query.shot !== null) {
    const byNumber = Number(query.shot);
    const index = Number.isInteger(byNumber)
      ? byNumber - 1
      : script.shots.findIndex((shot) => shot.id === query.shot);
    const shot = script.shots[index];
    const start = starts[index];
    if (shot && start !== undefined) return start + Math.min(query.at ?? shot.still, shot.seconds);
  }
  if (query.time !== null) return Math.min(query.time, running);
  return 0;
}
