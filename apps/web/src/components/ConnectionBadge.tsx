import { describeConnection } from '../lib/connection-status';
import type { RealtimeSnapshot } from '../lib/realtime';
import { t } from '../i18n';
import { Badge } from './Badge';

export interface ConnectionBadgeProps {
  state: Pick<RealtimeSnapshot<unknown>, 'status' | 'networkOnline' | 'view' | 'rttMs'>;
  /** Append the last measured round-trip time while live. */
  showLatency?: boolean;
  className?: string;
}

export function ConnectionBadge({ state, showLatency = false, className }: ConnectionBadgeProps) {
  const { tone, icon, label } = describeConnection(state);
  const latency =
    showLatency && state.status === 'connected' && state.rttMs !== null
      ? ` · ${t('connection.latency', { ms: state.rttMs })}`
      : '';
  return (
    <Badge tone={tone} icon={icon} className={className}>
      <span role="status">
        {t(label)}
        {latency}
      </span>
    </Badge>
  );
}
