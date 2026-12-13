import type { RedeemResponse } from '@reindeer/shared';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scannerView, syncPayload } from '../../../test/fixtures';
import { renderAt } from '../../../test/render';
import { fakeSockets } from '../../../test/socket-mock';
import { api } from '../../lib/api-client';
import { authStorage } from '../../lib/storage';
import ScannerPage from './ScannerPage';

vi.mock('socket.io-client', async () => ({
  io: (await import('../../../test/socket-mock')).fakeIo,
}));
vi.mock('../../lib/api-client', () => ({ api: { redeemPairingCode: vi.fn() } }));

const GRANT: RedeemResponse = {
  token: 'scanner-token',
  role: 'scanner',
  sessionId: 's1',
  expiresAt: '2100-01-01T00:00:00.000Z',
};

beforeEach(() => {
  fakeSockets.reset();
  vi.mocked(api.redeemPairingCode).mockReset();
});

describe('ScannerPage', () => {
  it('pairs from the link on the QR code (?code=) and shows the live status', async () => {
    vi.mocked(api.redeemPairingCode).mockResolvedValue(GRANT);
    renderAt(<ScannerPage />, '/scanner?code=xyz789');

    expect(screen.getByLabelText('Pairing code')).toHaveValue('XYZ789');
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    await waitFor(() => expect(fakeSockets.all).toHaveLength(1));
    expect(fakeSockets.latest.url).toMatch(/\/scanner$/);
    await act(async () => {
      fakeSockets.latest.accept();
    });
    await act(async () => {
      fakeSockets.latest.push(
        'state:sync',
        syncPayload(
          scannerView({
            acceptingAnswers: true,
            flow: {
              phase: 'emoji_question',
              paused: false,
              status: 'active',
              storyReplays: 0,
              question: { activity: 'emoji_challenge', index: 0, total: 10, status: 'open' },
            },
          }),
        ),
      );
    });

    expect(await screen.findByTestId('answer-state')).toHaveAttribute('data-answer-state', 'open');
  });

  it('flips to "closed" the moment the teacher closes the answers', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<ScannerPage />, '/scanner');
    await act(async () => {
      fakeSockets.latest.accept();
    });
    await act(async () => {
      fakeSockets.latest.push(
        'state:sync',
        syncPayload(scannerView({ version: 1, acceptingAnswers: true })),
      );
    });
    expect(screen.getByTestId('answer-state')).toHaveAttribute('data-answer-state', 'open');

    await act(async () => {
      fakeSockets.latest.push(
        'state:sync',
        syncPayload(scannerView({ version: 2, acceptingAnswers: false })),
      );
    });
    expect(screen.getByTestId('answer-state')).toHaveAttribute('data-answer-state', 'closed');
  });

  it('goes back to pairing when the teacher ends the game', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<ScannerPage />, '/scanner');
    await act(async () => {
      fakeSockets.latest.accept();
    });
    await act(async () => {
      fakeSockets.latest.push('state:sync', syncPayload(scannerView()));
    });

    await act(async () => {
      fakeSockets.latest.push('session:revoked', { reason: 'session_closed' });
    });

    expect(await screen.findByLabelText('Pairing code')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('This game has ended.');
    expect(authStorage.loadDevice('scanner')).toBeNull();
  });

  it('does not use a display grant', () => {
    authStorage.saveDevice({ ...GRANT, role: 'display', token: 'display-token' });
    renderAt(<ScannerPage />, '/scanner');
    expect(screen.getByLabelText('Pairing code')).toBeInTheDocument();
    expect(fakeSockets.all).toHaveLength(0);
  });
});
