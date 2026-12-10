import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../../lib/api-client';
import { authStorage, EXPIRY_LEEWAY_MS, type TeacherAuth } from '../../lib/storage';
import { TeacherAuthContext, type TeacherAuthValue } from './auth-context';

/** Longest delay `setTimeout` accepts (about 24.8 days); longer values fire immediately. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * Holds the teacher's sign-in. The token lives in `sessionStorage` (see lib/storage.ts) and the teacher is signed
 * out automatically shortly before it expires, with an explanation on the login page.
 */
export function TeacherAuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<TeacherAuth | null>(() => authStorage.loadTeacher());
  const [expired, setExpired] = useState(false);

  const login = useCallback(async (username: string, password: string): Promise<void> => {
    const response = await api.login({ username, password });
    const next: TeacherAuth = {
      token: response.token,
      expiresAt: response.expiresAt,
      teacher: response.teacher,
    };
    authStorage.saveTeacher(next);
    setExpired(false);
    setAuth(next);
  }, []);

  const logout = useCallback((reason?: 'expired'): void => {
    authStorage.clearTeacher();
    setAuth(null);
    setExpired(reason === 'expired');
  }, []);

  useEffect(() => {
    if (!auth) return;
    const remaining = Date.parse(auth.expiresAt) - Date.now() - EXPIRY_LEEWAY_MS;
    const timer = setTimeout(
      () => logout('expired'),
      Math.min(Math.max(0, remaining), MAX_TIMER_MS),
    );
    return () => clearTimeout(timer);
  }, [auth, logout]);

  const value = useMemo<TeacherAuthValue>(
    () => ({ auth, expired, login, logout }),
    [auth, expired, login, logout],
  );
  return <TeacherAuthContext value={value}>{children}</TeacherAuthContext>;
}
