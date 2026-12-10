import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../lib/api';
import { api } from '../../../lib/api-client';
import { DevicesPanel } from './DevicesPanel';

vi.mock('../../../lib/api-client', () => ({
  api: { issuePairingCode: vi.fn(), revokeDevices: vi.fn() },
}));
vi.mock('qrcode', () => ({
  toDataURL: vi.fn(() => Promise.resolve('data:image/png;base64,AAAA')),
}));

function inMinutes(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function renderPanel(overrides: Partial<Parameters<typeof DevicesPanel>[0]> = {}) {
  const onSignedOut = vi.fn();
  render(
    <DevicesPanel
      sessionId="s1"
      token="teacher-token"
      sessionActive
      presence={{ display: 1, scanner: 0, teacher: 1 }}
      clockOffsetMs={0}
      onSignedOut={onSignedOut}
      {...overrides}
    />,
  );
  return { onSignedOut };
}

function card(name: string): HTMLElement {
  const heading = screen.getByRole('heading', { name });
  const element = heading.closest('div')?.parentElement;
  if (!element) throw new Error(`No card for ${name}`);
  return element;
}

beforeEach(() => {
  vi.mocked(api.issuePairingCode).mockReset();
  vi.mocked(api.revokeDevices).mockReset();
});

describe('DevicesPanel', () => {
  it('shows how many devices of each kind are connected', () => {
    renderPanel();
    expect(within(card('Main screen')).getByText('1 connected')).toBeInTheDocument();
    expect(within(card('Scanner phone')).getByText('Not connected')).toBeInTheDocument();
  });

  it('issues a pairing code with a QR code, a link and a countdown', async () => {
    vi.mocked(api.issuePairingCode).mockResolvedValue({
      code: 'ABC234',
      role: 'display',
      expiresAt: inMinutes(5),
    });
    renderPanel();
    await userEvent.click(
      within(card('Main screen')).getByRole('button', { name: 'Show pairing code' }),
    );

    expect(api.issuePairingCode).toHaveBeenCalledWith('teacher-token', 's1', 'display');
    const code = await screen.findByTestId('pairing-code-display');
    expect(code).toHaveTextContent('ABC234');
    expect(screen.getByText(/Valid for [45]:\d\d/)).toBeInTheDocument();
    expect(screen.getByText(`${window.location.origin}/display?code=ABC234`)).toBeInTheDocument();
    expect(
      await screen.findByRole('img', { name: /QR code that opens the Main screen page/ }),
    ).toBeInTheDocument();
    expect(
      within(card('Main screen')).getByRole('button', { name: 'New code' }),
    ).toBeInTheDocument();
  });

  it('asks the server for the right role on the scanner card', async () => {
    vi.mocked(api.issuePairingCode).mockResolvedValue({
      code: 'XYZ789',
      role: 'scanner',
      expiresAt: inMinutes(5),
    });
    renderPanel();
    await userEvent.click(
      within(card('Scanner phone')).getByRole('button', { name: 'Show pairing code' }),
    );
    expect(api.issuePairingCode).toHaveBeenCalledWith('teacher-token', 's1', 'scanner');
    expect(await screen.findByTestId('pairing-code-scanner')).toHaveTextContent('XYZ789');
  });

  it('replaces a code that has expired by a notice', async () => {
    vi.mocked(api.issuePairingCode).mockResolvedValue({
      code: 'ABC234',
      role: 'display',
      expiresAt: new Date(Date.now() - 1_000).toISOString(),
    });
    renderPanel();
    await userEvent.click(
      within(card('Main screen')).getByRole('button', { name: 'Show pairing code' }),
    );
    expect(await screen.findByText(/This code expired/)).toBeInTheDocument();
    expect(screen.queryByTestId('pairing-code-display')).not.toBeInTheDocument();
  });

  it('follows the server clock rather than the laptop clock for the countdown', async () => {
    vi.mocked(api.issuePairingCode).mockResolvedValue({
      code: 'ABC234',
      role: 'display',
      expiresAt: inMinutes(5),
    });
    // The server is 4 minutes ahead of this computer: only about one minute is left.
    renderPanel({ clockOffsetMs: 4 * 60_000 });
    await userEvent.click(
      within(card('Main screen')).getByRole('button', { name: 'Show pairing code' }),
    );
    expect(await screen.findByText(/Valid for 1:0\d|Valid for 0:5\d/)).toBeInTheDocument();
  });

  it('cannot issue codes once the game is over', () => {
    renderPanel({ sessionActive: false });
    for (const button of screen.getAllByRole('button', { name: 'Show pairing code' })) {
      expect(button).toBeDisabled();
    }
  });

  it('explains a failure and signs out when the token is no longer valid', async () => {
    vi.mocked(api.issuePairingCode).mockRejectedValue(
      new ApiClientError('TOKEN_EXPIRED', 'expired', 401),
    );
    const { onSignedOut } = renderPanel();
    await userEvent.click(
      within(card('Main screen')).getByRole('button', { name: 'Show pairing code' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Your session expired');
    expect(onSignedOut).toHaveBeenCalled();
  });

  it('copies the pairing link', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    vi.mocked(api.issuePairingCode).mockResolvedValue({
      code: 'ABC234',
      role: 'display',
      expiresAt: inMinutes(5),
    });
    renderPanel();
    await userEvent.click(
      within(card('Main screen')).getByRole('button', { name: 'Show pairing code' }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Copy' }));

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/display?code=ABC234`);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('disconnects every device after a confirmation and voids the codes on screen', async () => {
    vi.mocked(api.issuePairingCode).mockResolvedValue({
      code: 'ABC234',
      role: 'display',
      expiresAt: inMinutes(5),
    });
    vi.mocked(api.revokeDevices).mockResolvedValue({ deviceEpoch: 1 });
    renderPanel();
    await userEvent.click(
      within(card('Main screen')).getByRole('button', { name: 'Show pairing code' }),
    );
    await screen.findByTestId('pairing-code-display');

    await userEvent.click(screen.getByRole('button', { name: 'Disconnect all devices' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect every screen and phone?' });
    expect(api.revokeDevices).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Disconnect all' }));

    expect(api.revokeDevices).toHaveBeenCalledWith('teacher-token', 's1');
    expect(await screen.findByText('All devices were disconnected.')).toBeInTheDocument();
    expect(screen.queryByTestId('pairing-code-display')).not.toBeInTheDocument();
  });

  it('does nothing when the confirmation is cancelled', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect all devices' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(api.revokeDevices).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
