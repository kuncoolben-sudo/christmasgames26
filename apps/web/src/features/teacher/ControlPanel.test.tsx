import type { TeacherView } from '@reindeer/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { flow, questionFlow, snapshot, teacherQuestion, teacherView } from '../../../test/fixtures';
import { renderAt } from '../../../test/render';
import type { CommandResult, RealtimeSnapshot } from '../../lib/realtime';
import { ControlPanel } from './ControlPanel';

vi.mock('../../lib/api-client', () => ({
  api: { issuePairingCode: vi.fn(), revokeDevices: vi.fn() },
}));

type SendCommand = (command: unknown) => Promise<CommandResult>;

function renderPanel(
  options: {
    view?: TeacherView | null;
    state?: Partial<RealtimeSnapshot<TeacherView>>;
    send?: SendCommand;
  } = {},
) {
  const sendCommand = vi.fn<SendCommand>(
    options.send ?? (() => Promise.resolve({ ok: true, version: 99 })),
  );
  const reconnectNow = vi.fn();
  const onSignOut = vi.fn();
  const view = options.view === undefined ? teacherView({ version: 4 }) : options.view;
  renderAt(
    <ControlPanel
      client={{ sendCommand, reconnectNow }}
      state={snapshot<TeacherView>({
        view,
        presence: { display: 1, scanner: 1, teacher: 1 },
        ...options.state,
      })}
      sessionId="s1"
      token="teacher-token"
      onSignedOut={() => undefined}
      onSignOut={onSignOut}
    />,
    '/teacher/sessions/s1',
  );
  return { sendCommand, reconnectNow, onSignOut };
}

describe('the next step', () => {
  it('shows the game, where the lesson is and the step the server chose', () => {
    renderPanel();
    expect(screen.getByTestId('session-title')).toHaveTextContent('Class 5/2 Christmas party');
    expect(screen.getByTestId('current-phase')).toHaveTextContent('Lobby');
    expect(screen.getByTestId('next-step')).toHaveTextContent('Start the game');
  });

  it('sends advance with the version the teacher is looking at', async () => {
    const { sendCommand } = renderPanel({ view: teacherView({ version: 4 }) });
    await userEvent.click(screen.getByTestId('next-step'));
    expect(sendCommand).toHaveBeenCalledWith({ type: 'advance', expectedVersion: 4 });
  });

  it('cannot be double-clicked: one command per click until the server has answered', async () => {
    let answer: (result: CommandResult) => void = () => undefined;
    const { sendCommand } = renderPanel({
      send: () =>
        new Promise<CommandResult>((resolve) => {
          answer = resolve;
        }),
    });
    const button = screen.getByTestId('next-step');
    await userEvent.dblClick(button);
    expect(sendCommand).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Working…');

    answer({ ok: true, version: 5 });
    expect(await screen.findByText('Start the game')).toBeInTheDocument();
  });

  it('explains a rejected command in plain words', async () => {
    renderPanel({
      send: () =>
        Promise.resolve({ ok: false, error: { code: 'STALE_STATE', message: 'old version' } }),
    });
    await userEvent.click(screen.getByTestId('next-step'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/out of date|changed|refresh/i);
  });

  it('explains an offline or timed-out command too', async () => {
    renderPanel({
      send: () => Promise.resolve({ ok: false, error: { code: 'TIMEOUT', message: 'slow' } }),
    });
    await userEvent.click(screen.getByTestId('next-step'));
    expect(await screen.findByRole('alert')).toHaveTextContent('took too long');
  });

  it('shows the question and the state of its answers', () => {
    renderPanel({
      view: teacherView({ flow: questionFlow('open'), nextStep: 'close_question' }),
    });
    expect(screen.getByText(/Question 1 of 10 · Answer now!/)).toBeInTheDocument();
    expect(screen.getByTestId('next-step')).toHaveTextContent('Close answers');
  });

  it('while paused: no next step, a clear reason, and Resume instead of Pause', async () => {
    const { sendCommand } = renderPanel({
      view: teacherView({
        version: 7,
        flow: flow({ paused: true }),
        allowedCommands: ['resume', 'rename_team', 'end_session'],
        nextStep: 'start_game',
      }),
    });
    expect(screen.getByTestId('next-step')).toBeDisabled();
    expect(screen.getByText('The game is paused. Resume it to continue.')).toBeInTheDocument();
    expect(screen.getByText('Paused')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause game' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Resume game' }));
    expect(sendCommand).toHaveBeenCalledWith({ type: 'resume', expectedVersion: 7 });
  });

  it('pauses with the current version', async () => {
    const { sendCommand } = renderPanel({ view: teacherView({ version: 9 }) });
    await userEvent.click(screen.getByRole('button', { name: 'Pause game' }));
    expect(sendCommand).toHaveBeenCalledWith({ type: 'pause', expectedVersion: 9 });
  });

  it('shows only the commands the server allows', () => {
    renderPanel({ view: teacherView({ allowedCommands: ['end_session'] }) });
    expect(screen.queryByRole('button', { name: 'Pause game' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resume game' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End game' })).toBeInTheDocument();
  });

  it('offers Replay story in a film and sends replay_story with the version', async () => {
    const { sendCommand } = renderPanel({
      view: teacherView({
        version: 12,
        flow: flow({ phase: 'intro' }),
        allowedCommands: ['advance', 'pause', 'replay_story', 'rename_team', 'end_session'],
      }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Replay story' }));
    expect(sendCommand).toHaveBeenCalledWith({ type: 'replay_story', expectedVersion: 12 });
  });

  it('does not offer Replay story where the server does not allow it', () => {
    renderPanel({ view: teacherView({ allowedCommands: ['advance', 'pause', 'end_session'] }) });
    expect(screen.queryByRole('button', { name: 'Replay story' })).not.toBeInTheDocument();
  });

  it('a finished game has nothing left to do', () => {
    renderPanel({
      view: teacherView({
        flow: flow({ phase: 'finished', status: 'finished' }),
        allowedCommands: [],
        nextStep: null,
      }),
    });
    expect(screen.getByText('The game is finished.')).toBeInTheDocument();
    expect(screen.queryByTestId('next-step')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Show pairing code' })[0]).toBeDisabled();
    expect(screen.getAllByRole('button', { name: /Rename/ })[0]).toBeDisabled();
  });
});

describe('ending the game', () => {
  it('asks first, then sends end_session with the version', async () => {
    const { sendCommand } = renderPanel({ view: teacherView({ version: 6 }) });
    await userEvent.click(screen.getByRole('button', { name: 'End game' }));

    const dialog = screen.getByRole('dialog', { name: 'End the game for everyone?' });
    expect(sendCommand).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'End game' }));
    expect(sendCommand).toHaveBeenCalledWith({ type: 'end_session', expectedVersion: 6 });
  });

  it('changes nothing when the teacher backs out', async () => {
    const { sendCommand } = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'End game' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );
    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('teams', () => {
  it('lists all ten teams in order with card, score and correct answers', () => {
    renderPanel({
      view: teacherView({
        teams: teacherView().teams.map((t, i) => ({ ...t, score: i * 10, correctCount: i })),
      }),
    });
    const rows = screen.getAllByTestId('team-row');
    expect(rows).toHaveLength(10);
    expect(within(rows[0]!).getByText('Rudolph')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('T01')).toBeInTheDocument();
    expect(within(rows[9]!).getByText('Holly')).toBeInTheDocument();
    expect(within(rows[9]!).getByText('90')).toBeInTheDocument();
  });

  it('renames a team (validated, trimmed) and closes the editor when the server accepts', async () => {
    const { sendCommand } = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Rename: Rudolph' }));
    const input = screen.getByLabelText('New name for team 1');
    expect(input).toHaveValue('Rudolph');

    await userEvent.clear(input);
    await userEvent.type(input, '  Star Team ');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(sendCommand).toHaveBeenCalledWith({
      type: 'rename_team',
      teamId: 'team-1',
      name: 'Star Team',
    });
    expect(screen.queryByLabelText('New name for team 1')).not.toBeInTheDocument();
  });

  it('refuses an invalid name without bothering the server', async () => {
    const { sendCommand } = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Rename: Rudolph' }));
    const input = screen.getByLabelText('New name for team 1');
    await userEvent.clear(input);
    await userEvent.type(input, '<b>{Enter}');

    expect(sendCommand).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Use 1 to 24 characters');
  });

  it('keeps the editor open and shows the reason when the server refuses', async () => {
    renderPanel({
      send: () => Promise.resolve({ ok: false, error: { code: 'GAME_PAUSED', message: 'paused' } }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Rename: Rudolph' }));
    await userEvent.type(screen.getByLabelText('New name for team 1'), 'X{Enter}');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('New name for team 1')).toBeInTheDocument();
  });

  it('cancels with Escape', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Rename: Rudolph' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByLabelText('New name for team 1')).not.toBeInTheDocument();
  });
});

describe('status and activity', () => {
  it('reports connection, saving and both devices in words', () => {
    renderPanel({ state: { presence: { display: 1, scanner: 0, teacher: 1 } } });
    expect(screen.getByText(/Live · 12 ms/)).toBeInTheDocument();
    expect(screen.getByText('Progress saved')).toBeInTheDocument();
    expect(screen.getByText('Main screen: Connected')).toBeInTheDocument();
    expect(screen.getByText('Scanner phone: Not connected')).toBeInTheDocument();
  });

  it('warns when saving is delayed', () => {
    renderPanel({ view: teacherView({ persistence: 'degraded' }) });
    expect(screen.getByText('Saving is delayed')).toBeInTheDocument();
  });

  it('lists recent events, newest first', () => {
    renderPanel({
      view: teacherView({
        recentEvents: [
          {
            id: 1,
            version: 1,
            at: '2026-12-10T08:00:00.000Z',
            type: 'session_created',
            actorRole: 'teacher',
            data: {},
          },
          {
            id: 2,
            version: 2,
            at: '2026-12-10T08:01:00.000Z',
            type: 'game_started',
            actorRole: 'teacher',
            data: {},
          },
        ],
      }),
    });
    const rows = screen.getAllByTestId('event-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Game started');
    expect(rows[1]).toHaveTextContent('Game created');
  });

  it('says so when nothing has happened yet', () => {
    renderPanel();
    expect(screen.getByText('Nothing has happened yet.')).toBeInTheDocument();
  });
});

function questionView(overrides: Partial<TeacherView> = {}): TeacherView {
  return teacherView({
    version: 12,
    flow: questionFlow('open'),
    nextStep: 'close_question',
    allowedCommands: ['advance', 'pause', 'rename_team', 'reopen_answer', 'manual_answer'],
    // The key is B: teams 1 and 3 got it right, team 2 did not, the others have not answered.
    activeQuestion: teacherQuestion({ 1: 'B', 2: 'A', 3: 'B' }),
    ...overrides,
  });
}

describe('the question on screen', () => {
  it('has no answers panel while no question is on the projector', () => {
    renderPanel();
    expect(screen.queryByTestId('question-panel')).not.toBeInTheDocument();
  });

  it('shows the question, its key and what each team answered', () => {
    renderPanel({ view: questionView() });
    const panel = screen.getByTestId('question-panel');
    expect(within(panel).getByTestId('question-key')).toHaveTextContent('Correct answer: B');
    expect(within(panel).getByTestId('answers-progress')).toHaveTextContent(
      '3 of 10 teams have answered',
    );
    expect(within(panel).getByTestId('answer-status-2')).toHaveTextContent('Wrong');
  });

  it('reopens a team after the teacher confirms: one command, no version needed', async () => {
    const { sendCommand } = renderPanel({ view: questionView() });
    await userEvent.click(screen.getByRole('button', { name: 'Let team 2 Dasher answer again' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Reopen answer' }),
    );
    expect(sendCommand).toHaveBeenCalledTimes(1);
    expect(sendCommand).toHaveBeenCalledWith({ type: 'reopen_answer', teamId: 'team-2' });
  });

  it('enters an answer for a team that could not be scanned', async () => {
    const { sendCommand } = renderPanel({ view: questionView() });
    await userEvent.click(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Letter C: Candle' }));
    expect(sendCommand).toHaveBeenCalledTimes(1);
    expect(sendCommand).toHaveBeenCalledWith({
      type: 'manual_answer',
      teamId: 'team-4',
      option: 'C',
    });
  });

  it("shows the server's refusal in words", async () => {
    renderPanel({
      view: questionView(),
      send: () =>
        Promise.resolve({
          ok: false,
          error: { code: 'QUESTION_NOT_OPEN', message: 'closed' },
        }),
    });
    await userEvent.click(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Letter A: Gift' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That could not be saved. Answers are not open for this question.',
    );
  });

  it('cannot change an answer while the game is paused', () => {
    renderPanel({
      view: questionView({
        flow: questionFlow('open', { paused: true }),
        allowedCommands: ['resume', 'rename_team', 'end_session'],
      }),
    });
    expect(screen.getByRole('button', { name: 'Let team 1 Rudolph answer again' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    ).toBeDisabled();
  });

  it('cannot change an answer while the connection is down, but still shows the answers', () => {
    renderPanel({ view: questionView(), state: { status: 'reconnecting' } });
    expect(screen.getByRole('button', { name: 'Let team 1 Rudolph answer again' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Enter an answer for team 4 Prancer' }),
    ).toBeDisabled();
    expect(screen.getByTestId('answer-status-1')).toHaveTextContent('Correct');
  });
});

describe('connection trouble', () => {
  it('keeps the last view, disables commands and offers a retry while reconnecting', async () => {
    const { reconnectNow } = renderPanel({ state: { status: 'reconnecting' } });
    expect(screen.getByTestId('session-title')).toBeInTheDocument();
    expect(screen.getByTestId('next-step')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'End game' })).toBeDisabled();
    expect(screen.getAllByRole('button', { name: /Rename/ })[0]).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reconnectNow).toHaveBeenCalled();
  });

  it('shows a spinner before the first snapshot, with a retry once connecting failed', async () => {
    const { reconnectNow } = renderPanel({
      view: null,
      state: { status: 'connecting', attempt: 2 },
    });
    expect(screen.getByText('Connecting to the game…')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reconnectNow).toHaveBeenCalled();
  });

  it('does not offer a retry on the very first attempt', () => {
    renderPanel({ view: null, state: { status: 'connecting', attempt: 0 } });
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});

describe('navigation', () => {
  it('goes back to the games list and signs out', async () => {
    const { onSignOut } = renderPanel();
    expect(screen.getByRole('link', { name: 'All games' })).toHaveAttribute('href', '/teacher');
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
  });
});
