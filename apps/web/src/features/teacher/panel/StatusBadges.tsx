import type { TeacherView } from '@reindeer/shared';
import { Badge } from '../../../components/Badge';
import { ConnectionBadge } from '../../../components/ConnectionBadge';
import type { RealtimeSnapshot } from '../../../lib/realtime';
import { t } from '../../../i18n';

/** Live health of the whole setup in one row: server link, saving, projector, scanner phone. */
export function StatusBadges({ state }: { state: RealtimeSnapshot<TeacherView> }) {
  const { view, presence } = state;
  const displays = presence?.display ?? 0;
  const scanners = presence?.scanner ?? 0;
  return (
    <>
      <ConnectionBadge state={state} showLatency />
      {view ? (
        <Badge
          tone={view.persistence === 'ok' ? 'ok' : 'warn'}
          icon="cloud"
          title={view.persistence === 'ok' ? undefined : t('persistence.degraded')}
        >
          {view.persistence === 'ok' ? t('persistence.ok') : t('persistence.degraded')}
        </Badge>
      ) : null}
      <Badge tone={displays > 0 ? 'ok' : 'neutral'} icon="monitor" title={t('presence.display')}>
        {t('presence.display')}: {displays > 0 ? t('presence.connected') : t('presence.none')}
      </Badge>
      <Badge tone={scanners > 0 ? 'ok' : 'neutral'} icon="phone" title={t('presence.scanner')}>
        {t('presence.scanner')}: {scanners > 0 ? t('presence.connected') : t('presence.none')}
      </Badge>
    </>
  );
}
