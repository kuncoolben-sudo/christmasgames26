import type { GameId } from '@reindeer/shared';
import type { MessageKey } from './en';
import { fill, t, type MessageParams } from './index';
import { NEW_YEAR_MESSAGES } from './new-year';

/** Looks a message up in one game's words and fills its `{placeholders}`, like `t`. */
export type Translate = (key: MessageKey, params?: MessageParams) => string;

type GameMessages = Readonly<Partial<Record<MessageKey, string>>>;

/** What each game words differently. Game 1 (Christmas) is the catalogue itself. */
export const GAME_MESSAGES: Readonly<Record<GameId, GameMessages>> = {
  christmas: {},
  new_year: NEW_YEAR_MESSAGES,
};

/**
 * The keys that some game words differently. A screen of a game looks these up with that game's `Translate`
 * (`useGameText()`, `textFor(view.game)`), never with `t`, which would give game 1's words in game 2: a test checks the
 * source for it.
 */
export const GAME_SPECIFIC_KEYS: ReadonlySet<MessageKey> = new Set(
  Object.values(GAME_MESSAGES).flatMap((messages) => Object.keys(messages) as MessageKey[]),
);

const translators = new Map<GameId, Translate>();

/** One game's messages. The same function every time for the same game, so it can be a dependency of a hook. */
export function textFor(game: GameId): Translate {
  let translate = translators.get(game);
  if (!translate) {
    const own = GAME_MESSAGES[game];
    translate = (key, params) => {
      const template = own[key];
      return template === undefined ? t(key, params) : fill(template, params);
    };
    translators.set(game, translate);
  }
  return translate;
}
