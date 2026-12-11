import { useEffect, useId, useRef } from 'react';
import { OPTION_KEYS, type OptionKey } from '@reindeer/shared';
import { Button } from '../../../components/Button';
import { t } from '../../../i18n';

export interface EnterAnswerDialogProps {
  /** The team the answer is for; `null` keeps the dialog closed. */
  team: { teamNo: number; name: string } | null;
  /** What each letter is, so the teacher picks by meaning and not only by letter. */
  options: readonly { key: OptionKey; label: string }[];
  busy?: boolean;
  onPick: (option: OptionKey) => void;
  onCancel: () => void;
}

/**
 * "Pick the letter the team chose." For a card that cannot be scanned. Native `<dialog>`, like the confirmations:
 * the browser keeps focus inside, `Esc` closes it, and the page behind is inert.
 */
export function EnterAnswerDialog({
  team,
  options,
  busy = false,
  onPick,
  onCancel,
}: EnterAnswerDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const open = team !== null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      className="clay m-auto w-[calc(100%-2rem)] max-w-md border-ink bg-white p-6 text-ink [--edge:var(--color-edge)] backdrop:bg-night-950/70"
    >
      {team ? (
        <>
          <h2 id={titleId} className="text-2xl">
            {t('panel.answers.enter.title', { no: team.teamNo })}
          </h2>
          <p id={bodyId} className="mt-3 text-lg text-ink-soft">
            {t('panel.answers.enter.body')}
          </p>
          <ul className="mt-5 grid gap-3">
            {OPTION_KEYS.map((key) => {
              const label = options.find((option) => option.key === key)?.label ?? '';
              return (
                <li key={key}>
                  <Button
                    variant="secondary"
                    size="lg"
                    fullWidth
                    disabled={busy}
                    aria-label={`${t('panel.answers.enter.letter', { letter: key })}: ${label}`}
                    onClick={() => onPick(key)}
                    className="justify-start text-left"
                  >
                    <span className="font-bold">{key}</span>
                    <span className="min-w-0 flex-1 truncate font-normal">{label}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="mt-6 flex justify-end">
            <Button variant="secondary" onClick={onCancel} disabled={busy}>
              {t('panel.answers.enter.cancel')}
            </Button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
