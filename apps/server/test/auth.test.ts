import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { PAIRING_CODE_ALPHABET, PAIRING_CODE_LENGTH, redeemRequestSchema } from '@reindeer/shared';
import { PairingStore } from '../src/auth/pairing';
import { getDummyHash, hashPassword, isScryptHash, verifyPassword } from '../src/auth/password';
import { TokenService } from '../src/auth/tokens';
import { AppError } from '../src/errors';
import { FAST_SCRYPT, TEST_SECRET, TestClock } from './helpers';

describe('password hashing (scrypt)', () => {
  it('verifies the right password and rejects the wrong one', async () => {
    const hash = await hashPassword('Sleigh-Bells-2026', FAST_SCRYPT);
    expect(hash).toMatch(/^scrypt\$1024\$8\$1\$/);
    expect(await verifyPassword('Sleigh-Bells-2026', hash)).toBe(true);
    expect(await verifyPassword('sleigh-bells-2026', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('salts every hash differently', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same', FAST_SCRYPT),
      hashPassword('same', FAST_SCRYPT),
    ]);
    expect(a).not.toBe(b);
    expect(await verifyPassword('same', a)).toBe(true);
    expect(await verifyPassword('same', b)).toBe(true);
  });

  it('treats canonically-equivalent unicode as the same password (NFKC)', async () => {
    const composed = 'café-สวัสดี'; // é + Thai "hello"
    const decomposed = 'café-สวัสดี';
    const hash = await hashPassword(composed, FAST_SCRYPT);
    expect(await verifyPassword(decomposed, hash)).toBe(true);
  });

  it('fails closed on malformed or unsafe stored hashes', async () => {
    for (const bad of [
      '',
      'plaintext',
      'scrypt$only$three$parts',
      'bcrypt$1024$8$1$c2FsdHNhbHQ=$aGFzaGhhc2hoYXNoaGFzaA==',
      'scrypt$1000$8$1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2g=', // N not a power of two
      'scrypt$1024$8$1$AA==$AA==', // salt/hash too short
      `scrypt$${2 ** 30}$8$1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2g=`, // absurd cost
    ]) {
      expect(await verifyPassword('x', bad), bad).toBe(false);
      expect(isScryptHash(bad), bad).toBe(false);
    }
  });

  it('refuses over-long passwords without hashing them', async () => {
    const hash = await hashPassword('ok', FAST_SCRYPT);
    expect(await verifyPassword('x'.repeat(100_000), hash)).toBe(false);
  });

  it('refuses unsafe scrypt parameters when hashing', async () => {
    await expect(hashPassword('x', { N: 1000, r: 8, p: 1 })).rejects.toThrow(/Unsafe/);
    await expect(hashPassword('x', { N: 2 ** 21, r: 8, p: 1 })).rejects.toThrow(/Unsafe/);
  });

  it('provides a valid dummy hash that matches nothing', async () => {
    const dummy = await getDummyHash();
    expect(isScryptHash(dummy)).toBe(true);
    expect(await verifyPassword('', dummy)).toBe(false);
    expect(await verifyPassword('password', dummy)).toBe(false);
    expect(await getDummyHash()).toBe(dummy); // cached
  });
});

describe('tokens (JWT HS256)', () => {
  const options = {
    secret: TEST_SECRET,
    issuer: 'reindeer-race',
    teacherTtlSeconds: 3600,
    deviceTtlSeconds: 600,
  };
  const device = { sessionId: 'sess-1', role: 'scanner', epoch: 2, deviceId: 'dev-1' } as const;

  it('round-trips a teacher token', async () => {
    const clock = new TestClock();
    const tokens = new TokenService(options, clock);
    const { token, expiresAt } = await tokens.signTeacher('teacher-1');
    expect(expiresAt.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    await expect(tokens.verify(token)).resolves.toEqual({
      kind: 'teacher',
      teacherId: 'teacher-1',
      expiresAt,
    });
  });

  it('round-trips a device token with session id, role and epoch', async () => {
    const tokens = new TokenService(options, new TestClock());
    const { token, expiresAt } = await tokens.signDevice(device);
    await expect(tokens.verify(token)).resolves.toEqual({
      kind: 'device',
      role: 'scanner',
      sessionId: 'sess-1',
      deviceId: 'dev-1',
      epoch: 2,
      expiresAt,
    });
  });

  it('reports expiry (after the small clock tolerance) as TOKEN_EXPIRED', async () => {
    const clock = new TestClock();
    const tokens = new TokenService(options, clock);
    const { token } = await tokens.signTeacher('teacher-1');
    clock.advance(3600 * 1000 + 4_000); // inside the 5 s tolerance
    await expect(tokens.verify(token)).resolves.toMatchObject({ kind: 'teacher' });
    clock.advance(2_000);
    await expect(tokens.verify(token)).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });
  });

  it('rejects tampered, foreign-secret, wrong-issuer and wrong-audience tokens as UNAUTHENTICATED', async () => {
    const clock = new TestClock();
    const tokens = new TokenService(options, clock);
    const { token } = await tokens.signTeacher('teacher-1');

    const [header, payload, signature] = token.split('.') as [string, string, string];
    const forgedPayload = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload, 'base64url').toString()),
        sub: 'someone-else',
      }),
    ).toString('base64url');
    const foreign = await new TokenService(
      { ...options, secret: 'another-secret-another-secret-another-0000' },
      clock,
    ).signTeacher('teacher-1');
    const otherIssuer = await new TokenService({ ...options, issuer: 'evil' }, clock).signTeacher(
      'teacher-1',
    );

    const key = new TextEncoder().encode(TEST_SECRET);
    const wrongAudience = await new SignJWT({ role: 'teacher' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('reindeer-race')
      .setAudience('something-else')
      .setSubject('teacher-1')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);

    for (const bad of [
      `${header}.${forgedPayload}.${signature}`,
      foreign.token,
      otherIssuer.token,
      wrongAudience,
      '',
      'not-a-jwt',
      'a.b.c',
    ]) {
      await expect(tokens.verify(bad)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    }
  });

  it('rejects an unsigned "alg":"none" token', async () => {
    const tokens = new TokenService(options, new TestClock());
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.parse('2026-12-10T09:00:00Z') / 1000);
    const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
      iss: 'reindeer-race',
      aud: 'reindeer-race',
      sub: 'teacher-1',
      role: 'teacher',
      iat: now,
      exp: now + 3600,
    })}.`;
    await expect(tokens.verify(unsigned)).rejects.toBeInstanceOf(AppError);
    await expect(tokens.verify(unsigned)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('rejects a validly signed token whose claims are not a known token shape', async () => {
    const tokens = new TokenService(options, new TestClock());
    const key = new TextEncoder().encode(TEST_SECRET);
    const now = Math.floor(Date.parse('2026-12-10T09:00:00Z') / 1000);
    const sign = (claims: Record<string, unknown>) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('reindeer-race')
        .setAudience('reindeer-race')
        .setSubject('x')
        .setIssuedAt(now)
        .setExpirationTime(now + 600)
        .sign(key);
    for (const claims of [
      {},
      { role: 'admin' },
      { role: 'scanner' }, // device without sid/epoch
      { role: 'display', sid: 's' }, // missing epoch
      { role: 'display', sid: 's', epoch: -1 },
      { role: 'display', sid: 's', epoch: 1.5 },
    ]) {
      await expect(tokens.verify(await sign(claims)), JSON.stringify(claims)).rejects.toMatchObject(
        {
          code: 'UNAUTHENTICATED',
        },
      );
    }
  });
});

describe('pairing codes', () => {
  const grant = { sessionId: 's1', role: 'display', teacherId: 't1' } as const;

  it('issues 6-character codes from the unambiguous alphabet that the redeem schema accepts', () => {
    const store = new PairingStore(300_000, new TestClock());
    for (let i = 0; i < 300; i += 1) {
      const { code } = store.issue({ ...grant, sessionId: `s${i}` });
      expect(code).toHaveLength(PAIRING_CODE_LENGTH);
      for (const ch of code) expect(PAIRING_CODE_ALPHABET).toContain(ch);
      expect(code).not.toMatch(/[01OI]/);
      expect(redeemRequestSchema.safeParse({ code }).success).toBe(true);
    }
  });

  it('a code can be redeemed exactly once', () => {
    const store = new PairingStore(300_000, new TestClock());
    const { code } = store.issue(grant);
    expect(store.redeem(code)).toEqual(grant);
    expect(store.redeem(code)).toBeNull();
  });

  it('expires after the TTL', () => {
    const clock = new TestClock();
    const store = new PairingStore(300_000, clock);
    const { code, expiresAt } = store.issue(grant);
    expect(expiresAt.getTime() - clock.now().getTime()).toBe(300_000);
    clock.advance(299_999);
    expect(store.size).toBe(1);
    clock.advance(1);
    expect(store.redeem(code)).toBeNull();
    expect(store.size).toBe(0);
  });

  it('a new code for the same session and role replaces the previous one', () => {
    const store = new PairingStore(300_000, new TestClock());
    const first = store.issue(grant);
    const second = store.issue(grant);
    expect(store.redeem(first.code)).toBeNull();
    expect(store.redeem(second.code)).toEqual(grant);
    // different role of the same session is independent
    const scanner = store.issue({ ...grant, role: 'scanner' });
    const display = store.issue(grant);
    expect(store.redeem(scanner.code)?.role).toBe('scanner');
    expect(store.redeem(display.code)?.role).toBe('display');
  });

  it('survives code collisions by drawing again', () => {
    const picks = [
      0, 0, 0, 0, 0, 0, /* collides */ 0, 0, 0, 0, 0, 0, /* then unique */ 1, 2, 3, 4, 5, 6,
    ];
    let i = 0;
    const store = new PairingStore(300_000, new TestClock(), () => picks[i++] ?? 7);
    const a = store.issue({ ...grant, sessionId: 'a' });
    const b = store.issue({ ...grant, sessionId: 'b' });
    expect(a.code).toBe('AAAAAA');
    expect(b.code).not.toBe(a.code);
    expect(store.redeem(a.code)?.sessionId).toBe('a');
    expect(store.redeem(b.code)?.sessionId).toBe('b');
  });

  it('revokeSession drops every pending code of that session only', () => {
    const store = new PairingStore(300_000, new TestClock());
    const mine = [store.issue(grant), store.issue({ ...grant, role: 'scanner' })];
    const other = store.issue({ ...grant, sessionId: 'other' });
    store.revokeSession('s1');
    for (const { code } of mine) expect(store.redeem(code)).toBeNull();
    expect(store.redeem(other.code)?.sessionId).toBe('other');
  });

  it('unknown or malformed codes are simply not found', () => {
    const store = new PairingStore(300_000, new TestClock());
    store.issue(grant);
    for (const code of ['', 'ZZZZZZ', 'abcdef', '000000', 'A'.repeat(500)])
      expect(store.redeem(code)).toBeNull();
  });
});
