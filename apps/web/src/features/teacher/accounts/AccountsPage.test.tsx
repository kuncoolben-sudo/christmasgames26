import type { TeacherAccount } from '@reindeer/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../lib/api';
import { api } from '../../../lib/api-client';
import { TeacherAuthContext, type TeacherAuthValue } from '../auth-context';
import AccountsPage from './AccountsPage';

vi.mock('../../../lib/api-client', () => ({
  api: {
    listTeachers: vi.fn(),
    createTeacher: vi.fn(),
    setTeacherPassword: vi.fn(),
    setTeacherActive: vi.fn(),
  },
}));

const HEAD: TeacherAccount = {
  id: 't1',
  username: 'head',
  displayName: 'Head Teacher',
  isAdmin: true,
  isActive: true,
  createdAt: '2026-12-10T08:00:00.000Z',
  lastLoginAt: '2026-12-14T08:00:00.000Z',
};
const ALICE: TeacherAccount = {
  ...HEAD,
  id: 't2',
  username: 'alice',
  displayName: 'Kru Alice',
  isAdmin: false,
  lastLoginAt: null,
};

function renderPage(isAdmin = true) {
  const logout = vi.fn<TeacherAuthValue['logout']>();
  const value: TeacherAuthValue = {
    auth: {
      token: 'admin-token',
      expiresAt: '2100-01-01T00:00:00.000Z',
      teacher: { id: 't1', username: 'head', displayName: 'Head Teacher', isAdmin },
    },
    expired: false,
    login: () => Promise.resolve(),
    logout,
  };
  render(
    <MemoryRouter>
      <TeacherAuthContext value={value}>
        <AccountsPage />
      </TeacherAuthContext>
    </MemoryRouter>,
  );
  return { logout };
}

const card = (name: string) => screen.getByRole('heading', { name }).closest('li') as HTMLElement;

beforeEach(() => {
  for (const fn of Object.values(api)) vi.mocked(fn).mockReset();
});

describe('AccountsPage', () => {
  it('lists the accounts; the admin cannot turn their own account off', async () => {
    vi.mocked(api.listTeachers).mockResolvedValue([HEAD, ALICE]);
    renderPage();
    await screen.findByText('Kru Alice');

    const mine = card('Head Teacher');
    expect(within(mine).getByText('You')).toBeInTheDocument();
    expect(within(mine).getByText('Admin')).toBeInTheDocument();
    expect(within(mine).queryByRole('button', { name: /Turn off/ })).toBeNull();
    expect(within(card('Kru Alice')).getByText('Has not signed in yet')).toBeInTheDocument();
    expect(
      within(card('Kru Alice')).getByRole('button', { name: 'Turn off the account of Kru Alice' }),
    ).toBeInTheDocument();
    expect(api.listTeachers).toHaveBeenCalledWith('admin-token');
  });

  it('adds a teacher with a lower-cased username, then shows the new account', async () => {
    vi.mocked(api.listTeachers).mockResolvedValue([HEAD]);
    vi.mocked(api.createTeacher).mockResolvedValue({
      ...ALICE,
      id: 't3',
      username: 'somsri',
      displayName: 'Kru Somsri',
    });
    renderPage();
    await screen.findByText('Head Teacher');

    const add = screen.getByRole('button', { name: 'Add teacher' });
    expect(add).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Username'), ' Somsri ');
    await userEvent.type(screen.getByLabelText('Name shown on screen'), 'Kru Somsri');
    await userEvent.type(screen.getByLabelText('Password'), 'short');
    expect(add).toBeDisabled(); // fewer than 10 characters
    await userEvent.type(screen.getByLabelText('Password'), '-but-ok');
    await userEvent.click(add);

    expect(api.createTeacher).toHaveBeenCalledWith('admin-token', {
      username: 'somsri',
      displayName: 'Kru Somsri',
      password: 'short-but-ok',
    });
    expect(await screen.findByText(/Account somsri added/)).toBeInTheDocument();
    expect(card('Kru Somsri')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toHaveValue('');
  });

  it('says so when the username is taken, and keeps what was typed', async () => {
    vi.mocked(api.listTeachers).mockResolvedValue([HEAD]);
    vi.mocked(api.createTeacher).mockRejectedValue(
      new ApiClientError('USERNAME_TAKEN', 'taken', 409),
    );
    renderPage();
    await screen.findByText('Head Teacher');
    await userEvent.type(screen.getByLabelText('Username'), 'head');
    await userEvent.type(screen.getByLabelText('Name shown on screen'), 'Again');
    await userEvent.type(screen.getByLabelText('Password'), 'long enough');
    await userEvent.click(screen.getByRole('button', { name: 'Add teacher' }));

    expect(await screen.findByText(/already used by another account/)).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toHaveValue('head');
  });

  it('sets a new password for a teacher', async () => {
    vi.mocked(api.listTeachers).mockResolvedValue([HEAD, ALICE]);
    vi.mocked(api.setTeacherPassword).mockResolvedValue();
    renderPage();
    await screen.findByText('Kru Alice');
    const alice = card('Kru Alice');

    await userEvent.click(
      within(alice).getByRole('button', { name: 'Set a new password for Kru Alice' }),
    );
    await userEvent.type(within(alice).getByLabelText('New password'), 'fresh-snow-2026');
    await userEvent.click(within(alice).getByRole('button', { name: 'Save password' }));

    expect(api.setTeacherPassword).toHaveBeenCalledWith('admin-token', 't2', 'fresh-snow-2026');
    expect(await within(alice).findByText('New password saved.')).toBeInTheDocument();
  });

  it('turns an account off after asking, and back on', async () => {
    vi.mocked(api.listTeachers).mockResolvedValue([HEAD, ALICE]);
    vi.mocked(api.setTeacherActive)
      .mockResolvedValueOnce({ ...ALICE, isActive: false })
      .mockResolvedValueOnce({ ...ALICE, isActive: true });
    renderPage();
    await screen.findByText('Kru Alice');

    await userEvent.click(
      screen.getByRole('button', { name: 'Turn off the account of Kru Alice' }),
    );
    expect(screen.getByText(/can no longer sign in/)).toBeInTheDocument();
    await userEvent.click(within(card('Kru Alice')).getByRole('button', { name: 'Turn off' }));
    expect(api.setTeacherActive).toHaveBeenLastCalledWith('admin-token', 't2', false);
    expect(await within(card('Kru Alice')).findByText('Turned off')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Turn on the account of Kru Alice' }));
    expect(api.setTeacherActive).toHaveBeenLastCalledWith('admin-token', 't2', true);
    expect(await within(card('Kru Alice')).findByText('Can sign in')).toBeInTheDocument();
  });

  it('tells a teacher who is not an admin, without asking the server', () => {
    renderPage(false);
    expect(screen.getByText('Only an admin teacher can manage accounts.')).toBeInTheDocument();
    expect(api.listTeachers).not.toHaveBeenCalled();
  });

  it('offers a retry when the list cannot be loaded', async () => {
    vi.mocked(api.listTeachers)
      .mockRejectedValueOnce(new ApiClientError('NETWORK', 'offline'))
      .mockResolvedValueOnce([HEAD]);
    renderPage();
    expect(await screen.findByText('Could not load the accounts.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Head Teacher')).toBeInTheDocument();
  });
});
