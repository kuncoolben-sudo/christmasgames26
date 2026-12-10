import { hasMessage, t } from '../i18n';

/** User-facing text for any error code (server `ErrorCode`, HTTP client or realtime client failure). */
export function describeError(code: string): string {
  const key = `error.${code}`;
  return hasMessage(key) ? t(key) : t('error.INTERNAL');
}
