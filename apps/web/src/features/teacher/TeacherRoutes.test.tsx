import type { SessionSummary } from '@reindeer/shared';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flow, syncPayload, teacherView } from '../../../test/fixtures';
import { renderAt } from '../../../test/render';
import { fakeSockets } from '../../../test/socket-mock';
import { api } from '../../lib/api-client';
import { authStorage } from '../../lib/storage';
import TeacherRoutes from './TeacherRoutes';

vi.mock('socket.io-client', async () => ({
  io: (await import('../../../test/socket-mock')).fakeIo,
}));
vi.mock('../../lib/api-client', () => ({
  api: {
    login: vi.fn(),
    listSessions: vi.fn(),
    deleteSession: vi.fn(),
    createSession: vi.fn(),
    issuePairingCode: vi.fn(),
    revokeDevices: vi.fn(),
  },
}));

const PROFILE = { id: 't1', username: 'teacher', displayName: 'Ms. Teacher' };
const SESSION: SessionSummary = {
  id: 's1',
  title: 'Class 5/2 Christmas party',
  game: 'christmas',
  status: 'active',
  phase: 'lobby',
  paused: false,
  version: 1,
  createdAt: '2026-12-10T08:00:00.000Z',
  updatedAt: '2026-12-10T08:00:00.000Z',
};

/** Mounted exactly as `App` mounts it: under a `/teacher/*` route. */
function renderTeacher(path: string) {
  return renderAt(
    <Routes>
      <Route path="/teacher/*" element={<TeacherRoutes />} />
    </Routes>,
    path,
  );
}

function signIn(): void {
  authStorage.saveTeacher({
    token: 'teacher-token',
    expiresAt: '2100-01-01T00:00:00.000Z',
    teacher: PROFILE,
  });
}

beforeEach(() => {
  fakeSockets.reset();
  for (const fn of Object.values(api)) vi.mocked(fn).mockReset();
});

describe('TeacherRoutes', () => {
  it('asks a signed-out teacher to sign in, then shows their games', async () => {
    vi.mocked(api.login).mockResolvedValue({
      token: 'teacher-token',
      expiresAt: '2100-01-01T00:00:00.000Z',
      teacher: PROFILE,
    });
    vi.mocked(api.listSessions).mockResolvedValue([SESSION]);
    renderTeacher('/teacher');

    await userEvent.type(screen.getByLabelText('Username'), 'teacher');
    await userEvent.type(screen.getByLabelText('Password'), 'reindeer{Enter}');

    expect(api.login).toHaveBeenCalledWith({ username: 'teacher', password: 'reindeer' });
    expect(await screen.findByText('Class 5/2 Christmas party')).toBeInTheDocument();
    expect(api.listSessions).toHaveBeenCalledWith('teacher-token');
  });

  it('sends a signed-out visitor of a control panel link to the login page', () => {
    renderTeacher('/teacher/sessions/s1');
    expect(screen.getByRole('heading', { name: 'Teacher sign in' })).toBeInTheDocument();
    expect(fakeSockets.all).toHaveLength(0);
  });

  it('opens the live control panel for one game and drives it', async () => {
    signIn();
    renderTeacher('/teacher/sessions/s1');

    // The socket is opened with the teacher token and the session id.
    expect(fakeSockets.all).toHaveLength(1);
    const socket = fakeSockets.latest;
    expect(socket.url).toMatch(/\/teacher$/);
    const auth = socket.options.auth;
    if (typeof auth !== 'function') throw new Error('auth callback expected');
    expect(await new Promise((resolve) => auth(resolve))).toEqual({
      token: 'teacher-token',
      sessionId: 's1',
    });

    expect(screen.getByText('Connecting to the game…')).toBeInTheDocument();
    await act(async () => {
      socket.accept();
    });
    await act(async () => {
      socket.push('state:sync', syncPayload(teacherView({ version: 1 })));
    });
    expect(await screen.findByTestId('session-title')).toHaveTextContent(
      'Class 5/2 Christmas party',
    );

    // Click "Start the game": the command carries the version on screen…
    await userEvent.click(screen.getByTestId('next-step'));
    expect(socket.lastEmit('teacher:command').args).toEqual([
      { type: 'advance', expectedVersion: 1 },
    ]);
    await act(async () => {
      socket.answer('teacher:command', { ok: true, version: 2 });
    });

    // …and the new snapshot from the server moves the whole panel on.
    await act(async () => {
      socket.push(
        'state:sync',
        syncPayload(
          teacherView({
            version: 2,
            flow: flow({ phase: 'intro' }),
            nextStep: 'continue',
          }),
        ),
      );
    });
    expect(screen.getByTestId('next-step')).toHaveTextContent('Continue');
    expect(screen.getByTestId('current-phase')).toHaveTextContent('The story');
  });

  it('shows a rejected command and stays usable', async () => {
    signIn();
    renderTeacher('/teacher/sessions/s1');
    const socket = fakeSockets.latest;
    await act(async () => {
      socket.accept();
    });
    await act(async () => {
      socket.push('state:sync', syncPayload(teacherView()));
    });

    await userEvent.click(await screen.findByTestId('next-step'));
    await act(async () => {
      socket.answer('teacher:command', {
        ok: false,
        error: { code: 'STALE_STATE', message: 'old' },
      });
    });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('next-step')).toBeEnabled();
  });

  it('signs the teacher out, with an explanation, when the server says the token expired', async () => {
    signIn();
    renderTeacher('/teacher/sessions/s1');
    const error = Object.assign(new Error('TOKEN_EXPIRED'), {
      data: { code: 'TOKEN_EXPIRED', message: 'expired' },
    });
    await act(async () => {
      fakeSockets.latest.reject(error);
    });

    expect(await screen.findByRole('heading', { name: 'Teacher sign in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Your session expired');
    expect(authStorage.loadTeacher()).toBeNull();
  });

  it('explains a game that does not exist (or is not theirs) and offers the way back', async () => {
    signIn();
    renderTeacher('/teacher/sessions/nope');
    const error = Object.assign(new Error('NOT_FOUND'), {
      data: { code: 'NOT_FOUND', message: 'not found' },
    });
    await act(async () => {
      fakeSockets.latest.reject(error);
    });

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All games' })).toHaveAttribute('href', '/teacher');
  });

  it('asks for a reload on a protocol mismatch', async () => {
    signIn();
    renderTeacher('/teacher/sessions/s1');
    await act(async () => {
      fakeSockets.latest.accept();
    });
    await act(async () => {
      fakeSockets.latest.push('state:sync', { ...syncPayload(teacherView()), protocol: 99 });
    });
    expect(await screen.findByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
  });

  it('closes the connection when the teacher leaves the panel', async () => {
    signIn();
    vi.mocked(api.listSessions).mockResolvedValue([SESSION]);
    renderTeacher('/teacher/sessions/s1');
    const socket = fakeSockets.latest;
    await act(async () => {
      socket.accept();
    });
    await act(async () => {
      socket.push('state:sync', syncPayload(teacherView()));
    });

    await userEvent.click(await screen.findByRole('link', { name: 'All games' }));
    await waitFor(() => expect(socket.disconnectCalls).toBe(1));
    expect(await screen.findByText('Your games')).toBeInTheDocument();
  });
});
