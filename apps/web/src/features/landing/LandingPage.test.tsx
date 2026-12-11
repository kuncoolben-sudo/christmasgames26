import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderAt } from '../../../test/render';
import { ApiClientError } from '../../lib/api';
import { api } from '../../lib/api-client';
import LandingPage from './LandingPage';
import { PROTOCOL_VERSION } from '@reindeer/shared';

vi.mock('../../lib/api-client', () => ({ api: { health: vi.fn() } }));

beforeEach(() => {
  vi.mocked(api.health).mockReset();
});

describe('LandingPage', () => {
  it('offers the three roles', () => {
    vi.mocked(api.health).mockResolvedValue({
      status: 'ok',
      uptimeSec: 1,
      protocol: PROTOCOL_VERSION,
      version: 'dev',
    });
    renderAt(<LandingPage />);
    expect(screen.getByRole('link', { name: /Teacher dashboard/ })).toHaveAttribute(
      'href',
      '/teacher',
    );
    expect(screen.getByRole('link', { name: /Main screen/ })).toHaveAttribute('href', '/display');
    expect(screen.getByRole('link', { name: /Scanner phone/ })).toHaveAttribute('href', '/scanner');
  });

  it('shows that the game server is reachable, with its version', async () => {
    vi.mocked(api.health).mockResolvedValue({
      status: 'ok',
      uptimeSec: 1,
      protocol: PROTOCOL_VERSION,
      version: '1.2.3',
    });
    renderAt(<LandingPage />);
    expect(screen.getByText('Checking the game server…')).toBeInTheDocument();
    expect(await screen.findByText(/Game server online · version 1.2.3/)).toBeInTheDocument();
  });

  it('shows when the game server cannot be reached', async () => {
    vi.mocked(api.health).mockRejectedValue(new ApiClientError('NETWORK', 'offline'));
    renderAt(<LandingPage />);
    expect(await screen.findByText(/Game server not reachable/i)).toBeInTheDocument();
  });
});
