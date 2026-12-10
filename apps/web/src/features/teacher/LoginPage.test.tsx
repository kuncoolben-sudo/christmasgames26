import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderAt } from '../../../test/render';
import { ApiClientError } from '../../lib/api';
import { TeacherAuthContext, type TeacherAuthValue } from './auth-context';
import LoginPage from './LoginPage';

function renderLogin(overrides: Partial<TeacherAuthValue> = {}) {
  const login = vi.fn<TeacherAuthValue['login']>(() => Promise.resolve());
  const value: TeacherAuthValue = {
    auth: null,
    expired: false,
    login,
    logout: () => undefined,
    ...overrides,
  };
  renderAt(
    <TeacherAuthContext value={value}>
      <LoginPage />
    </TeacherAuthContext>,
    '/teacher',
  );
  return { login };
}

describe('LoginPage', () => {
  it('signs in with the trimmed username and the password as typed', async () => {
    const { login } = renderLogin();
    await userEvent.type(screen.getByLabelText('Username'), '  teacher ');
    await userEvent.type(screen.getByLabelText('Password'), ' secret{Enter}');
    expect(login).toHaveBeenCalledWith('teacher', ' secret');
  });

  it('needs both fields before the browser lets the form go', async () => {
    const { login } = renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(login).not.toHaveBeenCalled();
  });

  it('shows the busy state while signing in', async () => {
    let finish: () => void = () => undefined;
    const { login } = renderLogin({
      login: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    await userEvent.type(screen.getByLabelText('Username'), 'teacher');
    await userEvent.type(screen.getByLabelText('Password'), 'pw{Enter}');
    expect(login).not.toHaveBeenCalled(); // the injected mock replaced it
    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled();
    finish();
  });

  it('explains a wrong password and lets the teacher try again', async () => {
    renderLogin({
      login: () =>
        Promise.reject(new ApiClientError('UNAUTHENTICATED', 'Invalid credentials', 401)),
    });
    await userEvent.type(screen.getByLabelText('Username'), 'teacher');
    await userEvent.type(screen.getByLabelText('Password'), 'nope{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong username or password');
    await waitFor(() => expect(screen.getByLabelText('Password')).toBeEnabled());
  });

  it('tells the teacher the session timed out', () => {
    renderLogin({ expired: true });
    expect(screen.getByRole('status')).toHaveTextContent('Your session expired');
  });

  it('shows a network problem as such', async () => {
    renderLogin({ login: () => Promise.reject(new ApiClientError('NETWORK', 'offline')) });
    await userEvent.type(screen.getByLabelText('Username'), 'teacher');
    await userEvent.type(screen.getByLabelText('Password'), 'pw{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the game server');
  });
});
