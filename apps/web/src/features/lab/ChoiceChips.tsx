import { cx } from '../../lib/cx';

export interface ChoiceChipsProps<T extends string | number> {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
  disabled?: boolean;
}

/** A row of big, tappable choices (a radio group underneath, so the keyboard and screen readers work as usual). */
export function ChoiceChips<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
  disabled = false,
}: ChoiceChipsProps<T>) {
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="mb-1 text-base font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span
              className={cx(
                'grid min-h-12 min-w-14 cursor-pointer place-items-center rounded-clay-sm border-2 px-4 font-display text-xl font-semibold',
                'border-ink bg-white text-ink peer-checked:border-holly-800 peer-checked:bg-holly-600 peer-checked:text-white',
                'peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ice-700',
                'peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
              )}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
