import { en, type Catalogue, type MessageKey } from './en';

export type { MessageKey } from './en';

/** Add `'th'` here (plus `th.ts` typed as `Catalogue`) to ship a Thai interface. */
export type Locale = 'en';

const catalogues: Record<Locale, Catalogue> = { en };
let currentLocale: Locale = 'en';

export type MessageParams = Readonly<Record<string, string | number>>;

export function setLocale(locale: Locale): void {
  currentLocale = locale;
  document.documentElement.lang = locale;
}

export function getLocale(): Locale {
  return currentLocale;
}

/** True if `key` is a known message key (used for keys built at run time, e.g. `error.${code}`). */
export function hasMessage(key: string): key is MessageKey {
  return Object.hasOwn(catalogues[currentLocale], key);
}

/** Fills a message's `{placeholders}`. Unknown placeholders are left visible so they get noticed. */
export function fill(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

/**
 * Looks a message up and fills `{placeholders}`. A message that names a game's story (its title, its characters, its
 * activities) is looked up with that game's `Translate` instead (`game-text.ts`): `t` gives game 1's words.
 */
export function t(key: MessageKey, params?: MessageParams): string {
  return fill(catalogues[currentLocale][key], params);
}
