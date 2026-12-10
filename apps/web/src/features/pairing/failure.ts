import { FATAL_CONNECT_ERRORS, type ErrorCode } from '@reindeer/shared';
import type { FailureCode } from '../../lib/realtime';

/**
 * After these failures retrying is pointless and the device must be paired again (revoked, signed out, session gone).
 * `PROTOCOL_MISMATCH` is different: a *reload* fixes it, a new code would not.
 */
export function needsRepair(code: FailureCode): boolean {
  return code !== 'PROTOCOL_MISMATCH' && FATAL_CONNECT_ERRORS.includes(code satisfies ErrorCode);
}
