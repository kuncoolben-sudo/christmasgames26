import assert from 'node:assert/strict';
import { PROTOCOL_VERSION } from '@reindeer/shared';
import { apiOrigins } from '../../../apps/web/build-tools/deployment';
import type { Api } from './classroom';

/**
 * The checks of `npm run smoke:remote` that read a deployed site and a deployed server without playing a game: they
 * are plain functions over (a URL, a response) so that `ops` can test them against a deliberately wrong site.
 */

export interface Fetched {
  status: number;
  headers: Headers;
  text: string;
  ms: number;
}

/**
 * What Node's `fetch` means by "fetch failed": the reason is in `error.cause`. Said in words an owner can act on.
 * `permanent` marks the ones that waiting will not cure (a name that does not exist, a certificate for another name).
 */
export function explainNetworkError(
  error: unknown,
  url: string,
): { text: string; permanent: boolean } {
  const cause = (error as { cause?: { code?: string; message?: string } } | null)?.cause;
  const code = cause?.code ?? '';
  const host = new URL(url).host;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return {
      text: `${host} does not exist (no such name): check the address`,
      permanent: code === 'ENOTFOUND',
    };
  }
  if (code === 'ECONNREFUSED') {
    return { text: `nothing is listening at ${host} (connection refused)`, permanent: false };
  }
  if (/CERT|SSL|TLS|SELF_SIGNED|ERR_TLS/i.test(code)) {
    return {
      text: `${host} has a certificate this machine does not accept (${code})`,
      permanent: true,
    };
  }
  if (
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'ETIMEDOUT' ||
    (error as Error | null)?.name === 'TimeoutError'
  ) {
    return { text: `${host} did not answer in time`, permanent: false };
  }
  const detail = code || cause?.message || (error instanceof Error ? error.message : String(error));
  return { text: `could not reach ${host} (${detail})`, permanent: false };
}

export async function fetchText(url: string, init: RequestInit = {}): Promise<Fetched> {
  const started = performance.now();
  try {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(20_000),
      redirect: 'manual',
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      text,
      ms: performance.now() - started,
    };
  } catch (error) {
    throw new Error(`${url}: ${explainNetworkError(error, url).text}`, { cause: error });
  }
}

/**
 * Waits for a game server to answer `/api/health`. A service on a free plan is put to sleep when nobody uses it and
 * takes up to a minute to wake on the first request, so the first answer is allowed to take that long; a name that does
 * not exist or a certificate that is wrong is reported at once, because waiting will not help. Returns the seconds it took.
 */
export async function waitUntilAwake(
  api: string,
  options: {
    timeoutMs?: number;
    intervalMs?: number;
    /** Called after each failed try, so that a long wait is not silent. */
    onWait?: (seconds: number, reason: string) => void;
  } = {},
): Promise<number> {
  const timeoutMs = options.timeoutMs ?? 90_000;
  const intervalMs = options.intervalMs ?? 3_000;
  const started = Date.now();
  let last: string;
  for (;;) {
    try {
      const response = await fetch(`${api}/api/health`, { signal: AbortSignal.timeout(15_000) });
      await response.arrayBuffer();
      if (response.status === 200) return (Date.now() - started) / 1000;
      last = `${new URL(api).host} answered ${response.status}`;
    } catch (error) {
      const why = explainNetworkError(error, api);
      if (why.permanent) throw new Error(why.text, { cause: error });
      last = why.text;
    }
    if (Date.now() - started + intervalMs > timeoutMs) {
      throw new Error(
        `the game server did not come up within ${String(timeoutMs / 1000)} s: ${last}`,
      );
    }
    options.onWait?.(Math.round((Date.now() - started) / 1000), last);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

const header = (headers: Headers, name: string): string => headers.get(name) ?? '';

/** The security headers every HTML page of the web app must carry (apps/web/vercel.json). */
export function checkPageHeaders(headers: Headers, secure: boolean): void {
  const csp = header(headers, 'content-security-policy');
  for (const directive of [
    "default-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
  ]) {
    assert.ok(
      csp.includes(directive),
      `the Content-Security-Policy header has no \`${directive}\`: "${csp}"`,
    );
  }
  assert.ok(
    !/'unsafe-inline'|'unsafe-eval'/.test(csp),
    `the policy allows unsafe script or style: "${csp}"`,
  );
  assert.equal(header(headers, 'x-content-type-options').toLowerCase(), 'nosniff');
  assert.equal(header(headers, 'x-frame-options').toUpperCase(), 'DENY');
  assert.ok(header(headers, 'referrer-policy') !== '', 'no Referrer-Policy header');
  assert.ok(
    /camera=\(self\)/.test(header(headers, 'permissions-policy')),
    'the Permissions-Policy does not allow the camera for the page itself',
  );
  if (secure) {
    assert.ok(
      /max-age=\d{7,}/.test(header(headers, 'strict-transport-security')),
      'no long Strict-Transport-Security header',
    );
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/**
 * What a browser makes of an attribute value: Vite writes the policy's quotes as `&#39;`, which the HTML parser turns
 * back into `'` before the policy is read, so the check must compare the decoded text, not the raw markup.
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(Number.parseInt(lower.slice(1), 10));
    return NAMED_ENTITIES[lower] ?? whole;
  });
}

/**
 * The page was built to talk to THIS game server: its second policy, in a <meta> tag, names exactly this API's origin
 * (apps/web/build-tools/deployment.ts). A page built without `VITE_API_URL`, or against another server, fails here — which is
 * the mistake that would otherwise show up in front of a class as "cannot connect".
 */
export function checkPageTargetsApi(html: string, apiUrl: string): void {
  const expected = `connect-src 'self' ${apiOrigins(apiUrl).http} ${apiOrigins(apiUrl).ws}`;
  const metas = [...html.matchAll(/<meta\s+[^>]*http-equiv="Content-Security-Policy"[^>]*>/gi)].map(
    (m) => m[0],
  );
  assert.ok(
    metas.length > 0,
    'the page has no narrowing Content-Security-Policy <meta>: it was built without VITE_API_URL, so it would look for the game server on its own address',
  );
  const contents = metas.map((tag) => decodeEntities(/content="([^"]*)"/i.exec(tag)?.[1] ?? ''));
  assert.ok(
    contents.includes(expected),
    `the page is built for another game server.\n  expected: ${expected}\n  found:    ${contents.join(' | ')}`,
  );
  assert.ok(
    html.indexOf(metas[0] ?? '') < html.indexOf('<script'),
    'the narrowing policy comes after a script, so it would not cover it',
  );
}

/** The assets a page loads, found by reading its HTML and then the JavaScript it points to. */
export async function findAssets(
  web: string,
  html: string,
  limit = 60,
): Promise<{ scripts: string[]; wasm: string | null }> {
  const found = new Set<string>();
  const queue: string[] = [];
  // The QR reader's .wasm is named by the vision worker and the reader chunks, so those are read first: a site has
  // dozens of chunks (the 3D scene, the films, the sound) and there is no directory listing to ask for the right one.
  const likely = /vision|worker|reader|opencv/i;
  const add = (path: string): void => {
    const url = new URL(path, `${web}/`).href;
    if (!found.has(url) && url.startsWith(web)) {
      found.add(url);
      if (likely.test(url)) queue.unshift(url);
      else queue.push(url);
    }
  };
  for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)) add(m[1] ?? '');
  let wasm: string | null = null;
  const scripts: string[] = [];
  while (queue.length > 0 && scripts.length < limit && wasm === null) {
    const url = queue.shift() ?? '';
    if (url.endsWith('.wasm')) {
      wasm = url;
      break;
    }
    scripts.push(url);
    const body = await fetchText(url);
    if (body.status !== 200) continue;
    for (const m of body.text.matchAll(/assets\/[\w.-]+\.(?:js|wasm)/g)) add(`/${m[0]}`);
    for (const m of body.text.matchAll(/["'`]\.\/([\w.-]+\.(?:js|wasm))["'`]/g)) {
      add(new URL(m[1] ?? '', url).pathname);
    }
    for (const candidate of [...found])
      if (candidate.endsWith('.wasm') && wasm === null) wasm = candidate;
  }
  return { scripts, wasm };
}

export async function checkWebAssets(
  web: string,
  html: string,
): Promise<{ scripts: number; wasmBytes: number }> {
  const { scripts, wasm } = await findAssets(web, html);
  const main = scripts[0];
  assert.ok(main, 'the page links no script from /assets/');
  const first = await fetchText(main);
  assert.equal(first.status, 200, `${main} answered ${first.status}`);
  assert.match(
    header(first.headers, 'content-type'),
    /javascript/,
    `${main} is served as ${header(first.headers, 'content-type')}`,
  );
  assert.match(
    header(first.headers, 'cache-control'),
    /immutable/,
    `${main} is not cached as immutable: "${header(first.headers, 'cache-control')}"`,
  );
  assert.ok(wasm, 'no .wasm file is referenced by the scripts: the QR reader would not load');
  const response = await fetch(wasm, { signal: AbortSignal.timeout(20_000) });
  assert.equal(response.status, 200, `${wasm} answered ${response.status}`);
  assert.equal(
    response.headers.get('content-type')?.split(';')[0],
    'application/wasm',
    `${wasm} is served as ${response.headers.get('content-type') ?? 'nothing'}: the browser cannot compile it while it downloads, and the QR reader fails`,
  );
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.deepEqual(
    [...bytes.slice(0, 4)],
    [0x00, 0x61, 0x73, 0x6d],
    'the .wasm file does not start with the WebAssembly magic number',
  );
  return { scripts: scripts.length, wasmBytes: bytes.length };
}

/** Deep links must give the app (a single-page application), not a 404 page of the host. */
export async function checkDeepLinks(web: string, paths: readonly string[]): Promise<void> {
  for (const path of paths) {
    const page = await fetchText(`${web}${path}`);
    assert.equal(page.status, 200, `${path} answered ${page.status}`);
    assert.match(
      header(page.headers, 'content-type'),
      /text\/html/,
      `${path} is served as ${header(page.headers, 'content-type')}`,
    );
    assert.match(page.text, /<div id="root"><\/div>/, `${path} does not return the app's page`);
  }
}

/** The game server: reachable, the right protocol, on a real database, and strict about who may call it. */
export async function checkServer(
  api: Api,
  webOrigin: string,
  secure: boolean,
): Promise<{ version: string; uptimeSec: number }> {
  const health = await api.request<{
    status: string;
    protocol: number;
    version: string;
    uptimeSec: number;
  }>('GET', '/api/health', {
    origin: null,
  });
  assert.equal(health.status, 200, `/api/health answered ${health.status}`);
  assert.equal(health.body.status, 'ok');
  assert.equal(
    health.body.protocol,
    PROTOCOL_VERSION,
    `the server speaks protocol ${String(health.body.protocol)}, this checkout expects ${PROTOCOL_VERSION}: the server and the web app are from different versions`,
  );
  assert.equal(
    header(health.headers, 'x-powered-by'),
    '',
    'the server announces what it runs on (X-Powered-By)',
  );
  assert.equal(header(health.headers, 'x-content-type-options').toLowerCase(), 'nosniff');
  if (secure)
    assert.ok(
      /max-age=\d+/.test(header(health.headers, 'strict-transport-security')),
      'no Strict-Transport-Security on the API',
    );

  const ready = await api.request<{ status: string; store: string; persistence: string }>(
    'GET',
    '/api/ready',
    { origin: null },
  );
  assert.equal(
    ready.status,
    200,
    `/api/ready answered ${ready.status}: the database is not reachable`,
  );
  assert.equal(
    ready.body.store,
    'postgres',
    `the server runs on the "${ready.body.store}" store: lessons would not survive a restart`,
  );
  assert.equal(ready.body.persistence, 'ok');

  // who may call the API from a browser: the web app, and nobody else
  const allowed = await api.request('OPTIONS', '/api/auth/login', {
    origin: webOrigin,
    headers: {
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  assert.equal(
    allowed.headers.get('access-control-allow-origin'),
    webOrigin,
    `the API does not allow the web app's origin ${webOrigin} (PUBLIC_WEB_ORIGINS)`,
  );
  const stranger = await api.request('OPTIONS', '/api/auth/login', {
    origin: 'https://not-the-game.example',
    headers: {
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  assert.equal(
    stranger.headers.get('access-control-allow-origin'),
    null,
    'the API allows an origin it should not',
  );
  const socketAllowed = await api.request('GET', '/socket.io/?EIO=4&transport=polling', {
    origin: webOrigin,
  });
  assert.equal(
    socketAllowed.status,
    200,
    `the Socket.IO endpoint answered ${socketAllowed.status} to the web app's origin`,
  );
  const socketStranger = await api.request('GET', '/socket.io/?EIO=4&transport=polling', {
    origin: 'https://not-the-game.example',
  });
  assert.notEqual(
    socketStranger.status,
    200,
    'the Socket.IO endpoint answers a page from another origin',
  );
  return { version: health.body.version, uptimeSec: health.body.uptimeSec };
}
