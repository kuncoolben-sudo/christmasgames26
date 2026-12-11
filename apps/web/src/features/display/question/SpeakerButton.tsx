import { Icon } from '../../../components/Icon';

/** A round speaker button on a tile: plays that one word again. */
export function SpeakerButton({ label, onPress }: { label: string; onPress(): void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onPress}
      className="clay clay-pressable grid size-[3.6vw] min-h-11 min-w-11 shrink-0 place-items-center border-gold-700 bg-gold-400 text-ink [--edge:var(--color-gold-700)]"
    >
      <Icon name="speaker" className="size-[60%]" />
    </button>
  );
}
