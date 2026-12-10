import { describe, expect, it } from 'vitest';
import { describeConnection } from './connection-status';

describe('describeConnection', () => {
  const base = { networkOnline: true, view: null } as const;

  it('shows the browser being offline before anything else', () => {
    expect(
      describeConnection({ status: 'connected', networkOnline: false, view: {} }),
    ).toMatchObject({
      tone: 'error',
      label: 'connection.offline',
    });
  });

  it('distinguishes syncing (connected, no snapshot yet) from live', () => {
    expect(describeConnection({ ...base, status: 'connected' }).label).toBe('connection.syncing');
    expect(describeConnection({ ...base, status: 'connected', view: {} })).toMatchObject({
      tone: 'ok',
      label: 'connection.connected',
    });
  });

  it.each([
    ['connecting', 'info', 'connection.connecting'],
    ['reconnecting', 'warn', 'connection.reconnecting'],
    ['stopped', 'error', 'connection.stopped'],
    ['idle', 'neutral', 'connection.idle'],
  ] as const)('%s → %s tone, label %s', (status, tone, label) => {
    expect(describeConnection({ ...base, status })).toMatchObject({ tone, label });
  });
});
