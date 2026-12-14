import type { ScannerCommand, ScannerView } from '@reindeer/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scannerView, snapshot } from '../../../test/fixtures';
import type { CommandResult, RealtimeSnapshot } from '../../lib/realtime';
import { ScannerScreen } from './ScannerScreen';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T08:00:00.000Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function renderScreen(
  view: ScannerView,
  options: {
    send?: (command: ScannerCommand) => Promise<CommandResult>;
    state?: Partial<RealtimeSnapshot<ScannerView>>;
  } = {},
) {
  const send = vi.fn(
    options.send ?? (async () => ({ ok: true, version: view.version + 1 }) as const),
  );
  render(
    <ScannerScreen
      state={snapshot<ScannerView>({ view, lastSyncAt: Date.now(), ...options.state })}
      onUnpair={vi.fn()}
      sendCommand={send}
    />,
  );
  return { send };
}

const lobby = scannerView({
  version: 7,
  nextStep: 'start_game',
  controls: ['advance', 'end_session'],
});

describe('the lesson controls on the phone', () => {
  it("shows the dashboard's Next step and sends it with the version the phone sees", async () => {
    const { send } = renderScreen(lobby);
    await userEvent.click(screen.getByRole('button', { name: 'Start the game' }));
    expect(send).toHaveBeenCalledWith({ type: 'advance', expectedVersion: 7 });
  });

  it('asks before ending the game, then sends End game', async () => {
    const { send } = renderScreen(lobby);
    await userEvent.click(screen.getByRole('button', { name: 'End game' }));
    expect(send).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'End game' }));
    expect(send).toHaveBeenCalledWith({ type: 'end_session', expectedVersion: 7 });
  });

  it('says why when the server refuses (someone else pressed first)', async () => {
    renderScreen(lobby, {
      send: async () => ({ ok: false, error: { code: 'STALE_STATE', message: 'stale' } }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Start the game' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('cannot be pressed while the phone is offline', () => {
    renderScreen(lobby, { state: { status: 'reconnecting' } });
    expect(screen.getByRole('button', { name: 'Start the game' })).toBeDisabled();
  });

  it('shows nothing the server does not allow, and nothing at all with no controls', () => {
    renderScreen(scannerView({ nextStep: null, controls: ['end_session'] }));
    expect(screen.queryByTestId('scanner-next-step')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End game' })).toBeInTheDocument();
  });

  it('is absent when the server sends no controls (an older server)', () => {
    renderScreen(scannerView());
    expect(screen.queryByTestId('scanner-controls')).not.toBeInTheDocument();
  });
});
