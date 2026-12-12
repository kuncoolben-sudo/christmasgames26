import { describe, expect, it } from 'vitest';
import type { IndexHtmlTransformHook, Plugin } from 'vite';
import {
  apiOrigins,
  assertDeployable,
  connectSrcFor,
  narrowConnectSrc,
} from '../build-tools/deployment';

describe('apiOrigins', () => {
  it('gives the https and wss origin of the game server, whatever path or slash follows', () => {
    expect(apiOrigins('https://reindeer-race-api.onrender.com')).toEqual({
      http: 'https://reindeer-race-api.onrender.com',
      ws: 'wss://reindeer-race-api.onrender.com',
    });
    expect(apiOrigins('https://api.example.com/')).toEqual({
      http: 'https://api.example.com',
      ws: 'wss://api.example.com',
    });
    expect(apiOrigins('https://api.example.com:8443/some/path?x=1')).toEqual({
      http: 'https://api.example.com:8443',
      ws: 'wss://api.example.com:8443',
    });
  });

  it('accepts plain http for a local test and then uses ws', () => {
    expect(apiOrigins('http://127.0.0.1:8787')).toEqual({
      http: 'http://127.0.0.1:8787',
      ws: 'ws://127.0.0.1:8787',
    });
  });

  it('refuses what is not an http(s) URL', () => {
    expect(() => apiOrigins('reindeer.onrender.com')).toThrow(/not a URL/);
    expect(() => apiOrigins('ftp://example.com')).toThrow(/https:\/\//);
    expect(() => apiOrigins('javascript:alert(1)')).toThrow(/https:\/\//);
  });
});

describe('connectSrcFor', () => {
  it('allows the page itself and exactly the game server, over HTTP and over WebSocket', () => {
    expect(connectSrcFor('https://api.example.com')).toBe(
      "connect-src 'self' https://api.example.com wss://api.example.com",
    );
  });

  it('never opens up to a whole scheme or to anything with a wildcard', () => {
    const policy = connectSrcFor('https://api.example.com');
    expect(policy).not.toMatch(/\s(https|wss|http|ws):(\s|$)/);
    expect(policy).not.toContain('*');
    expect(policy).not.toContain("'unsafe");
  });
});

describe('assertDeployable', () => {
  it('lets a build outside Vercel go ahead with or without an API address', () => {
    expect(() => assertDeployable({})).not.toThrow();
    expect(() => assertDeployable({ VITE_API_URL: 'http://localhost:8787' })).not.toThrow();
  });

  it('stops a Vercel build that has no address for the game server, and says where to set it', () => {
    expect(() => assertDeployable({ VERCEL: '1' })).toThrow(/VITE_API_URL is not set.*Vercel/s);
    expect(() => assertDeployable({ VERCEL: '1', VITE_API_URL: '   ' })).toThrow(/not set/);
  });

  it('stops a Vercel build whose game server is not https', () => {
    expect(() => assertDeployable({ VERCEL: '1', VITE_API_URL: 'http://api.example.com' })).toThrow(
      /must start with https/,
    );
    expect(() => assertDeployable({ VERCEL: '1', VITE_API_URL: 'api.example.com' })).toThrow(
      /https/,
    );
  });

  it('lets a Vercel build with an https address go ahead', () => {
    expect(() =>
      assertDeployable({ VERCEL: '1', VITE_API_URL: 'https://reindeer-race-api.onrender.com' }),
    ).not.toThrow();
  });
});

describe('narrowConnectSrc', () => {
  const transform = (plugin: Plugin): unknown => {
    const hook = plugin.transformIndexHtml as IndexHtmlTransformHook | undefined;
    if (typeof hook !== 'function') throw new Error('the plugin has no transformIndexHtml hook');
    return (hook as unknown as (html: string) => unknown)('<html></html>');
  };

  it('puts the narrowing policy first in <head> of a production build', () => {
    const plugin = narrowConnectSrc('https://api.example.com');
    expect(plugin.apply).toBe('build');
    expect(transform(plugin)).toEqual([
      {
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: "connect-src 'self' https://api.example.com wss://api.example.com",
        },
        injectTo: 'head-prepend',
      },
    ]);
  });

  it('adds nothing when the build has no API address (the page then talks to its own origin)', () => {
    expect(transform(narrowConnectSrc(undefined))).toEqual([]);
    expect(transform(narrowConnectSrc('  '))).toEqual([]);
  });

  it('lets the build fail on an address that is not a URL', () => {
    expect(() => narrowConnectSrc('not a url')).toThrow(/not a URL/);
  });
});
