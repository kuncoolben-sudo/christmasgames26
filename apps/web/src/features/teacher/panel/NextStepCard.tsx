import { useState } from 'react';
import type { TeacherView } from '@reindeer/shared';
import { Badge } from '../../../components/Badge';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Notice } from '../../../components/Notice';
import { describeError } from '../../../lib/error-message';
import { useGameText } from '../../../lib/game';
import type { CommandResult } from '../../../lib/realtime';
import { t } from '../../../i18n';
import { phaseLabel } from '../phase-groups';

type Action = 'advance' | 'pause' | 'resume' | 'replay' | 'end';

export interface NextStepCardProps {
  view: TeacherView;
  /** The socket is open: commands can be sent. */
  connected: boolean;
  onAdvance: () => Promise<CommandResult>;
  onPause: () => Promise<CommandResult>;
  onResume: () => Promise<CommandResult>;
  /** Plays the opening or the ending film again on the projector. */
  onReplayStory: () => Promise<CommandResult>;
  onEnd: () => Promise<CommandResult>;
}

/**
 * The teacher's main control. The server decides what the button does (`nextStep`) and which commands are legal
 * (`allowedCommands`); this component only renders that and reports the outcome. Every command carries the version
 * the teacher is looking at, so a double click or a second teacher device can never skip a step.
 */
export function NextStepCard({
  view,
  connected,
  onAdvance,
  onPause,
  onResume,
  onReplayStory,
  onEnd,
}: NextStepCardProps) {
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const text = useGameText();

  const allowed = new Set(view.allowedCommands);
  const { flow } = view;

  const run = async (action: Action, command: () => Promise<CommandResult>): Promise<void> => {
    if (pending) return;
    setPending(action);
    setError(null);
    const result = await command();
    setPending(null);
    if (!result.ok) setError(describeError(result.error.code));
  };

  const canAdvance = connected && allowed.has('advance') && view.nextStep !== null;
  const stateNote =
    flow.status === 'finished'
      ? t('panel.state.finished')
      : flow.status === 'aborted'
        ? t('panel.state.aborted')
        : flow.paused
          ? t('panel.next.paused')
          : view.nextStep === null
            ? t('panel.next.none')
            : null;

  return (
    <Card heading={t('panel.next.heading')} headingId="next-heading">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-display text-xl text-ink" data-testid="current-phase">
            {phaseLabel(flow.phase, text)}
          </p>
          {flow.question ? (
            <Badge tone="info" icon="clock">
              {t('panel.question', { n: flow.question.index + 1, total: flow.question.total })}
              {' · '}
              {t(`question.status.${flow.question.status}`)}
            </Badge>
          ) : null}
          {flow.paused ? (
            <Badge tone="warn" icon="pause">
              {t('panel.state.paused')}
            </Badge>
          ) : null}
        </div>

        {view.nextStep !== null ? (
          <Button
            size="xl"
            fullWidth
            data-testid="next-step"
            icon="chevron-right"
            disabled={!canAdvance}
            loading={pending === 'advance'}
            onClick={() => void run('advance', onAdvance)}
          >
            {pending === 'advance' ? t('panel.next.sending') : t(`next.${view.nextStep}`)}
          </Button>
        ) : null}

        {stateNote ? <p className="text-lg text-ink-soft">{stateNote}</p> : null}

        {error ? <Notice tone="error">{error}</Notice> : null}

        <div className="flex flex-wrap gap-3">
          {allowed.has('pause') ? (
            <Button
              variant="secondary"
              icon="pause"
              disabled={!connected}
              loading={pending === 'pause'}
              onClick={() => void run('pause', onPause)}
            >
              {t('panel.pause')}
            </Button>
          ) : null}
          {allowed.has('replay_story') ? (
            <Button
              variant="secondary"
              icon="refresh"
              data-testid="replay-story"
              disabled={!connected}
              loading={pending === 'replay'}
              onClick={() => void run('replay', onReplayStory)}
            >
              {t('panel.replayStory')}
            </Button>
          ) : null}
          {allowed.has('resume') ? (
            <Button
              variant="accent"
              icon="play"
              disabled={!connected}
              loading={pending === 'resume'}
              onClick={() => void run('resume', onResume)}
            >
              {t('panel.resume')}
            </Button>
          ) : null}
          {allowed.has('end_session') ? (
            <Button
              variant="danger"
              icon="power"
              disabled={!connected}
              onClick={() => setConfirmingEnd(true)}
              className="sm:ml-auto"
            >
              {t('panel.end')}
            </Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmingEnd}
        title={t('panel.end.title')}
        body={t('panel.end.body')}
        confirmLabel={t('panel.end.confirm')}
        busy={pending === 'end'}
        onCancel={() => setConfirmingEnd(false)}
        onConfirm={() => {
          void run('end', onEnd).then(() => setConfirmingEnd(false));
        }}
      />
    </Card>
  );
}
