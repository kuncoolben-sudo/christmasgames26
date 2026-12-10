import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from './config';

const PAGE = { protocol: 'http:', hostname: '192.168.1.20', origin: 'http://192.168.1.20:5173' };

describe('resolveApiBaseUrl', () => {
  it('prefers the configured URL and strips trailing slashes', () => {
    expect(
      resolveApiBaseUrl({ configured: ' https://api.example.com// ', dev: false, location: PAGE }),
    ).toBe('https://api.example.com');
  });

  it('in development talks to port 8787 of the same host, so a phone reaches the laptop', () => {
    expect(resolveApiBaseUrl({ configured: undefined, dev: true, location: PAGE })).toBe(
      'http://192.168.1.20:8787',
    );
  });

  it('treats a blank setting as unset', () => {
    expect(resolveApiBaseUrl({ configured: '  ', dev: true, location: PAGE })).toBe(
      'http://192.168.1.20:8787',
    );
  });

  it('otherwise assumes the API is served from the page origin', () => {
    expect(
      resolveApiBaseUrl({
        configured: undefined,
        dev: false,
        location: { ...PAGE, origin: 'https://game.example.com' },
      }),
    ).toBe('https://game.example.com');
  });
});
