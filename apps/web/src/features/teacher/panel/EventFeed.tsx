import type { AuditEventView } from '@reindeer/shared';
import { Card } from '../../../components/Card';
import { useGameText } from '../../../lib/game';
import { formatClockTime } from '../../../lib/time';
import { t } from '../../../i18n';
import { describeEvent } from '../events';

export function EventFeed({ events }: { events: readonly AuditEventView[] }) {
  const text = useGameText();
  const newestFirst = [...events].sort((a, b) => b.id - a.id);
  return (
    <Card heading={t('panel.events.heading')} headingId="events-heading">
      {newestFirst.length === 0 ? (
        <p className="text-lg text-ink-soft">{t('panel.events.empty')}</p>
      ) : (
        // Focusable so keyboard users can scroll the list.
        <ol
          tabIndex={0}
          aria-label={t('panel.events.heading')}
          className="flex max-h-96 flex-col gap-2 overflow-y-auto pr-1"
        >
          {newestFirst.map((event) => (
            <li
              key={event.id}
              data-testid="event-row"
              className="flex flex-wrap items-baseline gap-x-3 rounded-clay-sm bg-snow px-3 py-2"
            >
              <time dateTime={event.at} className="font-mono text-base text-ink-soft tabular-nums">
                {formatClockTime(event.at)}
              </time>
              <span className="min-w-0 flex-1 text-lg">{describeEvent(event, text)}</span>
              <span className="text-base text-ink-soft">{t(`role.${event.actorRole}`)}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
