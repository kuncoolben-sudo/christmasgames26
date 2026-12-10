import { PAIRING_CODE_ALPHABET, PAIRING_CODE_LENGTH } from '@reindeer/shared';

/**
 * Turns whatever the user typed or pasted into the canonical code: upper case, only symbols of the pairing
 * alphabet (so spaces, dashes and look-alike 0/O/1/I are dropped), at most six of them.
 */
export function normalizePairingCode(raw: string): string {
  let result = '';
  for (const char of raw.toUpperCase()) {
    if (PAIRING_CODE_ALPHABET.includes(char)) result += char;
    if (result.length === PAIRING_CODE_LENGTH) break;
  }
  return result;
}

export function isCompletePairingCode(code: string): boolean {
  return code.length === PAIRING_CODE_LENGTH;
}
