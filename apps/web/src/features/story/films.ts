import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { ScriptId } from '../cinematics/script';
import type { FilmProps } from '../scene3d/story/IntroFilm';

/** Each film's 3D picture, loaded when it is first needed (three.js stays out of the pages that have no 3D). */
export const FILMS: Record<ScriptId, LazyExoticComponent<ComponentType<FilmProps>>> = {
  intro: lazy(() => import('../scene3d/story/IntroFilm').then((m) => ({ default: m.IntroFilm }))),
  ending: lazy(() =>
    import('../scene3d/story/EndingFilm').then((m) => ({ default: m.EndingFilm })),
  ),
};
