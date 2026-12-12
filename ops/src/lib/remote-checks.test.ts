import http from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROTOCOL_VERSION } from '@reindeer/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Api } from './classroom';
import { freePort } from './net';
import {
  checkDeepLinks,
  checkPageHeaders,
  checkPageTargetsApi,
  checkServer,
  checkWebAssets,
  decodeEntities,
  explainNetworkError,
  waitUntilAwake,
} from './remote-checks';
import {
  readSiteConfig,
  sourceToRegExp,
  startStaticSite,
  type SiteConfig,
  type StaticSite,
} from './static-site';

/**
 * The remote smoke test can only be run against the real Vercel and Render once the owner has deployed them, so what
 * it checks has to be proved here on deliberately wrong sites: every check must pass on a correct deployment and fail,
 * with a message that says what is wrong, on each way a deployment can be wrong.
 */

const API = 'https://reindeer-race-api.example.test';
const POLICY = `connect-src 'self' ${API} wss://reindeer-race-api.example.test`;
/** The way Vite writes the policy into the page: the quotes become character references. */
const escaped = (text: string): string => text.replace(/'/g, '&#39;');
const META = `<meta http-equiv="Content-Security-Policy" content="${escaped(POLICY)}">`;
const PAGE = `<!doctype html><html><head>${META}<script type="module" src="/assets/index-aaa.js"></script></head><body><div id="root"></div></body></html>`;
const WASM = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

const clone = (config: SiteConfig): SiteConfig => JSON.parse(JSON.stringify(config)) as SiteConfig;

describe('decodeEntities', () => {
  it('turns what an HTML parser would turn back', () => {
    expect(decodeEntities('&#39;self&#39; &amp; &quot;x&quot; &lt;&gt; &#x27;')).toBe(
      `'self' & "x" <> '`,
    );
  });
  it('leaves an unknown name alone', () => {
    expect(decodeEntities('a &nope; b')).toBe('a &nope; b');
  });
});

describe('the page headers', () => {
  const rule = readSiteConfig().headers.find((r) => r.source === '/(.*)');
  const real = Object.fromEntries((rule?.headers ?? []).map(({ key, value }) => [key, value]));
  const headers = (change: Record<string, string | null> = {}): Headers => {
    const merged: Record<string, string> = { ...real };
    for (const [key, value] of Object.entries(change)) {
      if (value === null) delete merged[key];
      else merged[key] = value;
    }
    return new Headers(merged);
  };

  it('pass with the headers of apps/web/vercel.json', () => {
    expect(() => checkPageHeaders(headers(), true)).not.toThrow();
  });

  it('need no Strict-Transport-Security on a plain-http test site', () => {
    expect(() =>
      checkPageHeaders(headers({ 'Strict-Transport-Security': null }), false),
    ).not.toThrow();
  });

  const policy = real['Content-Security-Policy'] ?? '';
  const wrong: Array<[string, Record<string, string | null>, RegExp]> = [
    ['no policy', { 'Content-Security-Policy': null }, /default-src/],
    [
      'inline scripts allowed',
      {
        'Content-Security-Policy': policy.replace(
          "script-src 'self'",
          "script-src 'unsafe-inline'",
        ),
      },
      /unsafe/,
    ],
    [
      'eval allowed',
      { 'Content-Security-Policy': `${policy}; script-src 'unsafe-eval'` },
      /unsafe/,
    ],
    [
      'framing allowed',
      { 'Content-Security-Policy': policy.replace("frame-ancestors 'none'", '') },
      /frame-ancestors/,
    ],
    ['no nosniff', { 'X-Content-Type-Options': null }, /nosniff|expected/i],
    ['framing by the same site', { 'X-Frame-Options': 'SAMEORIGIN' }, /DENY|expected/i],
    ['no referrer policy', { 'Referrer-Policy': null }, /Referrer-Policy/],
    [
      'camera forbidden to the page itself (the scanner could not open it)',
      { 'Permissions-Policy': 'camera=()' },
      /camera/,
    ],
    ['no HSTS', { 'Strict-Transport-Security': null }, /Strict-Transport-Security/],
    [
      'a one-day HSTS',
      { 'Strict-Transport-Security': 'max-age=86400' },
      /Strict-Transport-Security/,
    ],
  ];
  it.each(wrong)('fail on a page with %s', (_name, change, message) => {
    expect(() => checkPageHeaders(headers(change), true)).toThrow(message);
  });
});

describe('the page was built for this game server', () => {
  it('passes for the right server, with the quotes written as Vite writes them', () => {
    expect(() => checkPageTargetsApi(PAGE, API)).not.toThrow();
    expect(() => checkPageTargetsApi(`${PAGE}\n`, `${API}/`)).not.toThrow();
  });

  it('fails for another server', () => {
    expect(() => checkPageTargetsApi(PAGE, 'https://another.example.test')).toThrow(
      /built for another game server/,
    );
  });

  it('fails for the same host over another scheme', () => {
    expect(() => checkPageTargetsApi(PAGE, 'http://reindeer-race-api.example.test')).toThrow(
      /another game server/,
    );
  });

  it('fails for a page built without VITE_API_URL (no policy tag)', () => {
    expect(() => checkPageTargetsApi(PAGE.replace(META, ''), API)).toThrow(
      /no narrowing Content-Security-Policy/,
    );
  });

  it('fails when the tag comes after a script, which it would not cover', () => {
    const late = PAGE.replace(META, '').replace('</head>', `${META}</head>`);
    expect(() => checkPageTargetsApi(late, API)).toThrow(/after a script/);
  });

  it('fails when the tag allows a third origin besides the server', () => {
    const wide = PAGE.replace(escaped(POLICY), escaped(`${POLICY} https://elsewhere.example.test`));
    expect(() => checkPageTargetsApi(wide, API)).toThrow(/built for another game server/);
  });
});

describe('the files of the web app', () => {
  let dir = '';
  const sites: StaticSite[] = [];

  /** A built web app, as small as one can be that still has a script, a worker chunk, a .wasm and the page. */
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'reindeer-remote-checks-'));
    mkdirSync(path.join(dir, 'assets'));
    writeFileSync(path.join(dir, 'index.html'), PAGE);
    writeFileSync(
      path.join(dir, 'assets', 'index-aaa.js'),
      'const w = `/assets/vision.worker-bbb.js`; export default w;',
    );
    writeFileSync(
      path.join(dir, 'assets', 'vision.worker-bbb.js'),
      'const wasm = `/assets/zxing_reader-ccc.wasm`; export default wasm;',
    );
    writeFileSync(path.join(dir, 'assets', 'zxing_reader-ccc.wasm'), WASM);
  });
  afterAll(async () => {
    await Promise.all(sites.map((s) => s.close()));
    rmSync(dir, { recursive: true, force: true });
  });

  const serve = async (
    change: (config: SiteConfig) => void = () => undefined,
    mime: Record<string, string> = {},
    root: string = dir,
  ): Promise<StaticSite> => {
    const config = clone(readSiteConfig());
    change(config);
    const site = await startStaticSite({ root, config, mime });
    sites.push(site);
    return site;
  };
  const assets = async (site: StaticSite): Promise<ReturnType<typeof checkWebAssets>> =>
    checkWebAssets(site.url, PAGE);

  it('are correct on a site that follows vercel.json', async () => {
    const site = await serve();
    await expect(assets(site)).resolves.toEqual({ scripts: 2, wasmBytes: WASM.length });
    await expect(checkDeepLinks(site.url, ['/teacher', '/display', '/scanner'])).resolves.toBe(
      undefined,
    );
  });

  it('fail when scripts are not cached as immutable', async () => {
    const site = await serve((config) => {
      config.headers = config.headers.filter((rule) => rule.source !== '/assets/(.*)');
    });
    await expect(assets(site)).rejects.toThrow(/not cached as immutable/);
  });

  it('fail when the .wasm is served as a download (octet-stream)', async () => {
    const site = await serve(undefined, { '.wasm': 'application/octet-stream' });
    await expect(assets(site)).rejects.toThrow(/application\/octet-stream/);
  });

  it('fail when scripts are served as plain text', async () => {
    const site = await serve(undefined, { '.js': 'text/plain' });
    await expect(assets(site)).rejects.toThrow(/served as text\/plain/);
  });

  it('fail when the .wasm is not a WebAssembly module (a host answering with its own page)', async () => {
    const other = mkdtempSync(path.join(os.tmpdir(), 'reindeer-remote-checks-'));
    try {
      mkdirSync(path.join(other, 'assets'));
      writeFileSync(path.join(other, 'index.html'), PAGE);
      writeFileSync(path.join(other, 'assets', 'index-aaa.js'), '`/assets/zxing_reader-ccc.wasm`');
      writeFileSync(path.join(other, 'assets', 'zxing_reader-ccc.wasm'), '<html>not found</html>');
      const site = await serve(undefined, {}, other);
      await expect(assets(site)).rejects.toThrow(/WebAssembly magic number/);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it('fail when no script names a .wasm at all', async () => {
    const other = mkdtempSync(path.join(os.tmpdir(), 'reindeer-remote-checks-'));
    try {
      mkdirSync(path.join(other, 'assets'));
      writeFileSync(path.join(other, 'index.html'), PAGE);
      writeFileSync(path.join(other, 'assets', 'index-aaa.js'), 'export default 1;');
      const site = await serve(undefined, {}, other);
      await expect(assets(site)).rejects.toThrow(/no \.wasm file is referenced/);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it("fail when a deep link gives the host's 404 (no rewrite to index.html)", async () => {
    const site = await serve((config) => {
      config.rewrites = [];
    });
    await expect(checkDeepLinks(site.url, ['/teacher'])).rejects.toThrow(/\/teacher answered 404/);
  });

  it('fail when a deep link gives something that is not the app', async () => {
    const other = mkdtempSync(path.join(os.tmpdir(), 'reindeer-remote-checks-'));
    try {
      writeFileSync(path.join(other, 'index.html'), '<html><body>Welcome to nginx!</body></html>');
      const site = await serve(undefined, {}, other);
      await expect(checkDeepLinks(site.url, ['/display'])).rejects.toThrow(
        /does not return the app's page/,
      );
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });
});

describe('the static-site stand-in', () => {
  it('reads the two source shapes vercel.json uses', () => {
    expect(sourceToRegExp('/(.*)').test('/teacher')).toBe(true);
    expect(sourceToRegExp('/assets/(.*)').test('/assets/a.js')).toBe(true);
    expect(sourceToRegExp('/assets/(.*)').test('/audio/a.ogg')).toBe(false);
  });
  it('refuses a rule it would otherwise ignore silently', () => {
    expect(() => sourceToRegExp('/:path*')).toThrow(/does not understand/);
    expect(() => sourceToRegExp('/(a|b)')).toThrow(/does not understand/);
  });
});

// ---- the game server ----------------------------------------------------------------------------------------------

const WEB = 'https://reindeer-race.example.test';

interface FakeApiOptions {
  protocol?: number;
  store?: string;
  persistence?: string;
  poweredBy?: boolean;
  hsts?: boolean;
  /** Which browser origins the server allows: the web app only (correct), anyone, or nobody. */
  cors?: 'web' | 'any' | 'none';
  readyStatus?: number;
}

/** A server that answers like the real one for the four requests `checkServer` makes, with one fault at a time. */
function fakeApi(options: FakeApiOptions = {}): Promise<{ url: string; close(): Promise<void> }> {
  const cors = options.cors ?? 'web';
  const server = http.createServer((request, response) => {
    const origin = request.headers.origin ?? '';
    const allowed = cors === 'any' ? origin !== '' : cors === 'web' && origin === WEB;
    const base: Record<string, string> = { 'X-Content-Type-Options': 'nosniff' };
    if (options.poweredBy) base['X-Powered-By'] = 'Express';
    if (options.hsts !== false) base['Strict-Transport-Security'] = 'max-age=63072000';
    const json = (status: number, body: unknown): void => {
      response.writeHead(status, { ...base, 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (request.method === 'OPTIONS' && url.pathname === '/api/auth/login') {
      response.writeHead(204, allowed ? { ...base, 'Access-Control-Allow-Origin': origin } : base);
      response.end();
    } else if (url.pathname === '/api/health') {
      json(200, {
        status: 'ok',
        protocol: options.protocol ?? PROTOCOL_VERSION,
        version: '1.2.3',
        uptimeSec: 7,
      });
    } else if (url.pathname === '/api/ready') {
      json(options.readyStatus ?? 200, {
        status: 'ok',
        store: options.store ?? 'postgres',
        persistence: options.persistence ?? 'ok',
      });
    } else if (url.pathname.startsWith('/socket.io/')) {
      response.writeHead(origin === '' || allowed ? 200 : 403, base);
      response.end('0{}');
    } else {
      json(404, { error: 'not found' });
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

describe('the game server', () => {
  const run = async (
    options: FakeApiOptions,
    secure = true,
  ): Promise<{ version: string; uptimeSec: number }> => {
    const api = await fakeApi(options);
    try {
      return await checkServer(new Api(api.url, WEB), WEB, secure);
    } finally {
      await api.close();
    }
  };

  it('is accepted when it is what docs/DEPLOYMENT.md describes', async () => {
    await expect(run({})).resolves.toEqual({ version: '1.2.3', uptimeSec: 7 });
  });

  const wrong: Array<[string, FakeApiOptions, RegExp]> = [
    ['a protocol from another release', { protocol: PROTOCOL_VERSION + 1 }, /different versions/],
    ['the in-memory store (lessons lost on a restart)', { store: 'memory' }, /"memory" store/],
    ['a database it cannot reach', { readyStatus: 503 }, /database is not reachable/],
    ['a write queue that is not ok', { persistence: 'degraded' }, /degraded|expected/],
    ['an X-Powered-By header', { poweredBy: true }, /X-Powered-By/],
    ['no HSTS', { hsts: false }, /Strict-Transport-Security/],
    [
      'CORS for nobody (PUBLIC_WEB_ORIGINS not set)',
      { cors: 'none' },
      /does not allow the web app's origin/,
    ],
    ['CORS for everybody', { cors: 'any' }, /allows an origin it should not/],
  ];
  it.each(wrong)('is refused with %s', async (_name, options, message) => {
    await expect(run(options)).rejects.toThrow(message);
  });
});

describe('reaching a server that is not there yet', () => {
  const failure = (code: string): Error =>
    Object.assign(new TypeError('fetch failed'), { cause: { code } });

  it('says what each network failure means, and which ones waiting cannot cure', () => {
    const url = 'https://reindeer-race-api.example.test';
    expect(explainNetworkError(failure('ENOTFOUND'), url)).toMatchObject({
      text: expect.stringMatching(/does not exist/) as string,
      permanent: true,
    });
    expect(explainNetworkError(failure('ECONNREFUSED'), url)).toMatchObject({
      text: expect.stringMatching(/nothing is listening/) as string,
      permanent: false,
    });
    expect(explainNetworkError(failure('ERR_TLS_CERT_ALTNAME_INVALID'), url)).toMatchObject({
      text: expect.stringMatching(/certificate/) as string,
      permanent: true,
    });
    expect(explainNetworkError(failure('UND_ERR_CONNECT_TIMEOUT'), url)).toMatchObject({
      text: expect.stringMatching(/did not answer in time/) as string,
      permanent: false,
    });
    expect(explainNetworkError(new Error('boom'), url).text).toMatch(/could not reach .*boom/);
  });

  it('waits out a sleeping service and reports how long the first answer took', async () => {
    let calls = 0;
    const server = http.createServer((_request, response) => {
      calls += 1;
      response.writeHead(calls < 3 ? 503 : 200).end('{}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    try {
      const seconds = await waitUntilAwake(`http://127.0.0.1:${port}`, {
        timeoutMs: 5_000,
        intervalMs: 20,
      });
      expect(calls).toBe(3);
      expect(seconds).toBeGreaterThanOrEqual(0.03);
      expect(seconds).toBeLessThan(2);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('gives up with the last reason when the server never comes up', async () => {
    const server = http.createServer((_request, response) => response.writeHead(503).end());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    try {
      await expect(
        waitUntilAwake(`http://127.0.0.1:${port}`, { timeoutMs: 200, intervalMs: 50 }),
      ).rejects.toThrow(/did not come up within .*answered 503/);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('reports a refused connection once the time is up, naming the cause', async () => {
    const port = await freePort();
    await expect(
      waitUntilAwake(`http://127.0.0.1:${port}`, { timeoutMs: 150, intervalMs: 40 }),
    ).rejects.toThrow(new RegExp(`nothing is listening at 127\\.0\\.0\\.1:${port}`));
  });

  it('reports a name that does not exist at once, without waiting', async () => {
    const started = Date.now();
    await expect(
      waitUntilAwake('https://no-such-host.invalid', { timeoutMs: 60_000, intervalMs: 5_000 }),
    ).rejects.toThrow(/does not exist/);
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
