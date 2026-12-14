import { TEACHER_PASSWORD_MIN_LENGTH } from '@reindeer/shared';

/** The server checks again; this only keeps the Save button off until the password can pass. */
export function isPasswordLongEnough(password: string): boolean {
  return password.length >= TEACHER_PASSWORD_MIN_LENGTH;
}
