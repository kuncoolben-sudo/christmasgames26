import { describe, expect, it } from 'vitest';
import { SCAN_PAYLOAD_MAX_LENGTH, scanCheckRequestSchema, scanCheckResultSchema } from './scan';
import { ALLOWED_CLIENT_EVENTS } from './events';
import { ERROR_CODES, HTTP_STATUS_BY_CODE } from '../errors';

describe('scan:check contract', () => {
  it('accepts a payload string and nothing else', () => {
    expect(scanCheckRequestSchema.safeParse({ payload: 'RR1-T07-Z' }).success).toBe(true);
    expect(scanCheckRequestSchema.safeParse({ payload: '' }).success).toBe(false);
    expect(
      scanCheckRequestSchema.safeParse({ payload: 'x'.repeat(SCAN_PAYLOAD_MAX_LENGTH + 1) })
        .success,
    ).toBe(false);
    expect(scanCheckRequestSchema.safeParse({ payload: 5 }).success).toBe(false);
    expect(scanCheckRequestSchema.safeParse({}).success).toBe(false);
    expect(scanCheckRequestSchema.safeParse({ payload: 'RR1-T07-Z', teamNo: 7 }).success).toBe(
      false,
    );
  });

  it('is allowed from the scanner and from nobody else', () => {
    expect(ALLOWED_CLIENT_EVENTS.scanner).toContain('scan:check');
    expect(ALLOWED_CLIENT_EVENTS.display).not.toContain('scan:check');
    expect(ALLOWED_CLIENT_EVENTS.teacher).not.toContain('scan:check');
  });

  it('has an error code and an HTTP status for an unknown card', () => {
    expect(ERROR_CODES).toContain('UNKNOWN_CARD');
    expect(HTTP_STATUS_BY_CODE.UNKNOWN_CARD).toBe(404);
  });

  it('parses what the server answers, and refuses anything else', () => {
    const team = { teamNo: 7, name: 'Cupid', emoji: '💘', color: '#d94b8c' };
    expect(scanCheckResultSchema.safeParse({ ok: true, team }).success).toBe(true);
    expect(
      scanCheckResultSchema.safeParse({
        ok: false,
        error: {
          code: 'UNKNOWN_CARD',
          message: 'This card does not belong to a team in this game',
        },
      }).success,
    ).toBe(true);
    expect(scanCheckResultSchema.safeParse({ ok: true }).success).toBe(false);
    expect(
      scanCheckResultSchema.safeParse({ ok: false, error: { code: 'NOPE', message: 'x' } }).success,
    ).toBe(false);
    expect(scanCheckResultSchema.safeParse('ok').success).toBe(false);
  });
});
