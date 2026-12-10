import type { BadgeTone } from '../components/Badge';
import type { IconName } from '../components/Icon';
import type { MessageKey } from '../i18n';
import type { RealtimeSnapshot } from './realtime';

export interface ConnectionDescription {
  tone: BadgeTone;
  icon: IconName;
  label: MessageKey;
}

/**
 * One place that decides how a connection is described, so the teacher dashboard, the projector and the scanner phone
 * always agree. The word is always shown next to the colour and icon.
 */
export function describeConnection(
  state: Pick<RealtimeSnapshot<unknown>, 'status' | 'networkOnline' | 'view'>,
): ConnectionDescription {
  if (!state.networkOnline) return { tone: 'error', icon: 'wifi-off', label: 'connection.offline' };
  switch (state.status) {
    case 'connected':
      return state.view === null
        ? { tone: 'info', icon: 'refresh', label: 'connection.syncing' }
        : { tone: 'ok', icon: 'wifi', label: 'connection.connected' };
    case 'connecting':
      return { tone: 'info', icon: 'refresh', label: 'connection.connecting' };
    case 'reconnecting':
      return { tone: 'warn', icon: 'wifi-off', label: 'connection.reconnecting' };
    case 'stopped':
      return { tone: 'error', icon: 'wifi-off', label: 'connection.stopped' };
    case 'idle':
      return { tone: 'neutral', icon: 'wifi-off', label: 'connection.idle' };
  }
}
