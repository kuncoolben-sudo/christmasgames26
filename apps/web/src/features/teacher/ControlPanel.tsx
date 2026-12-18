import { Link } from 'react-router';
import type { TeacherCommand, TeacherView } from '@reindeer/shared';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { PageShell } from '../../components/PageShell';
import { Spinner } from '../../components/Spinner';
import { GameProvider } from '../../components/GameProvider';
import type { RealtimeSnapshot, TeacherRealtimeClient } from '../../lib/realtime';
import { t } from '../../i18n';
import { DevicesPanel } from './panel/DevicesPanel';
import { EventFeed } from './panel/EventFeed';
import { NextStepCard } from './panel/NextStepCard';
import { PhaseStepper } from './panel/PhaseStepper';
import { QuestionPanel } from './panel/QuestionPanel';
import { StatusBadges } from './panel/StatusBadges';
import { TeamsPanel } from './panel/TeamsPanel';

export interface ControlPanelProps {
  client: Pick<TeacherRealtimeClient, 'sendCommand' | 'reconnectNow'>;
  state: RealtimeSnapshot<TeacherView>;
  sessionId: string;
  token: string;
  /** The server says the token is no longer valid. */
  onSignedOut: () => void;
  onSignOut: () => void;
}

/** The live control surface of one game: next step, pause/end, teams, devices, activity. */
export function ControlPanel({
  client,
  state,
  sessionId,
  token,
  onSignedOut,
  onSignOut,
}: ControlPanelProps) {
  const { view } = state;
  const connected = state.status === 'connected';

  const actions = (
    <>
      <Link
        to="/teacher"
        className="inline-flex min-h-12 items-center rounded-clay-sm px-3 font-display text-lg font-semibold underline underline-offset-4"
      >
        {t('panel.back')}
      </Link>
      <Button variant="secondary" icon="logout" onClick={onSignOut}>
        {t('common.signOut')}
      </Button>
    </>
  );

  if (!view) {
    return (
      <PageShell actions={actions}>
        <div className="flex flex-col items-center gap-4">
          <Spinner label={t('panel.loading')} />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <StatusBadges state={state} />
          </div>
          {state.status === 'reconnecting' || state.attempt > 0 ? (
            <Button variant="secondary" icon="refresh" onClick={() => client.reconnectNow()}>
              {t('common.retry')}
            </Button>
          ) : null}
        </div>
      </PageShell>
    );
  }

  const version = view.version;
  const send = (command: TeacherCommand) => client.sendCommand(command);
  const active = view.flow.status === 'active';

  return (
    <GameProvider game={view.game}>
      <PageShell actions={actions}>
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="min-w-0 text-3xl break-words" data-testid="session-title">
              {view.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadges state={state} />
            </div>
          </div>

          {!connected ? (
            <Notice
              tone="warn"
              action={
                <Button variant="secondary" icon="refresh" onClick={() => client.reconnectNow()}>
                  {t('common.retry')}
                </Button>
              }
            >
              {t('display.reconnecting')}
            </Notice>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="flex min-w-0 flex-col gap-6">
              <NextStepCard
                view={view}
                connected={connected}
                onAdvance={() => send({ type: 'advance', expectedVersion: version })}
                onPause={() => send({ type: 'pause', expectedVersion: version })}
                onResume={() => send({ type: 'resume', expectedVersion: version })}
                onReplayStory={() => send({ type: 'replay_story', expectedVersion: version })}
                onEnd={() => send({ type: 'end_session', expectedVersion: version })}
              />
              {view.activeQuestion ? (
                <QuestionPanel
                  question={view.activeQuestion}
                  cursor={view.flow.question}
                  teams={view.teams}
                  canAct={connected && active && !view.flow.paused}
                  onReopen={(teamId) => send({ type: 'reopen_answer', teamId })}
                  onEnterAnswer={(teamId, option) =>
                    send({ type: 'manual_answer', teamId, option })
                  }
                />
              ) : null}
              <PhaseStepper flow={view.flow} />
              <TeamsPanel
                teams={view.teams}
                canEdit={connected && active}
                onRename={(teamId, name) => send({ type: 'rename_team', teamId, name })}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <DevicesPanel
                sessionId={sessionId}
                token={token}
                sessionActive={active}
                presence={state.presence}
                clockOffsetMs={state.clockOffsetMs}
                onSignedOut={onSignedOut}
              />
              <EventFeed events={view.recentEvents} />
            </div>
          </div>
        </div>
      </PageShell>
    </GameProvider>
  );
}
