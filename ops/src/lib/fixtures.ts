import { randomBytes } from 'node:crypto';
import { hashPassword } from '../../../apps/server/src/auth/password';
import type { EnvMap } from './proc';

/** The web origin the scenarios pretend the Vercel site has. */
export const WEB_ORIGIN = 'https://reindeer-race.example.test';

export const TEACHER = { username: 'teacher.ops', password: 'a long ops password, not a real one' };

/** Cheap scrypt parameters keep logins fast; the hash carries them, so the server verifies it normally. */
export async function teacherHash(password: string = TEACHER.password): Promise<string> {
  return hashPassword(password, { N: 1024, r: 8, p: 1 });
}

export const newSecret = (): string => randomBytes(36).toString('base64url');

/** What Render would hold for a healthy production service, minus the database. */
export async function productionEnv(
  extra: EnvMap = {},
): Promise<{ env: EnvMap; secret: string; hash: string }> {
  const secret = newSecret();
  const hash = await teacherHash();
  return {
    secret,
    hash,
    env: {
      NODE_ENV: 'production',
      JWT_SECRET: secret,
      PUBLIC_WEB_ORIGINS: WEB_ORIGIN,
      BOOTSTRAP_TEACHER_USERNAME: TEACHER.username,
      BOOTSTRAP_TEACHER_PASSWORD_HASH: hash,
      BOOTSTRAP_TEACHER_NAME: 'Ops Teacher',
      TRUST_PROXY: '1',
      ...extra,
    },
  };
}
