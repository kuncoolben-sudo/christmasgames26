import type { ScannerView } from '@reindeer/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flow, questionFlow, scannerView, snapshot } from '../../../test/fixtures';
import type { RealtimeSnapshot } from '../../lib/realtime';
import { ScannerScreen } from './ScannerScreen';

// "Last update N s ago" is computed from the wall clock (rounded against a clock floored to whole seconds), so the
// text would depend on when in the second the test happens to run. Pin `Date`; timers stay real for user-event.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T08:00:00.000Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function renderScreen(
  options: { view?: ScannerView | null; state?: Partial<RealtimeSnapshot<ScannerView>> } = {},
) {
  const onUnpair = vi.fn();
  const view = options.view === undefined ? scannerView() : options.view;
  render(
    <ScannerScreen
      state={snapshot<ScannerView>({ view, lastSyncAt: Date.now() - 5_000, ...options.state })}
      onUnpair={onUnpair}
    />,
  );
  return { onUnpair };
}

describe('ScannerScreen', () => {
  it('waits for the first snapshot', () => {
    renderScreen({ view: null, state: { status: 'connecting', lastSyncAt: null } });
    expect(screen.getByText('Connecting to the game…')).toBeInTheDocument();
    expect(screen.queryByTestId('answer-state')).not.toBeInTheDocument();
  });

  it.each([
    ['closed', { acceptingAnswers: false, flow: flow() }, 'Answers are closed'],
    ['open', { acceptingAnswers: true, flow: questionFlow('open') }, 'Answers are open'],
    [
      'paused',
      { acceptingAnswers: true, flow: questionFlow('open', { paused: true }) },
      'Game paused',
    ],
  ] as const)('says "%s" in words, with an icon, not by colour alone', (state, overrides, text) => {
    renderScreen({ view: scannerView(overrides) });
    const box = screen.getByTestId('answer-state');
    expect(box).toHaveAttribute('data-answer-state', state);
    expect(box).toHaveTextContent(text);
    expect(box.querySelector('svg')).not.toBeNull();
  });

  it('shows the game, the phase and the live status', () => {
    renderScreen({ view: scannerView({ flow: questionFlow('open'), acceptingAnswers: true }) });
    expect(screen.getByText('Game: Class 5/2 Christmas party')).toBeInTheDocument();
    expect(screen.getByTestId('scanner-phase')).toHaveTextContent('Christmas Emoji Challenge');
    expect(screen.getByText(/Live · 12 ms/)).toBeInTheDocument();
    expect(screen.getByText(/Last update 5 s ago/)).toBeInTheDocument();
  });

  it('offers the camera, and does not ask for it before it is tapped', () => {
    renderScreen();
    expect(screen.getByRole('heading', { name: 'Card scanner' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start camera' })).toBeEnabled();
    expect(screen.getByText(/Nothing is recorded or uploaded/)).toBeInTheDocument();
  });

  it('lists the ten teams', () => {
    renderScreen();
    const card = screen
      .getByRole('heading', { name: 'Teams' })
      .closest('section, div')?.parentElement;
    expect(within(card ?? document.body).getAllByRole('listitem')).toHaveLength(10);
  });

  it('warns while reconnecting but keeps the last status', () => {
    renderScreen({ state: { status: 'reconnecting' } });
    expect(screen.getByText('Connection lost — trying to reconnect…')).toBeInTheDocument();
    expect(screen.getByTestId('answer-state')).toBeInTheDocument();
    expect(screen.queryByText(/Last update/)).not.toBeInTheDocument();
  });

  it('asks before disconnecting the phone', async () => {
    const { onUnpair } = renderScreen();
    await userEvent.click(screen.getByRole('button', { name: 'Use a different code' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect this phone?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    expect(onUnpair).toHaveBeenCalledTimes(1);
  });
});
