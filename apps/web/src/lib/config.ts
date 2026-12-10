/** Where the game server (Express + Socket.IO) lives. Resolved once at start-up. */

export interface ApiBaseInput {
  /** `VITE_API_URL`, if the build or `.env.local` set it. */
  configured: string | undefined;
  /** `import.meta.env.DEV` */
  dev: boolean;
  location: Pick<Location, 'protocol' | 'hostname' | 'origin'>;
}

/**
 * - Explicit `VITE_API_URL` always wins (production: the Render URL).
 * - In development the server runs on port 8787 of the same host as the page, so a phone opening the dev server
 *   through the laptop's LAN address talks to that laptop rather than to its own `localhost`.
 * - Otherwise assume the API is served from the page's own origin.
 */
export function resolveApiBaseUrl(input: ApiBaseInput): string {
  const configured = input.configured?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (input.dev) return `${input.location.protocol}//${input.location.hostname}:8787`;
  return input.location.origin;
}

export const API_BASE_URL = resolveApiBaseUrl({
  configured: import.meta.env.VITE_API_URL,
  dev: import.meta.env.DEV,
  location: window.location,
});

/** Socket.IO engine path (the default; the server does not override it). */
export const SOCKET_PATH = '/socket.io';
