import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderAt } from '../../../test/render';
import { ApiClientError } from '../../lib/api';
import { PairGate } from './PairGate';

function renderGate(
  options: {
    role?: 'display' | 'scanner';
    notice?: Parameters<typeof PairGate>[0]['notice'];
    onRedeem?: (code: string) => Promise<void>;
    path?: string;
  } = {},
) {
  const onRedeem = options.onRedeem ?? vi.fn(() => Promise.resolve());
  renderAt(
    <PairGate
      role={options.role ?? 'display'}
      notice={options.notice ?? null}
      onRedeem={onRedeem}
    />,
    options.path ?? '/display',
  );
  return { onRedeem };
}

describe('PairGate', () => {
  it('names the device being connected', () => {
    renderGate({ role: 'scanner' });
    expect(screen.getByRole('heading', { name: 'Connect the scanner phone' })).toBeInTheDocument();
  });

  it('prefills the code from ?code= (normalised) without submitting it', () => {
    const { onRedeem } = renderGate({ path: '/display?code=abc-234' });
    expect(screen.getByLabelText('Pairing code')).toHaveValue('ABC234');
    expect(onRedeem).not.toHaveBeenCalled();
  });

  it('removes the single-use code from the address bar', () => {
    window.history.replaceState({}, '', '/display?code=ABC234');
    renderGate({ path: '/display?code=ABC234' });
    expect(window.location.search).toBe('');
    window.history.replaceState({}, '', '/');
  });

  it('refuses a code that is too short and says why', async () => {
    const { onRedeem } = renderGate();
    await userEvent.type(screen.getByLabelText('Pairing code'), 'ABC');
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Codes have 6 letters or numbers.');
    expect(onRedeem).not.toHaveBeenCalled();
  });

  it('submits the normalised code and shows the busy state', async () => {
    let finish: () => void = () => undefined;
    const onRedeem = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    renderGate({ onRedeem });
    await userEvent.type(screen.getByLabelText('Pairing code'), 'abc234{Enter}');

    expect(onRedeem).toHaveBeenCalledWith('ABC234');
    expect(screen.getByRole('button', { name: 'Connecting…' })).toBeDisabled();
    expect(screen.getByLabelText('Pairing code')).toBeDisabled();
    finish();
  });

  it('explains a rejected code and lets the user try again', async () => {
    const onRedeem = vi.fn(() =>
      Promise.reject(new ApiClientError('PAIRING_INVALID', 'Unknown or expired code', 400)),
    );
    renderGate({ onRedeem });
    await userEvent.type(screen.getByLabelText('Pairing code'), 'ABC234');
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That code is wrong or has expired.',
    );
    await waitFor(() => expect(screen.getByLabelText('Pairing code')).toBeEnabled());
    expect(screen.getByLabelText('Pairing code')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a generic message for an unexpected failure', async () => {
    renderGate({ onRedeem: () => Promise.reject(new Error('surprise')) });
    await userEvent.type(screen.getByLabelText('Pairing code'), 'ABC234');
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('explains why the device is back here after being disconnected', () => {
    renderGate({ notice: 'DEVICE_REVOKED' });
    expect(screen.getByRole('status')).toHaveTextContent('The teacher disconnected this device');
  });
});
