import { describe, expect, it } from 'vitest';
import {
  SCAN_PAYLOAD_MAX_LENGTH,
  scanCheckRequestSchema,
  scanCheckResultSchema,
  scanSubmitRequestSchema,
  scanSubmitResultSchema,
} from './scan';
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

describe('scan:submit contract', () => {
  const valid = { payload: 'RR1-T07-Z', option: 'C' };

  it('needs the card text and a letter A–D', () => {
    expect(scanSubmitRequestSchema.safeParse(valid).success).toBe(true);
    for (const option of ['E', 'a', '', 1, null, undefined]) {
      expect(scanSubmitRequestSchema.safeParse({ ...valid, option }).success).toBe(false);
    }
    expect(scanSubmitRequestSchema.safeParse({ option: 'A' }).success).toBe(false);
    expect(scanSubmitRequestSchema.safeParse({ payload: '', option: 'A' }).success).toBe(false);
    expect(
      scanSubmitRequestSchema.safeParse({
        payload: 'x'.repeat(SCAN_PAYLOAD_MAX_LENGTH + 1),
        option: 'A',
      }).success,
    ).toBe(false);
  });

  it('never accepts a team id, a score or any other field — only the card text decides who answers', () => {
    for (const extra of [{ teamId: 'abc' }, { teamNo: 7 }, { points: 10 }, { correct: true }]) {
      expect(scanSubmitRequestSchema.safeParse({ ...valid, ...extra }).success).toBe(false);
    }
  });

  it('takes optional reader details that are bounded and strict', () => {
    const meta = {
      confidence: 0.92,
      angleDeg: -87.5,
      frameId: 1234,
      capturedAt: 1_765_000_000_000,
    };
    expect(scanSubmitRequestSchema.safeParse({ ...valid, meta }).success).toBe(true);
    expect(scanSubmitRequestSchema.safeParse({ ...valid, meta: {} }).success).toBe(true);
    for (const bad of [
      { confidence: 1.5 },
      { confidence: -0.1 },
      { confidence: Number.NaN },
      { angleDeg: 900 },
      { angleDeg: Number.POSITIVE_INFINITY },
      { frameId: -1 },
      { frameId: 1.5 },
      { capturedAt: -5 },
      { surprise: true },
    ]) {
      expect(scanSubmitRequestSchema.safeParse({ ...valid, meta: bad }).success).toBe(false);
    }
  });

  it('is allowed from the scanner and from nobody else', () => {
    expect(ALLOWED_CLIENT_EVENTS.scanner).toContain('scan:submit');
    expect(ALLOWED_CLIENT_EVENTS.display).not.toContain('scan:submit');
    expect(ALLOWED_CLIENT_EVENTS.teacher).not.toContain('scan:submit');
  });

  it('has an error code and an HTTP status for each way an answer can be refused', () => {
    for (const code of ['DUPLICATE_ANSWER', 'QUESTION_NOT_OPEN', 'UNKNOWN_TEAM'] as const) {
      expect(ERROR_CODES).toContain(code);
    }
    expect(HTTP_STATUS_BY_CODE.DUPLICATE_ANSWER).toBe(409);
    expect(HTTP_STATUS_BY_CODE.QUESTION_NOT_OPEN).toBe(409);
    expect(HTTP_STATUS_BY_CODE.UNKNOWN_TEAM).toBe(404);
  });

  it('parses what the server answers, and refuses anything else', () => {
    const team = { teamNo: 7, name: 'Cupid', emoji: '💘', color: '#d94b8c' };
    expect(scanSubmitResultSchema.safeParse({ ok: true, team, option: 'B' }).success).toBe(true);
    expect(
      scanSubmitResultSchema.safeParse({
        ok: false,
        error: { code: 'DUPLICATE_ANSWER', message: 'Team 7 has already answered' },
        team,
        recordedOption: 'A',
      }).success,
    ).toBe(true);
    expect(
      scanSubmitResultSchema.safeParse({
        ok: false,
        error: { code: 'QUESTION_NOT_OPEN', message: 'Answers are closed' },
      }).success,
    ).toBe(true);
    expect(scanSubmitResultSchema.safeParse({ ok: true, team }).success).toBe(false); // letter missing
    expect(scanSubmitResultSchema.safeParse({ ok: true, team, option: 'Z' }).success).toBe(false);
    expect(
      scanSubmitResultSchema.safeParse({ ok: false, error: { code: 'NOPE', message: 'x' } })
        .success,
    ).toBe(false);
  });
});
