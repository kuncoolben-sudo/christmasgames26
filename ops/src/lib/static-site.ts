import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT } from './proc';

/**
 * A stand-in for Vercel, to test the deployed-site checks (`npm run smoke:remote`) without an account: it serves a
 * built single-page app (`apps/web/dist`) and applies the rules of `apps/web/vercel.json` — the headers per path and
 * the catch-all rewrite to `index.html` — read from that same file, so a change to the file changes what the test
 * sees. It is NOT Vercel: caching, compression, HTTP/2 and the real routing engine are Vercel's own, which is why the
 * smoke test also exists to be run against the real site.
 */

export interface HeaderRule {
  source: string;
  headers: Array<{ key: string; value: string }>;
}

export interface SiteConfig {
  headers: HeaderRule[];
  rewrites: Array<{ source: string; destination: string }>;
}

export const VERCEL_JSON = path.join(ROOT, 'apps', 'web', 'vercel.json');

export function readSiteConfig(file: string = VERCEL_JSON): SiteConfig {
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<SiteConfig>;
  return { headers: parsed.headers ?? [], rewrites: parsed.rewrites ?? [] };
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * `source` patterns in vercel.json are path-to-regexp. Only the shape this project uses is supported — literal
 * segments and `(.*)` — and anything else throws, so that a rule added to the file cannot be silently ignored here.
 */
export function sourceToRegExp(source: string): RegExp {
  if (!/^(\/[\w.-]+)*\/\(\.\*\)$/.test(source)) {
    throw new Error(
      `vercel.json source "${source}" uses syntax ops/src/lib/static-site.ts does not understand`,
    );
  }
  const literal = source.slice(0, -'(.*)'.length).replace(/[.]/g, '\\.');
  return new RegExp(`^${literal}(.*)$`);
}

export interface StaticSiteOptions {
  root: string;
  /** Defaults to apps/web/vercel.json. Tests pass a damaged copy to prove that the checks notice. */
  config?: SiteConfig;
  /** Overrides the Content-Type of an extension (`{ '.wasm': 'application/octet-stream' }`). */
  mime?: Record<string, string>;
  /** Port 0 (the default) picks a free one. */
  port?: number;
}

export interface StaticSite {
  url: string;
  port: number;
  /** The paths requested so far (for a test that wants to know what the checks read). */
  requests: string[];
  close(): Promise<void>;
}

export function startStaticSite(options: StaticSiteOptions): Promise<StaticSite> {
  const config = options.config ?? readSiteConfig();
  const headerRules = config.headers.map((rule) => ({
    pattern: sourceToRegExp(rule.source),
    headers: rule.headers,
  }));
  const rewrites = config.rewrites.map((rule) => ({
    pattern: sourceToRegExp(rule.source),
    destination: rule.destination,
  }));
  const mime = { ...MIME, ...(options.mime ?? {}) };
  const requests: string[] = [];

  const server = http.createServer((request, response) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    requests.push(pathname);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    // An existing file first, then the rewrites, like Vercel (the filesystem has priority over a catch-all).
    const inside = (candidate: string): string | null => {
      const resolved = path.join(options.root, candidate);
      const relative = path.relative(options.root, resolved);
      return relative.startsWith('..') || path.isAbsolute(relative) ? null : resolved;
    };
    let file = inside(pathname);
    if (file === null) {
      response.writeHead(403).end();
      return;
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      const rewrite = rewrites.find((rule) => rule.pattern.test(pathname));
      file = rewrite ? inside(rewrite.destination) : null;
      if (file === null || !existsSync(file) || !statSync(file).isFile()) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('The page could not be found\n');
        return;
      }
    }

    const headers: Record<string, string> = {};
    for (const rule of headerRules) {
      if (!rule.pattern.test(pathname)) continue;
      for (const { key, value } of rule.headers) headers[key] = value;
    }
    headers['Content-Type'] = mime[path.extname(file)] ?? 'application/octet-stream';
    headers['Content-Length'] = String(statSync(file).size);
    response.writeHead(200, headers);
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).pipe(response);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${port}`,
        port,
        requests,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}
