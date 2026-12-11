import { t } from '../i18n';

/**
 * "Rudolph", "Rudolph and Dasher", "Rudolph, Dasher and Dancer" — and, when a long list would not fit on a projector
 * line, "Rudolph, Dasher and 4 more". Words come from the catalogue so another language can word them its own way.
 */
export function joinNames(names: readonly string[], maxShown = 3): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0] ?? '';
  if (names.length <= maxShown) {
    const head = names.slice(0, -1).join(', ');
    return `${head} ${t('common.and')} ${names[names.length - 1] ?? ''}`;
  }
  const shown = names.slice(0, maxShown - 1);
  return t('common.andMore', { names: shown.join(', '), count: names.length - shown.length });
}
