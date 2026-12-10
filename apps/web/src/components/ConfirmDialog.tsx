import { useEffect, useId, useRef } from 'react';
import { t } from '../i18n';
import { Button, type ButtonVariant } from './Button';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  tone?: Extract<ButtonVariant, 'danger' | 'primary'>;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Modal confirmation built on the native `<dialog>` element: the browser provides the focus trap, `Esc` to close and
 * the inert backdrop. Used for every destructive teacher action (end game, disconnect devices).
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();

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
      <h2 id={titleId} className="text-2xl">
        {title}
      </h2>
      <p id={bodyId} className="mt-3 text-lg text-ink-soft">
        {body}
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button variant={tone} onClick={onConfirm} loading={busy}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
