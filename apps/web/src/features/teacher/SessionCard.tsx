import { useState } from 'react';
import { Link } from 'react-router';
import type { SessionStatus, SessionSummary } from '@reindeer/shared';
import { Badge, type BadgeTone } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { GAME_ICON } from '../../lib/game';
import { t } from '../../i18n';
import { textFor } from '../../i18n/game-text';
import { phaseLabel } from './phase-groups';

const STATUS_TONE: Record<SessionStatus, BadgeTone> = {
  active: 'ok',
  finished: 'info',
  aborted: 'neutral',
};

function formatUpdated(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

export interface SessionCardProps {
  session: SessionSummary;
  /**
   * Deletes the game; resolves once it is gone, or rejects with the message to show. Offered for ended games only (the
   * server refuses an active one too).
   */
  onDelete: (session: SessionSummary) => Promise<void>;
}

/** One game in the teacher's list: name, status, phase, last change, Open, and Delete once it has ended. */
export function SessionCard({ session, onDelete }: SessionCardProps) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ended = session.status !== 'active';

  const remove = async (): Promise<void> => {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete(session);
      // The list drops this card; nothing more to do here.
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setDeleting(false);
    }
  };

  return (
    <Card className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="min-w-0 text-xl break-words">{session.title}</h2>
        <Badge tone={STATUS_TONE[session.status]}>{t(`session.status.${session.status}`)}</Badge>
      </div>
      <p className="flex flex-wrap items-center gap-2 text-lg text-ink-soft">
        <Badge tone="neutral" icon={GAME_ICON[session.game]}>
          {t(`game.short.${session.game}`)}
        </Badge>
        <span>{phaseLabel(session.phase, textFor(session.game))}</span>
      </p>
      <p className="text-base text-ink-soft">
        {t('teacher.sessions.updated', { time: formatUpdated(session.updatedAt) })}
      </p>

      {confirming ? (
        <div
          role="group"
          aria-label={t('teacher.sessions.deleteLabel', { title: session.title })}
          className="flex flex-col gap-3 rounded-clay-sm border-2 border-cherry-700 bg-cherry-100 p-3"
        >
          <p className="text-base font-semibold text-cherry-800">
            {t('teacher.sessions.deleteConfirm')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" icon="trash" loading={deleting} onClick={() => void remove()}>
              {t('teacher.sessions.deleteYes')}
            </Button>
            <Button
              variant="secondary"
              icon="x"
              disabled={deleting}
              onClick={() => {
                setConfirming(false);
                setError(null);
              }}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="mt-auto flex flex-wrap gap-2">
        <Link
          to={`/teacher/sessions/${session.id}`}
          className="clay clay-pressable inline-flex min-h-12 flex-1 items-center justify-center gap-2 border-holly-800 bg-holly-600 px-5 font-display text-base font-semibold text-white [--edge:var(--color-holly-800)]"
        >
          {t('teacher.sessions.open')}
        </Link>
        {ended && !confirming ? (
          <Button
            variant="secondary"
            icon="trash"
            aria-label={t('teacher.sessions.deleteLabel', { title: session.title })}
            onClick={() => setConfirming(true)}
          >
            {t('teacher.sessions.delete')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
