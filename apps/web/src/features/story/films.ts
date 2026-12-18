import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { GameId } from '@reindeer/shared';
import type { ScriptId } from '../cinematics/script';
import type { FilmProps } from '../scene3d/story/IntroFilm';

type Film = LazyExoticComponent<ComponentType<FilmProps>>;

/** Each game's films' 3D pictures, loaded when first needed (three.js stays out of the pages that have no 3D). */
export const FILMS: Readonly<Record<GameId, Record<ScriptId, Film>>> = {
  christmas: {
    intro: lazy(() => import('../scene3d/story/IntroFilm').then((m) => ({ default: m.IntroFilm }))),
    ending: lazy(() =>
      import('../scene3d/story/EndingFilm').then((m) => ({ default: m.EndingFilm })),
    ),
  },
  new_year: {
    intro: lazy(() =>
      import('../scene3d/story/new-year/NewYearIntroFilm').then((m) => ({
        default: m.NewYearIntroFilm,
      })),
    ),
    ending: lazy(() =>
      import('../scene3d/story/new-year/NewYearEndingFilm').then((m) => ({
        default: m.NewYearEndingFilm,
      })),
    ),
  },
};
