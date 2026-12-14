import { useState } from 'react';
import type { ScannerCommand, ScannerView } from '@reindeer/shared';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Notice } from '../../components/Notice';
import { describeError } from '../../lib/error-message';
import type { CommandResult } from '../../lib/realtime';
import { t } from '../../i18n';

/** Sends one of the two commands the phone may give (`scan:command`). */
export type SendScannerCommand = (command: ScannerCommand) => Promise<CommandResult>;

export interface ScannerControlsProps {
  view: ScannerView;
  /** The socket is open: commands can be sent. */
  connected: boolean;
  send: SendScannerCommand;
}

/**
 * The teacher's lesson controls on the phone: the dashboard's Next step button and End game, nothing else. The server
 * says what Next step does now (`nextStep`) and which of the two are allowed (`controls`); every command carries the
 * version the phone is looking at, so a double tap, or the phone and the laptop pressing together, never skips a step.
 */
export function ScannerControls({ view, connected, send }: ScannerControlsProps) {
  const [pending, setPending] = useState<'advance' | 'end' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingEnd, setConfirmingEnd] = useState(false);

  const allowed = new Set(view.controls);
  const canAdvance = allowed.has('advance') && view.nextStep !== null;
  const canEnd = allowed.has('end_session');
  if (!canAdvance && !canEnd) return null;

  const run = async (action: 'advance' | 'end', command: ScannerCommand): Promise<void> => {
    if (pending) return;
    setPending(action);
    setError(null);
    const result = await send(command);
    setPending(null);
    if (!result.ok) setError(describeError(result.error.code));
  };

  return (
    <div className="flex flex-col gap-2" data-testid="scanner-controls">
      {canAdvance && view.nextStep !== null ? (
        <Button
          size="lg"
          fullWidth
          icon="chevron-right"
          data-testid="scanner-next-step"
          disabled={!connected}
          loading={pending === 'advance'}
          onClick={() => void run('advance', { type: 'advance', expectedVersion: view.version })}
        >
          {pending === 'advance' ? t('panel.next.sending') : t(`next.${view.nextStep}`)}
        </Button>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {canEnd ? (
        <Button
          variant="danger"
          icon="power"
          className="self-end"
          disabled={!connected}
          onClick={() => setConfirmingEnd(true)}
        >
          {t('panel.end')}
        </Button>
      ) : null}
      <ConfirmDialog
        open={confirmingEnd}
        title={t('panel.end.title')}
        body={t('panel.end.body')}
        confirmLabel={t('panel.end.confirm')}
        busy={pending === 'end'}
        onCancel={() => setConfirmingEnd(false)}
        onConfirm={() => {
          void run('end', { type: 'end_session', expectedVersion: view.version }).then(() =>
            setConfirmingEnd(false),
          );
        }}
      />
    </div>
  );
}
