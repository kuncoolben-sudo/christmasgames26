import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { api } from './lib/api-client';
import { PROTOCOL_VERSION } from '@reindeer/shared';

vi.mock('./lib/api-client', () => ({
  api: {
    health: vi.fn(() =>
      Promise.resolve({ status: 'ok', uptimeSec: 1, protocol: PROTOCOL_VERSION, version: 'dev' }),
    ),
  },
}));
vi.mock('./features/scene3d/SceneHost', () => ({ SceneHost: () => <div data-testid="scene" /> }));

function visit(path: string): void {
  window.history.pushState({}, '', path);
}

beforeEach(() => {
  vi.mocked(api.health).mockClear();
});

describe('App routes', () => {
  it('serves the role chooser at /', async () => {
    visit('/');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'What is this device for?' }),
    ).toBeInTheDocument();
  });

  it('loads the teacher area lazily at /teacher', async () => {
    visit('/teacher');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Teacher sign in' })).toBeInTheDocument();
  });

  it('loads the pairing screen of the main screen at /display', async () => {
    visit('/display');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Connect the main screen' }),
    ).toBeInTheDocument();
  });

  it('loads the pairing screen of the scanner phone at /scanner', async () => {
    visit('/scanner');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Connect the scanner phone' }),
    ).toBeInTheDocument();
  });

  it('loads the Scanner Lab at /lab without needing the game server', async () => {
    visit('/lab');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Scanner Lab' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start camera' })).toBeInTheDocument();
    expect(api.health).not.toHaveBeenCalled();
  });

  it('offers the Scanner Lab from the role chooser', async () => {
    visit('/');
    render(<App />);
    expect(
      await screen.findByRole('link', { name: /Test the card scanner on this phone/ }),
    ).toHaveAttribute('href', '/lab');
  });

  it('loads the sound check at /sounds without needing the game server', async () => {
    visit('/sounds');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Sound check' })).toBeInTheDocument();
    expect(api.health).not.toHaveBeenCalled();
  });

  it('offers the sound check from the role chooser', async () => {
    visit('/');
    render(<App />);
    expect(
      await screen.findByRole('link', { name: /Check the game sounds on these speakers/ }),
    ).toHaveAttribute('href', '/sounds');
  });

  it('shows a friendly page for an unknown address', async () => {
    visit('/nothing-here');
    render(<App />);
    expect(await screen.findByRole('link', { name: /home|start|back/i })).toBeInTheDocument();
  });
});
