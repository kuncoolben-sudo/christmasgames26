import type { RedeemResponse } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import {
  EXPIRY_LEEWAY_MS,
  createAuthStorage,
  createMemoryStore,
  isExpired,
  resolveStore,
  type TeacherAuth,
} from './storage';

const NOW = new Date('2026-12-10T08:00:00.000Z');
const IN_ONE_HOUR = new Date(NOW.getTime() + 3_600_000).toISOString();

const TEACHER: TeacherAuth = {
  token: 'teacher-token',
  expiresAt: IN_ONE_HOUR,
  teacher: { id: 't1', username: 'teacher', displayName: 'Teacher' },
};
const DISPLAY_GRANT: RedeemResponse = {
  token: 'display-token',
  role: 'display',
  sessionId: 's1',
  expiresAt: IN_ONE_HOUR,
};

function stores() {
  return { session: createMemoryStore(), local: createMemoryStore() };
}

describe('isExpired', () => {
  it('treats a token that expires within the leeway as expired', () => {
    const justInside = new Date(NOW.getTime() + EXPIRY_LEEWAY_MS).toISOString();
    const justOutside = new Date(NOW.getTime() + EXPIRY_LEEWAY_MS + 1).toISOString();
    expect(isExpired(justInside, NOW)).toBe(true);
    expect(isExpired(justOutside, NOW)).toBe(false);
  });

  it('treats an unparsable date as expired', () => {
    expect(isExpired('tomorrow-ish', NOW)).toBe(true);
  });
});

describe('teacher credentials', () => {
  it('round-trips through the session store only', () => {
    const s = stores();
    const storage = createAuthStorage(s);
    storage.saveTeacher(TEACHER);

    expect(storage.loadTeacher(NOW)).toEqual(TEACHER);
    expect(s.local.getItem('reindeer.teacher.v1')).toBeNull();
  });

  it('discards and removes an expired token', () => {
    const s = stores();
    const storage = createAuthStorage(s);
    storage.saveTeacher({ ...TEACHER, expiresAt: new Date(NOW.getTime() - 1).toISOString() });

    expect(storage.loadTeacher(NOW)).toBeNull();
    expect(s.session.getItem('reindeer.teacher.v1')).toBeNull();
  });

  it('discards corrupt JSON and values of the wrong shape', () => {
    const s = stores();
    const storage = createAuthStorage(s);

    s.session.setItem('reindeer.teacher.v1', '{not json');
    expect(storage.loadTeacher(NOW)).toBeNull();
    expect(s.session.getItem('reindeer.teacher.v1')).toBeNull();

    s.session.setItem('reindeer.teacher.v1', JSON.stringify({ token: 1 }));
    expect(storage.loadTeacher(NOW)).toBeNull();
    expect(s.session.getItem('reindeer.teacher.v1')).toBeNull();
  });

  it('clears on sign-out', () => {
    const storage = createAuthStorage(stores());
    storage.saveTeacher(TEACHER);
    storage.clearTeacher();
    expect(storage.loadTeacher(NOW)).toBeNull();
  });
});

describe('device grants', () => {
  it('keeps one grant per role in the local store, so a reload keeps the screen paired', () => {
    const s = stores();
    const storage = createAuthStorage(s);
    storage.saveDevice(DISPLAY_GRANT);
    storage.saveDevice({ ...DISPLAY_GRANT, role: 'scanner', token: 'scanner-token' });

    expect(storage.loadDevice('display', NOW)?.token).toBe('display-token');
    expect(storage.loadDevice('scanner', NOW)?.token).toBe('scanner-token');
    expect(s.session.getItem('reindeer.device.display.v1')).toBeNull();
  });

  it('never returns a grant that is stored under the wrong role', () => {
    const s = stores();
    const storage = createAuthStorage(s);
    s.local.setItem('reindeer.device.scanner.v1', JSON.stringify(DISPLAY_GRANT));

    expect(storage.loadDevice('scanner', NOW)).toBeNull();
    expect(s.local.getItem('reindeer.device.scanner.v1')).toBeNull();
  });

  it('drops an expired grant and can forget a grant on request', () => {
    const storage = createAuthStorage(stores());
    storage.saveDevice({
      ...DISPLAY_GRANT,
      expiresAt: new Date(NOW.getTime() + 1_000).toISOString(),
    });
    expect(storage.loadDevice('display', NOW)).toBeNull();

    storage.saveDevice(DISPLAY_GRANT);
    storage.clearDevice('display');
    expect(storage.loadDevice('display', NOW)).toBeNull();
  });
});

describe('resolveStore', () => {
  it('uses the browser storage when it works', () => {
    const real = createMemoryStore();
    expect(resolveStore(() => real as unknown as Storage)).toBe(real);
  });

  it('falls back to memory when the storage throws (private mode, blocked cookies)', () => {
    const store = resolveStore(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    store.setItem('k', 'v');
    expect(store.getItem('k')).toBe('v');
  });

  it('falls back to memory when writing throws (quota)', () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    const store = resolveStore(() => broken as unknown as Storage);
    store.setItem('k', 'v');
    expect(store.getItem('k')).toBe('v');
  });
});
