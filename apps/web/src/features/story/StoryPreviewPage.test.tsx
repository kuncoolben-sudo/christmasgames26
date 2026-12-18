import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../../lib/storage';
import { AudioManager } from '../audio/audio-manager';
import { FakeAudioContext, ManualTimers } from '../audio/testing/fakes';
import { howlerFake as howler } from '../audio/testing/howler-fake';
import {
  endingScript,
  INTRO_SCRIPT,
  NEW_YEAR_INTRO_SCRIPT,
  newYearEndingScript,
} from '../cinematics/scripts';
import { NEW_YEAR_PREVIEW_TEAMS } from './preview-teams';
import type { FilmProps } from '../scene3d/story/IntroFilm';
import StoryPreviewPage from './StoryPreviewPage';

vi.mock('howler', async () => (await import('../audio/testing/howler-fake')).howlerModule());

/** What the stand-in film was last given: the page's whole job is to hand a film its director, its variant and its motion. */
const last: { props: FilmProps | null } = { props: null };
const mocks = vi.hoisted(() => ({ crash: false }));

vi.mock('./films', async () => {
  const react = await import('react');
  function Film(props: FilmProps) {
    if (mocks.crash) throw new Error('the film crashed');
    last.props = props;
    const { onReady } = props;
    react.useEffect(() => {
      onReady();
    }, [onReady]);
    return react.createElement('div', {
      'data-testid': 'film',
      'data-variant': props.variant ?? 'none',
      'data-reduced': String(props.reducedMotion),
      'data-paused': String(props.paused),
    });
  }
  const lazy = () => react.lazy(() => Promise.resolve({ default: Film }));
  const films = () => ({ intro: lazy(), ending: lazy() });
  return { FILMS: { christmas: films(), new_year: films() } };
});

function setup(search = '') {
  window.history.replaceState({}, '', `/story${search}`);
  const ctx = new FakeAudioContext();
  howler.ctx = ctx;
  const manager = new AudioManager(createMemoryStore(), null, new ManualTimers());
  render(
    <MemoryRouter>
      <StoryPreviewPage manager={manager} />
    </MemoryRouter>,
  );
  return { manager };
}

const picture = () => screen.getByTestId('story-picture');
const captions = () => screen.getByTestId('story-captions');
const shotButtons = () =>
  within(screen.getByRole('list')).getAllByRole('button') as HTMLButtonElement[];

beforeEach(() => {
  howler.reset();
  mocks.crash = false;
  last.props = null;
});
afterEach(() => {
  window.history.replaceState({}, '', '/');
});

describe('the story preview page', () => {
  it('opens on the opening film, paused at its first picture, with its controls', async () => {
    setup();
    expect(await screen.findByTestId('film')).toHaveAttribute('data-variant', 'beaten');
    expect(picture()).toHaveAttribute('data-film', 'intro');
    await vi.waitFor(() => expect(picture()).toHaveAttribute('data-ready', 'true'));
    expect(picture()).toHaveStyle({ aspectRatio: '16 / 9' });
    expect(screen.getByRole('heading', { level: 1, name: 'Story preview' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restart' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the start page' })).toBeInTheDocument();
    expect(screen.getByTestId('film')).toHaveAttribute('data-paused', 'true');
    expect(shotButtons()).toHaveLength(INTRO_SCRIPT.shots.length);
  });

  it('gives the film the director the captions follow, and plays and pauses it', async () => {
    setup();
    await screen.findByTestId('film');
    expect(last.props?.director).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.getByTestId('film')).toHaveAttribute('data-paused', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(screen.getByTestId('film')).toHaveAttribute('data-paused', 'true');
  });

  it('offers to play a film that has finished, and starts it over from the beginning', async () => {
    setup('?play=1');
    await screen.findByTestId('film');
    const director = last.props?.director;
    if (!director) throw new Error('the film has no director');
    await act(async () => {
      director.seek(director.total);
      director.update();
    });
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(director.seconds).toBeLessThan(1);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('jumps to a shot from its button, and the captions say which shot it is', async () => {
    setup();
    await screen.findByTestId('film');
    const third = INTRO_SCRIPT.shots[2];
    await userEvent.click(shotButtons()[2] as HTMLButtonElement);
    await act(async () => {
      last.props?.director?.update();
    });
    expect(captions()).toHaveAttribute('data-shot', third?.id);
    expect(shotButtons()[2]).toHaveAttribute('aria-current', 'step');
  });

  it('switches to the ending in its other telling: the film, the variant and the list of shots follow', async () => {
    setup();
    await screen.findByTestId('film');
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Film' }),
      'Ending: the Grinch is only worn out',
    );
    expect(picture()).toHaveAttribute('data-film', 'ending-worn-out');
    // The ending is a different film to download: the opening's picture is replaced when it has arrived.
    await vi.waitFor(() =>
      expect(screen.getByTestId('film')).toHaveAttribute('data-variant', 'worn-out'),
    );
    const wornOut = endingScript('worn-out');
    expect(shotButtons().map((button) => button.textContent)).toEqual(
      wornOut.shots.map((shot, index) => `${index + 1}. ${shot.id}`),
    );
    // A film chosen from the list waits for Play; it does not start by itself.
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('switches to the New Year game: its films, its teams and its words follow', async () => {
    setup();
    await screen.findByTestId('film');
    expect(picture()).toHaveAttribute('data-game', 'christmas');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Game' }), 'New Year');
    expect(picture()).toHaveAttribute('data-game', 'new_year');
    await vi.waitFor(() => expect(last.props?.teams).toEqual(NEW_YEAR_PREVIEW_TEAMS));
    expect(shotButtons().map((button) => button.textContent)).toEqual(
      NEW_YEAR_INTRO_SCRIPT.shots.map((shot, index) => `${index + 1}. ${shot.id}`),
    );
    // The films are named in the New Year story's words: no Grinch in them.
    const films = within(screen.getByRole('combobox', { name: 'Film' })).getAllByRole('option');
    expect(films.map((option) => option.textContent)).toEqual([
      'Opening: Gloomy stops the clock',
      'Ending: Gloomy was beaten',
      'Ending: Gloomy is only worn out',
    ]);
  });

  it('opens on the game the address asks for', async () => {
    setup('?game=new_year&film=ending&variant=worn-out&shot=3&still=1');
    expect(await screen.findByTestId('film')).toHaveAttribute('data-variant', 'worn-out');
    expect(picture()).toHaveAttribute('data-game', 'new_year');
    expect(shotButtons().map((button) => button.textContent)).toEqual(
      newYearEndingScript('worn-out').shots.map((shot, index) => `${index + 1}. ${shot.id}`),
    );
  });

  it('shows each shot as a still picture when asked, and tells the film so', async () => {
    setup();
    await screen.findByTestId('film');
    expect(screen.getByTestId('film')).toHaveAttribute('data-reduced', 'false');
    await userEvent.click(screen.getByRole('checkbox', { name: /still pictures/i }));
    expect(screen.getByTestId('film')).toHaveAttribute('data-reduced', 'true');
  });

  it('opens on the shot, the telling and the shape the address asks for, with nothing but the picture', async () => {
    setup('?film=ending&variant=worn-out&shot=2&still=1&chrome=0&aspect=4:3');
    expect(await screen.findByTestId('film')).toHaveAttribute('data-variant', 'worn-out');
    expect(screen.getByTestId('film')).toHaveAttribute('data-reduced', 'true');
    expect(picture()).toHaveAttribute('data-film', 'ending-worn-out');
    expect(picture()).toHaveStyle({ aspectRatio: '4 / 3' });
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Play' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    // Opened paused: the picture is a still of that shot.
    expect(screen.getByTestId('film')).toHaveAttribute('data-paused', 'true');
    await act(async () => {
      last.props?.director?.update();
    });
    expect(captions()).toHaveAttribute('data-shot', endingScript('worn-out').shots[1]?.id);
  });

  it('plays at once when the address says play', async () => {
    setup('?play=1&chrome=0');
    expect(await screen.findByTestId('film')).toHaveAttribute('data-paused', 'false');
  });

  it('shows the static picture, and says the 3D failed, when the film crashes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.crash = true;
    setup();
    await vi.waitFor(() => expect(picture()).toHaveAttribute('data-failed', 'true'));
    expect(screen.queryByTestId('film')).not.toBeInTheDocument();
    // The captions and the controls carry on over the static picture.
    expect(captions()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });
});
