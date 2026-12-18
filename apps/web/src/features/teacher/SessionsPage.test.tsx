import type { SessionSummary } from '@reindeer/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../lib/api';
import { api } from '../../lib/api-client';
import { TeacherAuthContext, type TeacherAuthValue } from './auth-context';
import SessionsPage from './SessionsPage';

vi.mock('../../lib/api-client', () => ({
  api: { listSessions: vi.fn(), createSession: vi.fn(), deleteSession: vi.fn() },
}));

const SESSION: SessionSummary = {
  id: 's1',
  title: 'Class 5/2',
  game: 'christmas',
  status: 'active',
  phase: 'emoji_question',
  paused: false,
  version: 12,
  createdAt: '2026-12-10T08:00:00.000Z',
  updatedAt: '2026-12-10T08:30:00.000Z',
};

function renderPage(isAdmin = false) {
  const logout = vi.fn<TeacherAuthValue['logout']>();
  const value: TeacherAuthValue = {
    auth: {
      token: 'teacher-token',
      expiresAt: '2100-01-01T00:00:00.000Z',
      teacher: { id: 't1', username: 'teacher', displayName: 'Ms. Teacher', isAdmin },
    },
    expired: false,
    login: () => Promise.resolve(),
    logout,
  };
  render(
    <MemoryRouter initialEntries={['/teacher']}>
      <TeacherAuthContext value={value}>
        <Routes>
          <Route path="/teacher" element={<SessionsPage />} />
          <Route path="/teacher/sessions/:id" element={<p data-testid="panel-route">panel</p>} />
        </Routes>
      </TeacherAuthContext>
    </MemoryRouter>,
  );
  return { logout };
}

beforeEach(() => {
  vi.mocked(api.listSessions).mockReset();
  vi.mocked(api.createSession).mockReset();
  vi.mocked(api.deleteSession).mockReset();
});

describe('SessionsPage', () => {
  it('greets the teacher and lists their games with status and place in the lesson', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([SESSION]);
    renderPage();

    expect(screen.getByText('Hello, Ms. Teacher!')).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Your games' });
    expect(within(list).getByText('Class 5/2')).toBeInTheDocument();
    expect(within(list).getByText('Christmas Emoji Challenge · Questions')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/teacher/sessions/s1',
    );
    expect(api.listSessions).toHaveBeenCalledWith('teacher-token');
  });

  it('does not link a teacher who is not an admin to the accounts page', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    renderPage();
    await screen.findByText(/No games yet/);
    expect(screen.queryByRole('link', { name: 'Teacher accounts' })).toBeNull();
  });

  it('shows an admin the way to the teacher accounts page', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    renderPage(true);
    expect(await screen.findByRole('link', { name: 'Teacher accounts' })).toHaveAttribute(
      'href',
      '/teacher/accounts',
    );
  });

  it('says so when there are no games yet', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/No games yet/)).toBeInTheDocument();
  });

  it('offers a retry when the list cannot be loaded', async () => {
    vi.mocked(api.listSessions)
      .mockRejectedValueOnce(new ApiClientError('NETWORK', 'offline'))
      .mockResolvedValueOnce([SESSION]);
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your games.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Class 5/2')).toBeInTheDocument();
  });

  it('signs out when the server says the token is no longer valid', async () => {
    vi.mocked(api.listSessions).mockRejectedValue(
      new ApiClientError('TOKEN_EXPIRED', 'expired', 401),
    );
    const { logout } = renderPage();
    await screen.findByRole('alert');
    expect(logout).toHaveBeenCalledWith('expired');
  });

  it('creates a game and opens its control panel', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    vi.mocked(api.createSession).mockResolvedValue({ ...SESSION, id: 'new-game' });
    renderPage();
    await screen.findByText(/No games yet/);

    const create = screen.getByRole('button', { name: 'Create game' });
    expect(create).toBeDisabled(); // a game needs a name
    await userEvent.type(screen.getByLabelText('Game name'), '  Class 5/2 party  ');
    expect(create).toBeEnabled();
    await userEvent.click(create);

    expect(api.createSession).toHaveBeenCalledWith('teacher-token', 'Class 5/2 party', 'christmas');
    expect(await screen.findByTestId('panel-route')).toBeInTheDocument();
  });

  it('offers both games, Christmas chosen, and creates the one the teacher picks', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    vi.mocked(api.createSession).mockResolvedValue({
      ...SESSION,
      id: 'new-game',
      game: 'new_year',
    });
    renderPage();
    await screen.findByText(/No games yet/);

    const group = screen.getByRole('group', { name: 'Which game?' });
    const christmas = within(group).getByRole('radio', { name: /Christmas Reindeer Race/ });
    const newYear = within(group).getByRole('radio', { name: /New Year Countdown Race/ });
    expect(christmas).toBeChecked();
    expect(newYear).not.toBeChecked();
    expect(screen.getByLabelText('Game name')).toHaveAttribute(
      'placeholder',
      'e.g. Class 5/2 Christmas party',
    );

    await userEvent.click(newYear);
    expect(newYear).toBeChecked();
    // The example name follows the game.
    expect(screen.getByLabelText('Game name')).toHaveAttribute(
      'placeholder',
      'e.g. Class 5/2 New Year party',
    );
    await userEvent.type(screen.getByLabelText('Game name'), 'Class 5/2 countdown{Enter}');

    expect(api.createSession).toHaveBeenCalledWith(
      'teacher-token',
      'Class 5/2 countdown',
      'new_year',
    );
    expect(await screen.findByTestId('panel-route')).toBeInTheDocument();
  });

  it('says to update the game server when it does not know the New Year game yet', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    vi.mocked(api.createSession).mockRejectedValue(
      new ApiClientError('INVALID_PAYLOAD', 'bad request', 400),
    );
    renderPage();
    await screen.findByText(/No games yet/);

    await userEvent.click(screen.getByRole('radio', { name: /New Year Countdown Race/ }));
    await userEvent.type(screen.getByLabelText('Game name'), 'Countdown{Enter}');
    expect(await screen.findByText(/does not know this game yet/)).toBeInTheDocument();
    expect(screen.getByLabelText('Game name')).toBeEnabled();
  });

  it("marks each game in the list with the game it plays, in that game's words", async () => {
    vi.mocked(api.listSessions).mockResolvedValue([
      SESSION,
      { ...SESSION, id: 's9', title: 'Class 6/2', game: 'new_year', phase: 'boss_question' },
    ]);
    renderPage();
    const list = await screen.findByRole('list', { name: 'Your games' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Christmas')).toBeInTheDocument();
    expect(within(items[1]!).getByText('New Year')).toBeInTheDocument();
    expect(within(items[1]!).getByText('Battle of the Countdown · Questions')).toBeInTheDocument();
  });

  it('shows why a game could not be created and keeps the form usable', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    vi.mocked(api.createSession).mockRejectedValue(
      new ApiClientError('RATE_LIMITED', 'slow down', 429),
    );
    renderPage();
    await screen.findByText(/No games yet/);

    await userEvent.type(screen.getByLabelText('Game name'), 'Party{Enter}');
    expect(await screen.findByText(/Too many requests/)).toBeInTheDocument();
    expect(screen.getByLabelText('Game name')).toBeEnabled();
  });

  it('signs out on request', async () => {
    vi.mocked(api.listSessions).mockResolvedValue([]);
    const { logout } = renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(logout).toHaveBeenCalledWith();
  });

  describe('deleting a game', () => {
    const ENDED: SessionSummary = { ...SESSION, id: 's2', title: 'Class 6/1', status: 'finished' };

    it('offers Delete only on games that have ended', async () => {
      vi.mocked(api.listSessions).mockResolvedValue([
        SESSION,
        ENDED,
        { ...ENDED, id: 's3', title: 'Class 4/3', status: 'aborted' },
      ]);
      renderPage();
      await screen.findByText('Class 5/2');

      expect(screen.queryByRole('button', { name: 'Delete the game Class 5/2' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Delete the game Class 6/1' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete the game Class 4/3' })).toBeInTheDocument();
    });

    it('asks first, and Cancel keeps the game', async () => {
      vi.mocked(api.listSessions).mockResolvedValue([ENDED]);
      renderPage();
      await userEvent.click(
        await screen.findByRole('button', { name: 'Delete the game Class 6/1' }),
      );

      expect(screen.getByText(/cannot be brought back/)).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByText(/cannot be brought back/)).toBeNull();
      expect(screen.getByText('Class 6/1')).toBeInTheDocument();
      expect(api.deleteSession).not.toHaveBeenCalled();
    });

    it('deletes the game for good once confirmed and drops it from the list', async () => {
      vi.mocked(api.listSessions).mockResolvedValue([SESSION, ENDED]);
      vi.mocked(api.deleteSession).mockResolvedValue();
      renderPage();
      await userEvent.click(
        await screen.findByRole('button', { name: 'Delete the game Class 6/1' }),
      );
      await userEvent.click(screen.getByRole('button', { name: 'Delete for good' }));

      expect(api.deleteSession).toHaveBeenCalledWith('teacher-token', 's2');
      await waitFor(() => expect(screen.queryByText('Class 6/1')).toBeNull());
      expect(screen.getByText('Class 5/2')).toBeInTheDocument();
    });

    it('says why a game could not be deleted and keeps it', async () => {
      vi.mocked(api.listSessions).mockResolvedValue([ENDED]);
      vi.mocked(api.deleteSession).mockRejectedValue(new ApiClientError('NETWORK', 'offline'));
      renderPage();
      await userEvent.click(
        await screen.findByRole('button', { name: 'Delete the game Class 6/1' }),
      );
      await userEvent.click(screen.getByRole('button', { name: 'Delete for good' }));

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.getByText('Class 6/1')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete for good' })).toBeEnabled();
    });
  });
});
