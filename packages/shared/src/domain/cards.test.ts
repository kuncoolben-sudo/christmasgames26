import { describe, expect, it } from 'vitest';
import { OPTION_KEYS, TEAM_COUNT } from '../constants';
import {
  ANGLE_BY_OPTION,
  CARD_PAYLOAD_PREFIX,
  CARD_TUNING,
  OPTION_BY_QUARTER_TURN,
  cardCheckChar,
  cardCodeForTeam,
  encodeCardPayload,
  isCardCode,
  normalizeAngleDeg,
  parseCardPayload,
  readOrientation,
} from './cards';

describe('card payload', () => {
  it('encodes every team card as a short, QR-alphanumeric string', () => {
    for (let teamNo = 1; teamNo <= TEAM_COUNT; teamNo += 1) {
      const payload = encodeCardPayload(cardCodeForTeam(teamNo));
      expect(payload).toMatch(/^RR1-T(0[1-9]|10)-[0-9A-Z]$/);
      // QR alphanumeric mode: digits, upper-case letters and a few symbols; version 1-H holds 10 characters.
      expect(payload).toMatch(/^[0-9A-Z$%*+\-./: ]+$/);
      expect(payload.length).toBeLessThanOrEqual(10);
    }
  });

  it('gives all ten cards different payloads', () => {
    const payloads = new Set(
      Array.from({ length: TEAM_COUNT }, (_, i) => encodeCardPayload(cardCodeForTeam(i + 1))),
    );
    expect(payloads.size).toBe(TEAM_COUNT);
  });

  it('round-trips through parseCardPayload', () => {
    for (let teamNo = 1; teamNo <= TEAM_COUNT; teamNo += 1) {
      const code = cardCodeForTeam(teamNo);
      expect(parseCardPayload(encodeCardPayload(code))).toEqual({
        ok: true,
        cardCode: code,
        teamNo,
      });
    }
  });

  it('pins the first payloads so a card printed today keeps working tomorrow', () => {
    expect(encodeCardPayload('T01')).toBe('RR1-T01-' + cardCheckChar('RR1-T01'));
    // Golden values: changing the checksum would silently invalidate every printed card.
    expect(encodeCardPayload('T01')).toBe('RR1-T01-K');
    expect(encodeCardPayload('T07')).toBe('RR1-T07-Q');
    expect(encodeCardPayload('T10')).toBe('RR1-T10-J');
  });

  it('rejects every single-character misread of a valid payload', () => {
    const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-';
    for (let teamNo = 1; teamNo <= TEAM_COUNT; teamNo += 1) {
      const good = encodeCardPayload(cardCodeForTeam(teamNo));
      for (let i = 0; i < good.length; i += 1) {
        for (const ch of alphabet) {
          if (ch === good[i]) continue;
          const bad = good.slice(0, i) + ch + good.slice(i + 1);
          const parsed = parseCardPayload(bad);
          // A misread may land on another team's valid card only if the check char also happens to match; the
          // weighted sum makes that impossible for a single substitution.
          expect(parsed.ok, `${good} → ${bad}`).toBe(false);
        }
      }
    }
  });

  it('rejects every swap of two neighbouring characters', () => {
    for (let teamNo = 1; teamNo <= TEAM_COUNT; teamNo += 1) {
      const good = encodeCardPayload(cardCodeForTeam(teamNo));
      for (let i = 0; i + 1 < good.length; i += 1) {
        if (good[i] === good[i + 1]) continue;
        const swapped = good.slice(0, i) + good[i + 1] + good[i] + good.slice(i + 2);
        expect(parseCardPayload(swapped).ok, `${good} → ${swapped}`).toBe(false);
      }
    }
  });

  it('rejects wrong length, lower case, foreign text and other versions', () => {
    expect(parseCardPayload('RR1-T07-Q')).toMatchObject({ ok: true });
    expect(parseCardPayload('RR1-T70-Q')).toEqual({ ok: false, reason: 'format' });
    expect(parseCardPayload('rr1-t07-q')).toEqual({ ok: false, reason: 'format' });
    expect(parseCardPayload('RR1-T07')).toEqual({ ok: false, reason: 'format' });
    expect(parseCardPayload('RR1-T07-QQ')).toEqual({ ok: false, reason: 'format' });
    expect(parseCardPayload('https://example.com')).toEqual({ ok: false, reason: 'format' });
    expect(parseCardPayload('')).toEqual({ ok: false, reason: 'format' });
    expect(parseCardPayload('RR2-T07-Q')).toEqual({ ok: false, reason: 'version' });
    expect(parseCardPayload('RR1-T07-A')).toEqual({ ok: false, reason: 'checksum' });
    expect(parseCardPayload('RR1-T00-Q')).toEqual({ ok: false, reason: 'format' });
    expect(parseCardPayload('RR1-T11-Q')).toEqual({ ok: false, reason: 'format' });
  });

  it('only accepts T01…T10 as card codes', () => {
    expect(isCardCode('T01')).toBe(true);
    expect(isCardCode('T10')).toBe(true);
    expect(isCardCode('T00')).toBe(false);
    expect(isCardCode('T11')).toBe(false);
    expect(isCardCode('t01')).toBe(false);
    expect(() => encodeCardPayload('T11')).toThrow(RangeError);
    expect(() => cardCodeForTeam(0)).toThrow(RangeError);
    expect(() => cardCodeForTeam(11)).toThrow(RangeError);
    expect(CARD_PAYLOAD_PREFIX).toBe('RR1');
  });
});

describe('card orientation', () => {
  it('maps the four quarter turns to A/B/C/D as the GDD defines them', () => {
    expect(readOrientation(0)).toMatchObject({ status: 'ok', option: 'A' });
    expect(readOrientation(-90)).toMatchObject({ status: 'ok', option: 'B' }); // 90° counter-clockwise
    expect(readOrientation(180)).toMatchObject({ status: 'ok', option: 'C' });
    expect(readOrientation(-180)).toMatchObject({ status: 'ok', option: 'C' });
    expect(readOrientation(90)).toMatchObject({ status: 'ok', option: 'D' }); // 90° clockwise
    expect(OPTION_BY_QUARTER_TURN).toEqual({ 0: 'A', 1: 'D', 2: 'C', 3: 'B' });
  });

  it('is consistent with the canonical angle of every option', () => {
    for (const option of OPTION_KEYS) {
      expect(readOrientation(ANGLE_BY_OPTION[option])).toMatchObject({
        status: 'ok',
        option,
        deviationDeg: 0,
      });
    }
  });

  it('accepts a card within the tolerance of every axis, in both directions', () => {
    const tol = CARD_TUNING.maxAxisDeviationDeg;
    for (const option of OPTION_KEYS) {
      const base = ANGLE_BY_OPTION[option];
      for (const delta of [-tol, -10, -0.5, 0.5, 10, tol]) {
        const reading = readOrientation(base + delta);
        expect(reading, `${option} ${delta}`).toMatchObject({ status: 'ok', option });
      }
    }
  });

  it('refuses to guess near the diagonals (the dead zone) and says which letter is closest', () => {
    const tol = CARD_TUNING.maxAxisDeviationDeg;
    for (const diagonal of [45, 135, -45, -135]) {
      for (const delta of [-(45 - tol) + 0.01, -5, 0, 5, 45 - tol - 0.01]) {
        const reading = readOrientation(diagonal + delta);
        expect(reading.status, `${diagonal} ${delta}`).toBe('ambiguous');
      }
    }
    expect(readOrientation(tol + 0.01)).toMatchObject({ status: 'ambiguous', nearest: 'A' });
  });

  it('never returns a wrong letter for any angle: ok readings are always within tolerance of their own axis', () => {
    for (let a = -720; a <= 720; a += 0.5) {
      const reading = readOrientation(a);
      if (reading.status !== 'ok') continue;
      const axis = ANGLE_BY_OPTION[reading.option];
      expect(Math.abs(normalizeAngleDeg(a - axis))).toBeLessThanOrEqual(
        CARD_TUNING.maxAxisDeviationDeg + 1e-9,
      );
    }
  });

  it('normalises angles to (-180, 180]', () => {
    expect(normalizeAngleDeg(190)).toBe(-170);
    expect(normalizeAngleDeg(-190)).toBe(170);
    expect(normalizeAngleDeg(540)).toBe(180);
    expect(normalizeAngleDeg(-180)).toBe(180);
    expect(normalizeAngleDeg(360)).toBe(0);
  });

  it('rejects non-finite angles loudly instead of returning a letter', () => {
    expect(() => readOrientation(Number.NaN)).toThrow(RangeError);
    expect(() => readOrientation(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
