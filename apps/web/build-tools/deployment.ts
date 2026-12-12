import type { Plugin } from 'vite';

/**
 * What the production build of the web app has to know about the game server (docs/DEPLOYMENT.md §2, docs/SECURITY.md §6).
 *
 * The page is served by Vercel and talks to a DIFFERENT origin, the Render service, over REST and Socket.IO. The
 * Content-Security-Policy that Vercel sends (`vercel.json`) cannot name that origin — a static header knows no
 * environment variables — so it has to allow `https:` and `wss:` as a whole. This module narrows it at build time:
 * the build puts a second policy, in a <meta> tag, that allows exactly the one API origin. A browser enforces every
 * policy it is given, so the effective `connect-src` is the intersection of the two: the page, the API, nothing else.
 * Script injected by an attacker then has nowhere to send what it reads.
 */

export interface ApiOrigins {
  http: string;
  ws: string;
}

/** The HTTP and WebSocket origins of the game server, from the `VITE_API_URL` the build was given. */
export function apiOrigins(apiUrl: string): ApiOrigins {
  let url: URL;
  try {
    url = new URL(apiUrl);
  } catch {
    throw new Error(`VITE_API_URL is not a URL: "${apiUrl}"`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(
      `VITE_API_URL must start with https:// (or http:// for a local test), got "${apiUrl}"`,
    );
  }
  const secure = url.protocol === 'https:';
  return { http: url.origin, ws: `${secure ? 'wss' : 'ws'}://${url.host}` };
}

/**
 * The `connect-src` directive for a page whose game server is at `apiUrl`. Safari does not let `https://host` stand
 * for `wss://host`, so both are listed.
 */
export function connectSrcFor(apiUrl: string): string {
  const { http, ws } = apiOrigins(apiUrl);
  return `connect-src 'self' ${http} ${ws}`;
}

/**
 * A build that runs on Vercel without `VITE_API_URL` would ship a site that looks for its game server on Vercel itself
 * and finds nothing — an error a teacher would meet in front of a class. Better that the build fails, saying why.
 * Anywhere else (a laptop, CI) the variable is optional: the app then talks to its own origin.
 */
export function assertDeployable(env: {
  VERCEL?: string | undefined;
  VITE_API_URL?: string | undefined;
}): void {
  if (!env.VERCEL) return;
  const apiUrl = env.VITE_API_URL?.trim();
  if (!apiUrl) {
    throw new Error(
      'VITE_API_URL is not set. Add it in the Vercel project settings (Environment Variables) as the address of the ' +
        'game server, e.g. https://reindeer-race-api.onrender.com, and redeploy. (docs/DEPLOYMENT.md §2)',
    );
  }
  if (!apiUrl.startsWith('https://')) {
    throw new Error(
      `VITE_API_URL must start with https:// on Vercel (a page served over https may not talk to http), got "${apiUrl}".`,
    );
  }
  apiOrigins(apiUrl); // also rejects what is not a URL
}

/** Adds the narrowing policy, first in <head> so that it applies to everything that follows. */
export function narrowConnectSrc(apiUrl: string | undefined): Plugin {
  const content = apiUrl?.trim() ? connectSrcFor(apiUrl) : null;
  return {
    name: 'reindeer:narrow-connect-src',
    apply: 'build',
    transformIndexHtml() {
      if (content === null) return [];
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}
