import type { DisplayView } from '@reindeer/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { displayView, flow, questionFlow, scoredTeams, snapshot } from '../../../test/fixtures';
import type { RealtimeSnapshot } from '../../lib/realtime';
import { DisplayScreen } from './DisplayScreen';

// The real scene needs WebGL; this file is about the HUD around it.
vi.mock('../scene3d/SceneHost', () => ({
  SceneHost: ({ phase, paused }: { phase: string; paused: boolean }) => (
    <div data-testid="scene" data-phase={phase} data-paused={String(paused)} />
  ),
}));

function renderScreen(
  options: { view?: DisplayView | null; state?: Partial<RealtimeSnapshot<DisplayView>> } = {},
) {
  const onUnpair = vi.fn();
  const view = options.view === undefined ? displayView() : options.view;
  render(
    <DisplayScreen state={snapshot<DisplayView>({ view, ...options.state })} onUnpair={onUnpair} />,
  );
  return { onUnpair };
}

describe('DisplayScreen', () => {
  it('says it is connecting until the first snapshot arrives', () => {
    renderScreen({ view: null, state: { status: 'connecting' } });
    expect(screen.getByText('Connecting to the game…')).toBeInTheDocument();
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument();
    expect(screen.queryByTestId('team-chip')).not.toBeInTheDocument();
  });

  it('announces the phase in big text and hands it to the 3D scene', () => {
    renderScreen();
    expect(screen.getByTestId('phase-headline')).toHaveTextContent('Christmas Reindeer Race');
    expect(screen.getByTestId('phase-detail')).toHaveTextContent(/teacher will start/i);
    expect(screen.getByTestId('scene')).toHaveAttribute('data-phase', 'lobby');
  });

  it('shows the question and whether answers are open', () => {
    renderScreen({ view: displayView({ flow: questionFlow('open') }) });
    expect(screen.getByTestId('phase-detail')).toHaveTextContent('Question 1 of 10 · Answer now!');
  });

  it('shows all ten teams with names and scores, ordered by team number', () => {
    renderScreen({
      view: displayView({ teams: [...scoredTeams([30, 0, 10, 0, 0, 0, 0, 0, 0, 20])].reverse() }),
    });
    const chips = screen.getAllByTestId('team-chip');
    expect(chips).toHaveLength(10);
    expect(chips[0]).toHaveAccessibleName('Team 1: Rudolph, 30 points');
    expect(chips[9]).toHaveAccessibleName('Team 10: Holly, 20 points');
    expect(within(chips[2]!).getByText('Dancer')).toBeInTheDocument();
  });

  it('hides the Grinch meter outside the boss battle', () => {
    renderScreen();
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
  });

  it('shows the shared boss HP in the boss phases', () => {
    renderScreen({
      view: displayView({
        flow: questionFlow('open', { phase: 'boss_question' }),
        boss: { hp: 70, maxHp: 100 },
      }),
    });
    const meter = screen.getByRole('meter', { name: "Grinch's strength" });
    expect(meter).toHaveAttribute('aria-valuenow', '70');
    expect(meter).toHaveAttribute('aria-valuemax', '100');
    expect(screen.getByText('70 / 100')).toBeInTheDocument();
  });

  it('covers the screen while the game is paused and tells the scene to stop', () => {
    renderScreen({ view: displayView({ flow: flow({ paused: true }) }) });
    expect(screen.getByTestId('pause-overlay')).toHaveTextContent('Game paused');
    expect(screen.getByTestId('scene')).toHaveAttribute('data-paused', 'true');
  });

  it('keeps the last view and says so when the connection is lost', () => {
    renderScreen({ state: { status: 'reconnecting' } });
    expect(screen.getByText('Connection lost — trying to reconnect…')).toBeInTheDocument();
    expect(screen.getAllByTestId('team-chip')).toHaveLength(10);
  });

  it('asks before disconnecting the screen', async () => {
    const { onUnpair } = renderScreen();
    await userEvent.click(screen.getByRole('button', { name: 'Use a different code' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect this screen?' });
    expect(onUnpair).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    expect(onUnpair).toHaveBeenCalledTimes(1);
  });

  it('offers the sound button the browser needs before it will play anything', () => {
    renderScreen();
    expect(screen.getByRole('button', { name: 'Enable sound' })).toBeInTheDocument();
  });
});
