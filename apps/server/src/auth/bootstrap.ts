import type { Config } from '../config/env';
import type { Store } from '../db/repositories/types';
import type { Logger } from '../logging/logger';
import { hashPassword } from './password';

/**
 * Makes sure the very first teacher account exists (docs/SECURITY.md §2).
 *
 *  - `BOOTSTRAP_TEACHER_*` set  → that account is created, as an **admin** who can manage the other teacher
 *    accounts on the web, if its username does not exist yet (idempotent; an existing account, and its password,
 *    are never touched).
 *  - development + in-memory store + no teachers → a throw-away `teacher` / `reindeer` account is created
 *    so `npm run dev` works out of the box. This can never happen in production or against a real database.
 */
export async function ensureBootstrapTeacher(deps: {
  config: Config;
  store: Store;
  logger: Logger;
}): Promise<void> {
  const { config, store, logger } = deps;

  if (config.bootstrapTeacher) {
    const { username, passwordHash, displayName } = config.bootstrapTeacher;
    if (await store.teachers.findByUsername(username)) return;
    await store.teachers.create({ username, displayName, passwordHash, isAdmin: true });
    logger.info({ username }, 'bootstrap teacher account created');
    return;
  }

  if (
    config.env === 'development' &&
    store.kind === 'memory' &&
    (await store.teachers.count()) === 0
  ) {
    await store.teachers.create({
      username: 'teacher',
      displayName: 'Teacher (dev)',
      isAdmin: true,
      passwordHash: await hashPassword('reindeer'),
    });
    logger.warn(
      'DEVELOPMENT ONLY: created teacher "teacher" with password "reindeer" in the in-memory store.',
    );
  }
}
