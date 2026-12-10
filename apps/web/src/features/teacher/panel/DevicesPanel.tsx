import { useState } from 'react';
import type { DeviceRole, Presence } from '@reindeer/shared';
import { Badge } from '../../../components/Badge';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Notice } from '../../../components/Notice';
import { QrImage } from '../../../components/QrImage';
import { isApiClientError, isSignedOutError } from '../../../lib/api';
import { api } from '../../../lib/api-client';
import { describeError } from '../../../lib/error-message';
import { useNowMs } from '../../../lib/hooks';
import { formatCountdown } from '../../../lib/time';
import { t } from '../../../i18n';

type CodeState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; code: string; expiresAtMs: number }
  | { kind: 'error'; message: string };

interface PairingCardProps {
  role: DeviceRole;
  sessionId: string;
  token: string;
  /** Pairing is only possible while the game is running. */
  enabled: boolean;
  /** How many sockets of this role are connected right now. */
  connected: number;
  /** Estimated server clock minus local clock (ms), so the countdown follows the server's expiry time. */
  clockOffsetMs: number | null;
  onSignedOut: () => void;
}

function PairingCard({
  role,
  sessionId,
  token,
  enabled,
  connected,
  clockOffsetMs,
  onSignedOut,
}: PairingCardProps) {
  const [state, setState] = useState<CodeState>({ kind: 'idle' });
  const [copied, setCopied] = useState(false);
  const now = useNowMs(1000);

  const deviceName = t(`panel.devices.${role}`);
  const issue = async (): Promise<void> => {
    setState({ kind: 'loading' });
    setCopied(false);
    try {
      const response = await api.issuePairingCode(token, sessionId, role);
      setState({ kind: 'ready', code: response.code, expiresAtMs: Date.parse(response.expiresAt) });
    } catch (failure) {
      if (isSignedOutError(failure)) onSignedOut();
      setState({
        kind: 'error',
        message: describeError(isApiClientError(failure) ? failure.code : 'INTERNAL'),
      });
    }
  };

  const link =
    state.kind === 'ready' ? `${window.location.origin}/${role}?code=${state.code}` : null;
  const remainingMs = state.kind === 'ready' ? state.expiresAtMs - (now + (clockOffsetMs ?? 0)) : 0;
  const expired = state.kind === 'ready' && remainingMs <= 0;

  const copyLink = async (): Promise<void> => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be denied; the link is on screen and can be selected by hand.
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-clay-sm border-2 border-mist bg-snow p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-xl font-semibold">{deviceName}</h3>
        <Badge
          tone={connected > 0 ? 'ok' : 'neutral'}
          icon={role === 'display' ? 'monitor' : 'phone'}
        >
          {connected > 0 ? t('presence.count', { count: connected }) : t('presence.none')}
        </Badge>
      </div>

      {state.kind === 'ready' && !expired && link ? (
        <div className="flex flex-wrap items-center gap-4">
          <QrImage value={link} alt={t('panel.devices.qrAlt', { device: deviceName })} size={144} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p
              data-testid={`pairing-code-${role}`}
              aria-label={t('panel.devices.codeLabel', { device: deviceName })}
              className="font-display text-4xl font-bold tracking-[0.25em] text-ink"
            >
              {state.code}
            </p>
            <p className="text-base text-ink-soft">
              {t('panel.devices.expiresIn', { time: formatCountdown(remainingMs) })}
            </p>
            <p className="text-base text-ink-soft">{t('panel.devices.openAt')}</p>
            <p className="text-base break-all">{link}</p>
          </div>
        </div>
      ) : null}

      {expired ? <Notice tone="warn">{t('panel.devices.expired')}</Notice> : null}
      {state.kind === 'error' ? <Notice tone="error">{state.message}</Notice> : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant={state.kind === 'ready' && !expired ? 'secondary' : 'primary'}
          icon={state.kind === 'ready' ? 'refresh' : 'plus'}
          loading={state.kind === 'loading'}
          disabled={!enabled}
          onClick={() => void issue()}
        >
          {state.kind === 'ready' ? t('panel.devices.newCode') : t('panel.devices.getCode')}
        </Button>
        {state.kind === 'ready' && !expired ? (
          <Button
            variant="secondary"
            icon={copied ? 'check' : 'copy'}
            onClick={() => void copyLink()}
          >
            {copied ? t('common.copied') : t('common.copy')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export interface DevicesPanelProps {
  sessionId: string;
  token: string;
  /** `false` once the game has finished or was ended. */
  sessionActive: boolean;
  presence: Presence | null;
  clockOffsetMs: number | null;
  onSignedOut: () => void;
}

export function DevicesPanel({
  sessionId,
  token,
  sessionActive,
  presence,
  clockOffsetMs,
  onSignedOut,
}: DevicesPanelProps) {
  const [confirming, setConfirming] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokedAt, setRevokedAt] = useState(0);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const revokeAll = async (): Promise<void> => {
    setRevoking(true);
    try {
      await api.revokeDevices(token, sessionId);
      setRevokedAt((count) => count + 1); // remounts the cards: codes issued before are void now
      setMessage({ tone: 'ok', text: t('panel.devices.revoked') });
    } catch (failure) {
      if (isSignedOutError(failure)) onSignedOut();
      setMessage({
        tone: 'error',
        text: describeError(isApiClientError(failure) ? failure.code : 'INTERNAL'),
      });
    } finally {
      setRevoking(false);
      setConfirming(false);
    }
  };

  return (
    <Card heading={t('panel.devices.heading')} headingId="devices-heading">
      <p className="mb-4 text-lg text-ink-soft">{t('panel.devices.lead')}</p>
      <div className="flex flex-col gap-4">
        {(['display', 'scanner'] as const).map((role) => (
          <PairingCard
            key={`${role}-${revokedAt}`}
            role={role}
            sessionId={sessionId}
            token={token}
            enabled={sessionActive}
            connected={presence?.[role] ?? 0}
            clockOffsetMs={clockOffsetMs}
            onSignedOut={onSignedOut}
          />
        ))}
      </div>

      {message ? (
        <Notice tone={message.tone} className="mt-4">
          {message.text}
        </Notice>
      ) : null}

      <div className="mt-4">
        <Button variant="secondary" icon="lock" onClick={() => setConfirming(true)}>
          {t('panel.devices.revoke')}
        </Button>
      </div>

      <ConfirmDialog
        open={confirming}
        title={t('panel.devices.revoke.title')}
        body={t('panel.devices.revoke.body')}
        confirmLabel={t('panel.devices.revoke.confirm')}
        busy={revoking}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void revokeAll()}
      />
    </Card>
  );
}
