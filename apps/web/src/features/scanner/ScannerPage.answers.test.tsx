import type { RedeemResponse } from '@reindeer/shared';
import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { questionFlow, scannerView, syncPayload } from '../../../test/fixtures';
import { renderAt } from '../../../test/render';
import { fakeSockets } from '../../../test/socket-mock';
import { authStorage } from '../../lib/storage';
import type { CameraPanelProps } from './CameraPanel';
import ScannerPage from './ScannerPage';

vi.mock('socket.io-client', async () => ({
  io: (await import('../../../test/socket-mock')).fakeIo,
}));
vi.mock('../../lib/api-client', () => ({ api: { redeemPairingCode: vi.fn() } }));

// The camera has its own tests; here only the road from the phone's reader to the game server is followed.
const captured: { props: CameraPanelProps | null } = { props: null };
vi.mock('./CameraPanel', () => ({
  CameraPanel: (props: CameraPanelProps) => {
    captured.props = props;
    return null;
  },
}));

const GRANT: RedeemResponse = {
  token: 'scanner-token',
  role: 'scanner',
  sessionId: 's1',
  expiresAt: '2100-01-01T00:00:00.000Z',
};

beforeEach(() => {
  fakeSockets.reset();
  captured.props = null;
});

describe('ScannerPage: sending an answer', () => {
  it('hands the camera a way to send answers over the game connection, and returns the verdict', async () => {
    authStorage.saveDevice(GRANT);
    renderAt(<ScannerPage />, '/scanner');
    await act(async () => {
      fakeSockets.latest.accept();
    });
    await act(async () => {
      fakeSockets.latest.push(
        'state:sync',
        syncPayload(scannerView({ flow: questionFlow('open'), acceptingAnswers: true })),
      );
    });
    await waitFor(() => expect(captured.props?.answering).toBeDefined());

    const submit = captured.props?.answering?.submit;
    if (!submit) throw new Error('the camera was given no way to send answers');
    const verdict = submit({ payload: 'RR1-T07-Q', option: 'C' });

    const sent = fakeSockets.latest.lastEmit('scan:submit');
    expect(sent.args).toEqual([{ payload: 'RR1-T07-Q', option: 'C' }]);
    const team = { teamNo: 7, name: 'Cupid', emoji: '💘', color: '#4361ee' };
    await act(async () => {
      fakeSockets.latest.answer('scan:submit', { ok: true, team, option: 'C' });
    });
    await expect(verdict).resolves.toEqual({ ok: true, team, option: 'C' });
  });
});
