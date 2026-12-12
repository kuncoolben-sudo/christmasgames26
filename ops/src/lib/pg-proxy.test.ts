import { describe, expect, it } from 'vitest';
import { PROTOCOL_3_0, errorResponse, parseStartupMessage } from './pg-proxy';

/** The StartupMessage node-postgres sends: length, protocol 3.0, `key\0value\0` pairs, a closing NUL. */
function startup(params: Record<string, string>): Buffer {
  const body = Buffer.concat([
    ...Object.entries(params).flatMap(([k, v]) => [Buffer.from(`${k}\0`), Buffer.from(`${v}\0`)]),
    Buffer.from([0]),
  ]);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(body.length + 8, 0);
  header.writeUInt32BE(PROTOCOL_3_0, 4);
  return Buffer.concat([header, body]);
}

describe('parseStartupMessage', () => {
  it('reads every parameter', () => {
    const message = startup({
      user: 'postgres.abc',
      database: 'postgres',
      statement_timeout: '15000',
    });
    expect(parseStartupMessage(message)).toEqual({
      protocol: PROTOCOL_3_0,
      params: { user: 'postgres.abc', database: 'postgres', statement_timeout: '15000' },
    });
  });

  it('refuses anything that is not a version 3.0 start-up message', () => {
    expect(parseStartupMessage(Buffer.from([0, 0, 0, 8, 4, 210, 22, 47]))).toBeNull(); // SSLRequest
    expect(parseStartupMessage(Buffer.alloc(3))).toBeNull();
    const truncated = startup({ user: 'a' }).subarray(0, 12);
    expect(parseStartupMessage(truncated)).toBeNull();
  });
});

describe('errorResponse', () => {
  it('is a well-formed FATAL ErrorResponse carrying the message and the SQLSTATE', () => {
    const response = errorResponse('unsupported startup parameter: statement_timeout');
    expect(response.toString('latin1', 0, 1)).toBe('E');
    expect(response.readInt32BE(1)).toBe(response.length - 1);
    const text = response.toString('utf8');
    expect(text).toContain('SFATAL');
    expect(text).toContain('C08P01');
    expect(text).toContain('Munsupported startup parameter: statement_timeout');
    expect(response.at(-1)).toBe(0);
  });
});
