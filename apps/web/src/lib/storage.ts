import {
  redeemResponseSchema,
  teacherProfileSchema,
  type DeviceRole,
  type RedeemResponse,
} from '@reindeer/shared';
import { z } from 'zod';

/**
 * Credential storage (docs/SECURITY.md §4).
 *  - Teacher token → `sessionStorage`: it dies with the tab, so a shared classroom laptop does not stay signed in.
 *  - Device tokens (display, scanner) → `localStorage`: a projector PC or the teacher's phone must survive a reload.
 *    They are low-privilege (they can only watch one session) and revocable by the teacher.
 * Every value is validated on read; anything malformed or (nearly) expired is discarded.
 */

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createMemoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

/** Browser storage can throw (Safari private mode, blocked cookies); fall back to memory so the app still works. */
export function resolveStore(getStorage: () => Storage): KeyValueStore {
  try {
    const storage = getStorage();
    const probe = '__reindeer_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return createMemoryStore();
  }
}

const TEACHER_KEY = 'reindeer.teacher.v1';
const deviceKey = (role: DeviceRole): string => `reindeer.device.${role}.v1`;

/** Treat tokens that expire within this window as already expired, so a game never starts on a dying token. */
export const EXPIRY_LEEWAY_MS = 30_000;

const storedTeacherSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string(),
  teacher: teacherProfileSchema,
});
export type TeacherAuth = z.infer<typeof storedTeacherSchema>;

export function isExpired(expiresAt: string, now: Date): boolean {
  const at = Date.parse(expiresAt);
  return Number.isNaN(at) || at - EXPIRY_LEEWAY_MS <= now.getTime();
}

function readJson<T>(
  store: KeyValueStore,
  key: string,
  schema: z.ZodType<T>,
  expiresAt: (value: T) => string,
  now: Date,
): T | null {
  const raw = store.getItem(key);
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    store.removeItem(key);
    return null;
  }
  const result = schema.safeParse(parsed);
  if (!result.success || isExpired(expiresAt(result.data), now)) {
    store.removeItem(key);
    return null;
  }
  return result.data;
}

export interface AuthStorage {
  loadTeacher(now?: Date): TeacherAuth | null;
  saveTeacher(auth: TeacherAuth): void;
  clearTeacher(): void;
  loadDevice(role: DeviceRole, now?: Date): RedeemResponse | null;
  saveDevice(grant: RedeemResponse): void;
  clearDevice(role: DeviceRole): void;
}

export function createAuthStorage(stores: {
  session: KeyValueStore;
  local: KeyValueStore;
}): AuthStorage {
  return {
    loadTeacher: (now = new Date()) =>
      readJson(stores.session, TEACHER_KEY, storedTeacherSchema, (v) => v.expiresAt, now),
    saveTeacher: (auth) => stores.session.setItem(TEACHER_KEY, JSON.stringify(auth)),
    clearTeacher: () => stores.session.removeItem(TEACHER_KEY),
    loadDevice: (role, now = new Date()) => {
      const grant = readJson(
        stores.local,
        deviceKey(role),
        redeemResponseSchema,
        (v) => v.expiresAt,
        now,
      );
      // A token stored under the wrong role would be rejected by the server anyway; never use it.
      if (grant && grant.role !== role) {
        stores.local.removeItem(deviceKey(role));
        return null;
      }
      return grant;
    },
    saveDevice: (grant) => stores.local.setItem(deviceKey(grant.role), JSON.stringify(grant)),
    clearDevice: (role) => stores.local.removeItem(deviceKey(role)),
  };
}

export const authStorage: AuthStorage = createAuthStorage({
  session: resolveStore(() => window.sessionStorage),
  local: resolveStore(() => window.localStorage),
});
