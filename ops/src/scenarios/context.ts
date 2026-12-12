import type { Report } from '../lib/report';
import type { EnvMap } from '../lib/proc';
import type { ScratchDatabase } from '../lib/pg-admin';

/** What every production-mode scenario gets. */
export interface Ctx {
  report: Report;
  /** Admin connection string (for creating more scratch databases). */
  adminUrl: string;
  /** A scratch database with the migrations applied. */
  scratch: ScratchDatabase;
  secret: string;
  hash: string;
  /** A valid production environment WITHOUT a database. */
  baseEnv: EnvMap;
  /** The same plus `DATABASE_URL` of the migrated scratch database (and anything in `extra`). */
  serverEnv(extra?: EnvMap): EnvMap;
  /** Strings that must never reach a log: the JWT secret, the database password, the teacher's password and hash. */
  secrets: Record<string, string>;
}
