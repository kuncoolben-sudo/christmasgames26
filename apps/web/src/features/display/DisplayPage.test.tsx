import type { RedeemResponse } from '@reindeer/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { displayView, syncPayload } from '../../../test/fixtures';
import { renderAt } from '../../../test/render';
import { fakeSockets } from '../../../test/socket-mock';
import { ApiClientError } from '../../lib/api';
import { api } from '../../lib/api-client';
import { authStorage } from '../../lib/storage';
import DisplayPage from './DisplayPage';

vi.mock('socket.io-client', async () => ({
  io: (await import('../../../test/socket-mock')).fakeIo,
}));
vi.mock('../scene3d/SceneHost', () => ({ SceneHost: () => <div data-testid="scene" /> }));
vi.mock('../../lib/api-client', () => ({ api: { redeemPairingCode: vi.fn() } }));

const GRANT: RedeemResponse = {
  token: 'display-token',
  role: 'display',
  sessionId: 's1',
  expiresAt: '2100-01-01T00:00:00.000Z',
};

beforeEach(() => {
  fakeSockets.reset();
  vi.mocked(api.redeemPairingCode).mockReset();
});

function server() {
  return {
    accept: () =>
      act(async () => {
        fakeSockets.latest.accept();
      }),
    push: (event: string, payload?: unknown) =>
      act(async () => {
        fakeSockets.latest.push(event, payload);
      }),
    reject: (error: unknown) =>
      act(async () => {
        fakeSockets.latest.reject(error);
      }),
  };
}

describe('DisplayPage', () => {
  it('pairs with a code, connects with the device token and shows the game', async () => {
    vi.mocked(api.redeemPairingCode).mockResolvedValue(GRANT);
    renderAt(<DisplayPage />, '/display');

    await userEvent.type(screen.getByLabelText('Pairing code'), 'abc234');
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    await waitFor(() => expect(fakeSockets.all).toHaveLength(1));
    expect(api.redeemPairingCode).toHaveBeenCalledWith('ABC234');
    expect(authStorage.loadDevice('display')?.token).toBe('display-token');
    expect(fakeSockets.latest.url).toMatch(/\/display$/);
    const auth = fakeSockets.latest.options.auth;
    if (typeof auth !== 'function') throw new Error('auth callback expected');
    expect(await new Promise((resolve) => auth(resolve))).toEqual({ token: 'display-token' });

    const game = server();
    await game.accept();
    expect(screen.getByText('Connecting to the game…')).toBeInTheDocument(); // connected, no snapshot yet
    await game.push('state:sync', syncPayload(displayView({ version: 3 })));
    expect(await screen.findByTestId('scene')).toBeInTheDocument();
    expect(screen.getByTestId('phase-headline')).toHaveTextContent('Christmas Reindeer Race');
  });

  it('resumes straight into the game after a reload', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<DisplayPage />, '/display');

    expect(screen.queryByLabelText('Pairing code')).not.toBeInTheDocument();
    expect(fakeSockets.all).toHaveLength(1);
    const game = server();
    await game.accept();
    await game.push('state:sync', syncPayload(displayView()));
    expect(await screen.findByTestId('scene')).toBeInTheDocument();
  });

  it('follows the game as new snapshots arrive, and ignores stale ones', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<DisplayPage />, '/display');
    const game = server();
    await game.accept();
    await game.push('state:sync', syncPayload(displayView({ version: 5 })));
    expect(screen.getByTestId('phase-headline')).toHaveTextContent('Christmas Reindeer Race');

    await game.push(
      'state:sync',
      syncPayload(
        displayView({
          version: 6,
          flow: {
            phase: 'intro',
            paused: false,
            status: 'active',
            question: null,
            storyReplays: 0,
          },
        }),
      ),
    );
    expect(screen.getByTestId('phase-headline')).toHaveTextContent(/Grinch/i);

    await game.push('state:sync', syncPayload(displayView({ version: 5 })));
    expect(screen.getByTestId('phase-headline')).toHaveTextContent(/Grinch/i);
  });

  it('shows a reconnecting notice when the connection drops, then recovers', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<DisplayPage />, '/display');
    const game = server();
    await game.accept();
    await game.push('state:sync', syncPayload(displayView()));

    await act(async () => {
      fakeSockets.latest.drop('transport close');
    });
    expect(screen.getByText('Connection lost — trying to reconnect…')).toBeInTheDocument();
    // The projector never goes blank: the last picture and headline stay.
    expect(screen.getByTestId('scene')).toBeInTheDocument();
    expect(screen.getByTestId('phase-headline')).toHaveTextContent('Christmas Reindeer Race');

    await game.accept();
    await game.push('state:sync', syncPayload(displayView({ version: 2 })));
    expect(screen.queryByText('Connection lost — trying to reconnect…')).not.toBeInTheDocument();
  });

  it('returns to the pairing screen, with the reason, when the teacher disconnects the screen', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<DisplayPage />, '/display');
    const game = server();
    await game.accept();
    await game.push('state:sync', syncPayload(displayView()));

    await game.push('session:revoked', { reason: 'devices_revoked' });

    expect(await screen.findByLabelText('Pairing code')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('The teacher disconnected this device');
    expect(authStorage.loadDevice('display')).toBeNull();
    expect(fakeSockets.latest.disconnectCalls).toBe(1);
  });

  it('returns to the pairing screen when the server rejects the token', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<DisplayPage />, '/display');
    const error = Object.assign(new Error('DEVICE_REVOKED'), {
      data: { code: 'DEVICE_REVOKED', message: 'revoked' },
    });
    await server().reject(error);

    expect(await screen.findByLabelText('Pairing code')).toBeInTheDocument();
    expect(authStorage.loadDevice('display')).toBeNull();
  });

  it('asks for a reload when the server speaks another protocol version', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<DisplayPage />, '/display');
    const game = server();
    await game.accept();
    await game.push('state:sync', { ...syncPayload(displayView()), protocol: 99 });

    expect(await screen.findByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
    expect(authStorage.loadDevice('display')).not.toBeNull(); // a reload fixes it; no need to pair again
  });

  it('refuses a code that belongs to the scanner phone', async () => {
    vi.mocked(api.redeemPairingCode).mockResolvedValue({ ...GRANT, role: 'scanner' });
    renderAt(<DisplayPage />, '/display');
    await userEvent.type(screen.getByLabelText('Pairing code'), 'ABC234{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That code is wrong or has expired.',
    );
    expect(fakeSockets.all).toHaveLength(0);
  });

  it('shows why pairing failed (wrong code)', async () => {
    vi.mocked(api.redeemPairingCode).mockRejectedValue(
      new ApiClientError('PAIRING_INVALID', 'nope', 400),
    );
    renderAt(<DisplayPage />, '/display');
    await userEvent.type(screen.getByLabelText('Pairing code'), 'ABC234{Enter}');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('can be disconnected on purpose from the screen itself', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<DisplayPage />, '/display');
    const game = server();
    await game.accept();
    await game.push('state:sync', syncPayload(displayView()));

    await userEvent.click(screen.getByRole('button', { name: 'Use a different code' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Disconnect this screen?' })).getByRole('button', {
        name: 'Disconnect',
      }),
    );

    expect(await screen.findByLabelText('Pairing code')).toBeInTheDocument();
    expect(authStorage.loadDevice('display')).toBeNull();
  });
});
