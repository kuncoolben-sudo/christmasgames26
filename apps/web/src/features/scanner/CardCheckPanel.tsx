import { Button } from '../../components/Button';
import { Icon, type IconName } from '../../components/Icon';
import { cx } from '../../lib/cx';
import { t, type MessageKey } from '../../i18n';
import { checkSummary, type CheckState, type CheckStatus } from './card-check';
import type { TeamInfo } from './TeamReadings';

export interface CardCheckPanelProps {
  teams: readonly TeamInfo[];
  state: CheckState;
  cameraLive: boolean;
  onReset(): void;
  onClose(): void;
}

const LOOK: Record<CheckStatus, { box: string; icon: IconName | null; label: MessageKey }> = {
  ok: {
    box: 'bg-holly-100 border-holly-700 text-holly-800',
    icon: 'check',
    label: 'scanner.check.ok',
  },
  seen: {
    box: 'bg-gold-100 border-gold-700 text-gold-700',
    icon: 'warning',
    label: 'scanner.check.seen',
  },
  faulty: {
    box: 'bg-cherry-100 border-cherry-700 text-cherry-800',
    icon: 'x',
    label: 'scanner.check.faulty',
  },
  unseen: { box: 'bg-snow border-mist text-ink-soft', icon: null, label: 'scanner.check.unseen' },
};

/**
 * The card check: ten tiles that fill in as the teacher shows each team's card to the phone. It finds the printing
 * and assembly mistakes (a QR code glued on sideways, a card too damaged to read) before the lesson, not during it.
 */
export function CardCheckPanel({
  teams,
  state,
  cameraLive,
  onReset,
  onClose,
}: CardCheckPanelProps) {
  const sorted = [...teams].sort((a, b) => a.teamNo - b.teamNo);
  const summary = checkSummary(
    state,
    sorted.map((team) => team.teamNo),
  );
  const allOk = summary.total > 0 && summary.ok === summary.total;
  return (
    <div className="flex flex-col gap-3" data-testid="card-check">
      <p className="text-base text-ink-soft">{t('scanner.check.intro')}</p>
      {!cameraLive ? (
        <p className="text-base font-semibold text-gold-700">{t('scanner.check.needsCamera')}</p>
      ) : null}
      <p role="status" className="font-display text-xl text-ink" data-testid="check-summary">
        {allOk
          ? t('scanner.check.allOk', { total: summary.total })
          : t('scanner.check.summary', { ok: summary.ok, total: summary.total })}
      </p>
      <ul className="grid grid-cols-2 gap-2">
        {sorted.map((team) => {
          const status = state.get(team.teamNo) ?? 'unseen';
          const look = LOOK[status];
          const label = t(look.label);
          return (
            <li
              key={team.teamNo}
              data-testid={`check-${team.teamNo}`}
              data-status={status}
              aria-label={t('scanner.check.teamLabel', {
                no: team.teamNo,
                name: team.name,
                status: label,
              })}
              className={cx(
                'flex min-h-14 items-center gap-2 rounded-clay-sm border-2 px-3 py-1',
                look.box,
              )}
            >
              <span aria-hidden="true">{team.emoji}</span>
              <span aria-hidden="true" className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">{team.name}</span>
                <span className="block text-xs font-semibold">{label}</span>
              </span>
              {look.icon ? <Icon name={look.icon} className="size-7" /> : null}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon="refresh" onClick={onReset}>
          {t('scanner.check.reset')}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          {t('scanner.check.close')}
        </Button>
      </div>
    </div>
  );
}
