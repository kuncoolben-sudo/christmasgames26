import { createContext, useContext } from 'react';
import type { TeacherAuth } from '../../lib/storage';

export interface TeacherAuthValue {
  /** `null` = signed out. */
  auth: TeacherAuth | null;
  /** `true` after the session timed out, so the login page can say why. */
  expired: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: (reason?: 'expired') => void;
}

export const TeacherAuthContext = createContext<TeacherAuthValue | null>(null);

export function useTeacherAuth(): TeacherAuthValue {
  const value = useContext(TeacherAuthContext);
  if (!value) throw new Error('useTeacherAuth must be used inside <TeacherAuthProvider>');
  return value;
}

/** The signed-in teacher; only call this below a route that is guarded by `RequireTeacher`. */
export function useSignedInTeacher(): TeacherAuth {
  const { auth } = useTeacherAuth();
  if (!auth) throw new Error('No signed-in teacher');
  return auth;
}
