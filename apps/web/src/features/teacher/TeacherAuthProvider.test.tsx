import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../lib/api-client';
import { authStorage } from '../../lib/storage';
import { useTeacherAuth } from './auth-context';
import { TeacherAuthProvider } from './TeacherAuthProvider';

vi.mock('../../lib/api-client', () => ({ api: { login: vi.fn() } }));

const PROFILE = { id: 't1', username: 'teacher', displayName: 'Ms. Teacher' };

function Probe() {
  const { auth, expired, login, logout } = useTeacherAuth();
  return (
    <div>
      <p data-testid="who">{auth ? auth.teacher.displayName : 'signed out'}</p>
      <p data-testid="expired">{String(expired)}</p>
      <button type="button" onClick={() => void login('teacher', 'pw')}>
        login
      </button>
      <button type="button" onClick={() => logout()}>
        logout
      </button>
    </div>
  );
}

function renderProvider() {
  return render(
    <TeacherAuthProvider>
      <Probe />
    </TeacherAuthProvider>,
  );
}

beforeEach(() => {
  vi.mocked(api.login).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('TeacherAuthProvider', () => {
  it('starts signed out', () => {
    renderProvider();
    expect(screen.getByTestId('who')).toHaveTextContent('signed out');
  });

  it('signs in and keeps the token in sessionStorage only', async () => {
    vi.mocked(api.login).mockResolvedValue({
      token: 'jwt',
      expiresAt: '2100-01-01T00:00:00.000Z',
      teacher: PROFILE,
    });
    renderProvider();
    await userEvent.click(screen.getByRole('button', { name: 'login' }));

    expect(await screen.findByText('Ms. Teacher')).toBeInTheDocument();
    expect(authStorage.loadTeacher()?.token).toBe('jwt');
    expect(window.sessionStorage.getItem('reindeer.teacher.v1')).toContain('jwt');
    expect(window.localStorage.getItem('reindeer.teacher.v1')).toBeNull();
  });

  it('restores a sign-in from an earlier page load in the same tab', () => {
    authStorage.saveTeacher({
      token: 'jwt',
      expiresAt: '2100-01-01T00:00:00.000Z',
      teacher: PROFILE,
    });
    renderProvider();
    expect(screen.getByTestId('who')).toHaveTextContent('Ms. Teacher');
  });

  it('signs out and forgets the token', async () => {
    authStorage.saveTeacher({
      token: 'jwt',
      expiresAt: '2100-01-01T00:00:00.000Z',
      teacher: PROFILE,
    });
    renderProvider();
    await userEvent.click(screen.getByRole('button', { name: 'logout' }));

    expect(screen.getByTestId('who')).toHaveTextContent('signed out');
    expect(screen.getByTestId('expired')).toHaveTextContent('false');
    expect(authStorage.loadTeacher()).toBeNull();
  });

  it('signs out by itself shortly before the token expires, and says why', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T08:00:00.000Z'));
    authStorage.saveTeacher({
      token: 'jwt',
      expiresAt: '2026-12-10T08:02:00.000Z', // two minutes from now
      teacher: PROFILE,
    });
    renderProvider();
    expect(screen.getByTestId('who')).toHaveTextContent('Ms. Teacher');

    act(() => {
      vi.advanceTimersByTime(89_000); // still before expiry minus the 30 s leeway
    });
    expect(screen.getByTestId('who')).toHaveTextContent('Ms. Teacher');

    act(() => {
      vi.advanceTimersByTime(1_500);
    });
    expect(screen.getByTestId('who')).toHaveTextContent('signed out');
    expect(screen.getByTestId('expired')).toHaveTextContent('true');
    expect(authStorage.loadTeacher()).toBeNull();
  });
});
