import { ERROR_CODES } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import { hasMessage } from '../i18n';
import { describeError } from './error-message';

describe('describeError', () => {
  it('has a dedicated message for every server error code and every client-side failure', () => {
    const codes = [
      ...ERROR_CODES,
      'NETWORK',
      'TIMEOUT',
      'BAD_RESPONSE',
      'OFFLINE',
      'PROTOCOL_MISMATCH',
    ];
    for (const code of codes) expect(hasMessage(`error.${code}`), code).toBe(true);
  });

  it('returns a human sentence for known codes and the generic one for unknown ones', () => {
    expect(describeError('TOKEN_EXPIRED')).toMatch(/sign in/i);
    expect(describeError('SOMETHING_NEW')).toBe(describeError('INTERNAL'));
  });
});
