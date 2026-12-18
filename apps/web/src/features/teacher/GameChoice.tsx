import { useId } from 'react';
import { GAME_IDS, type GameId } from '@reindeer/shared';
import { Icon } from '../../components/Icon';
import { cx } from '../../lib/cx';
import { GAME_ICON } from '../../lib/game';
import { t } from '../../i18n';

export interface GameChoiceProps {
  value: GameId;
  onChange(game: GameId): void;
  disabled?: boolean;
}

/**
 * Which of the two games a new session plays (docs/GDD_NEW_YEAR.md): two big tappable cards with the game's name and what
 * it is like. A radio group underneath, so the keyboard and screen readers work as usual; the chosen card is marked with
 * a tick as well as its colour.
 */
export function GameChoice({ value, onChange, disabled = false }: GameChoiceProps) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="mb-1 font-display text-lg font-semibold">
        {t('teacher.sessions.new.game')}
      </legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {GAME_IDS.map((game) => (
          <label key={game} className="relative flex" data-testid={`game-choice-${game}`}>
            <input
              type="radio"
              name={name}
              value={game}
              checked={game === value}
              onChange={() => onChange(game)}
              className="peer sr-only"
            />
            <span
              className={cx(
                'flex min-h-12 w-full cursor-pointer items-start gap-3 rounded-clay-sm border-3 p-4',
                'border-edge bg-white text-ink peer-checked:border-holly-700 peer-checked:bg-holly-100',
                'peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ice-700',
                'peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
              )}
            >
              <Icon name={GAME_ICON[game]} className="mt-0.5 size-7 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-xl leading-tight font-semibold">
                  {t(`game.name.${game}`)}
                </span>
                <span className="mt-1 block text-base text-ink-soft">
                  {t(`game.blurb.${game}`)}
                </span>
              </span>
              {game === value ? (
                <Icon name="check" className="size-6 shrink-0 text-holly-800" />
              ) : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
