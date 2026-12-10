import type { SessionSummary } from '@reindeer/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../lib/api';
import { api } from '../../lib/api-client';
import { TeacherAuthContext, type TeacherAuthValue } from './auth-context';
import SessionsPage from './SessionsPage';

vi.mock('../../lib/api-client', () => ({ api: { listSessions: vi.fn(), createSession: vi.fn() } }));

const SESSION: SessionSummary = {
  id: 's1',
  title: 'Class 5/2',
  status: 'active',
  phase: 'emoji_question',
  paused: false,
  version: 12,
  createdAt: '2026-12-10T08:00:00.000Z',
  updatedAt: '2026-12-10T08:30:00.000Z',
};

function renderPage() {
  const logout = vi.fn<TeacherAuthValue['logout']>();
  const value: TeacherAuthValue = {
    auth: {
      token: 'teacher-token',
      expiresAt: '2100-01-01T00:00:00.000Z',
      teacher: { id: 't1', username: 'teacher', displayName: 'Ms. Teacher' },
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

    expect(api.createSession).toHaveBeenCalledWith('teacher-token', 'Class 5/2 party');
    expect(await screen.findByTestId('panel-route')).toBeInTheDocument();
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
});
