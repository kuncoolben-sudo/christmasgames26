import { PAIRING_CODE_ALPHABET } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import { isCompletePairingCode, normalizePairingCode } from './pairing-code';

describe('normalizePairingCode', () => {
  it('upper-cases and drops characters outside the alphabet (spaces, dashes, 0/O/1/I)', () => {
    expect(normalizePairingCode(' ab-c 2 3.4 ')).toBe('ABC234');
    expect(normalizePairingCode('0O1Iabcdef')).toBe('ABCDEF');
  });

  it('keeps at most six symbols, so pasting a longer string does not overflow', () => {
    expect(normalizePairingCode('ABCDEFGHJK')).toBe('ABCDEF');
  });

  it('only ever produces symbols of the shared alphabet', () => {
    for (const char of normalizePairingCode('the quick brown fox 0123456789')) {
      expect(PAIRING_CODE_ALPHABET).toContain(char);
    }
  });
});

describe('isCompletePairingCode', () => {
  it('needs exactly six symbols', () => {
    expect(isCompletePairingCode('ABC23')).toBe(false);
    expect(isCompletePairingCode('ABC234')).toBe(true);
  });
});
