import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient, isApiClientError, isSignedOutError } from './api';
import { PROTOCOL_VERSION } from '@reindeer/shared';

const BASE = 'https://game.example';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function clientWith(fetchImpl: typeof fetch, timeoutMs?: number) {
  return createApiClient({ baseUrl: `${BASE}/`, fetch: fetchImpl, timeoutMs });
}

const SESSION = {
  id: 's1',
  title: 'Class 5/2',
  status: 'active',
  phase: 'lobby',
  paused: false,
  version: 0,
  createdAt: '2026-12-10T08:00:00.000Z',
  updatedAt: '2026-12-10T08:00:00.000Z',
};

describe('request building', () => {
  it('calls /api on the configured origin, trims trailing slashes and never sends cookies', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        jsonResponse({ status: 'ok', uptimeSec: 3, protocol: PROTOCOL_VERSION, version: 'dev' }),
      ),
    );
    await clientWith(fetchMock).health();

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/api/health`);
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store' });
  });

  it('sends the bearer token and a JSON body', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(jsonResponse({ session: SESSION }, 201)),
    );
    const session = await clientWith(fetchMock).createSession('teacher-token', 'Class 5/2');

    expect(session.id).toBe('s1');
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ title: 'Class 5/2' }));
    expect(init?.headers).toMatchObject({
      authorization: 'Bearer teacher-token',
      'content-type': 'application/json',
    });
  });

  it('does not send an authorization header for the public endpoints', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        jsonResponse({ token: 't', role: 'display', sessionId: 's1', expiresAt: '2030-01-01' }),
      ),
    );
    await clientWith(fetchMock).redeemPairingCode('ABC234');
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).not.toHaveProperty('authorization');
  });

  it('deletes a game with DELETE and accepts the empty 204 answer', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    await expect(
      clientWith(fetchMock).deleteSession('teacher-token', 'a/b'),
    ).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/api/sessions/a%2Fb`);
    expect(init?.method).toBe('DELETE');
    expect(init?.headers).toMatchObject({ authorization: 'Bearer teacher-token' });
  });

  it('manages teacher accounts: create, new password (204), turn off', async () => {
    const account = {
      id: 't2',
      username: 'alice',
      displayName: 'Alice',
      isAdmin: false,
      isActive: true,
      createdAt: '2026-12-10T08:00:00.000Z',
      lastLoginAt: null,
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ teacher: account }, 201))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ teacher: { ...account, isActive: false } }));
    const client = clientWith(fetchMock);
    const body = { username: 'alice', displayName: 'Alice', password: 'long enough' };
    expect(await client.createTeacher('admin', body)).toEqual(account);
    await expect(client.setTeacherPassword('admin', 't2', 'new secret')).resolves.toBeUndefined();
    expect((await client.setTeacherActive('admin', 't2', false)).isActive).toBe(false);

    const calls = fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body]);
    expect(calls).toEqual([
      [`${BASE}/api/teachers`, 'POST', JSON.stringify(body)],
      [`${BASE}/api/teachers/t2/password`, 'POST', JSON.stringify({ password: 'new secret' })],
      [`${BASE}/api/teachers/t2/active`, 'POST', JSON.stringify({ active: false })],
    ]);
  });

  it('escapes the session id in the path', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(jsonResponse({ code: 'ABC234', role: 'display', expiresAt: '2030-01-01' })),
    );
    await clientWith(fetchMock).issuePairingCode('t', 'a/b?c', 'display');
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE}/api/sessions/a%2Fb%3Fc/pairing`);
  });

  it('unwraps the session list, reading a session without a game (an older server) as game 1', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        jsonResponse({ sessions: [SESSION, { ...SESSION, id: 's2', game: 'new_year' }] }),
      ),
    );
    await expect(clientWith(fetchMock).listSessions('t')).resolves.toEqual([
      { ...SESSION, game: 'christmas' },
      { ...SESSION, id: 's2', game: 'new_year' },
    ]);
  });
});

describe('failures', () => {
  it('maps the server error body to an ApiClientError with its code and status', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        jsonResponse(
          { error: { code: 'PAIRING_INVALID', message: 'Unknown or expired code' } },
          400,
        ),
      ),
    );
    const failure = await clientWith(fetchMock)
      .redeemPairingCode('ABC234')
      .catch((error: unknown) => error);

    expect(isApiClientError(failure)).toBe(true);
    expect(failure).toMatchObject({
      code: 'PAIRING_INVALID',
      message: 'Unknown or expired code',
      status: 400,
    });
  });

  it.each([
    [429, 'RATE_LIMITED'],
    [500, 'INTERNAL'],
    [502, 'INTERNAL'],
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [418, 'BAD_RESPONSE'],
  ] as const)(
    'derives the code from HTTP %i when the body is not ours (%s)',
    async (status, code) => {
      const fetchMock = vi.fn<typeof fetch>(() =>
        Promise.resolve(new Response('<html>', { status })),
      );
      await expect(clientWith(fetchMock).health()).rejects.toMatchObject({ code, status });
    },
  );

  it('reports NETWORK when fetch itself fails', async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(clientWith(fetchMock).health()).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('reports BAD_RESPONSE for a 200 that does not match the schema', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(jsonResponse({ unexpected: true })),
    );
    await expect(clientWith(fetchMock).listSessions('t')).rejects.toMatchObject({
      code: 'BAD_RESPONSE',
    });
  });

  it('reports BAD_RESPONSE for a 200 with a body that is not JSON', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('oops', { status: 200 })),
    );
    await expect(clientWith(fetchMock).health()).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });
});

describe('timeouts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('aborts a request that takes too long and reports TIMEOUT', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const pending = clientWith(fetchMock, 2_000).health();
    const assertion = expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(2_000);
    await assertion;
  });

  it('does not leave a timer behind after a successful request', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        jsonResponse({ status: 'ok', uptimeSec: 1, protocol: PROTOCOL_VERSION, version: 'x' }),
      ),
    );
    await clientWith(fetchMock, 2_000).health();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('isSignedOutError', () => {
  it('is true only for the two sign-in codes', () => {
    expect(isSignedOutError(new ApiClientError('UNAUTHENTICATED', 'x'))).toBe(true);
    expect(isSignedOutError(new ApiClientError('TOKEN_EXPIRED', 'x'))).toBe(true);
    expect(isSignedOutError(new ApiClientError('FORBIDDEN', 'x'))).toBe(false);
    expect(isSignedOutError(new Error('UNAUTHENTICATED'))).toBe(false);
    expect(isSignedOutError(null)).toBe(false);
  });
});
