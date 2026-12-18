import { useState } from 'react';
import { DEFAULT_GAME_ID, type ScannerView } from '@reindeer/shared';
import { Badge } from '../../components/Badge';
import { BrandMark } from '../../components/BrandMark';
import { Card } from '../../components/Card';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { GameProvider } from '../../components/GameProvider';
import { Icon, type IconName } from '../../components/Icon';
import { Notice } from '../../components/Notice';
import { Spinner } from '../../components/Spinner';
import { useNowMs } from '../../lib/hooks';
import type { RealtimeSnapshot } from '../../lib/realtime';
import { secondsSince } from '../../lib/time';
import { t, type MessageKey } from '../../i18n';
import { textFor } from '../../i18n/game-text';
import { bannerFor } from '../display/banner';
import { answerStateOf, type AnswerState } from './answer-state';
import { CameraPanel } from './CameraPanel';
import { ScannerControls, type SendScannerCommand } from './ScannerControls';
import type { SubmitAnswer } from './use-answer-submission';
import type { CheckCard } from './use-card-verification';

const ANSWER_STYLE: Record<AnswerState, { box: string; icon: IconName; label: MessageKey }> = {
  open: {
    box: 'bg-holly-100 text-holly-800 border-holly-700',
    icon: 'check',
    label: 'scanner.answers.open',
  },
  paused: {
    box: 'bg-gold-100 text-gold-700 border-gold-700',
    icon: 'pause',
    label: 'scanner.answers.paused',
  },
  closed: {
    box: 'bg-frost text-ink border-edge',
    icon: 'lock',
    label: 'scanner.answers.closed',
  },
};

export interface ScannerScreenProps {
  state: RealtimeSnapshot<ScannerView>;
  onUnpair: () => void;
  /** Asks the game server whose card this is (`scan:check`). */
  checkCard?: CheckCard;
  /** Sends the answer a card shows (`scan:submit`). */
  submitAnswer?: SubmitAnswer;
  /** Sends the teacher's Next step or End game from the phone (`scan:command`). */
  sendCommand?: SendScannerCommand;
}

/**
 * The teacher's phone: paired and connected, showing the live game status and, below it, the camera that reads the
 * team cards and sends each answer to the game server while answers are open.
 */
export function ScannerScreen({
  state,
  onUnpair,
  checkCard,
  submitAnswer,
  sendCommand,
}: ScannerScreenProps) {
  const [confirmingUnpair, setConfirmingUnpair] = useState(false);
  const [cameraLive, setCameraLive] = useState(false);
  const now = useNowMs(1000);
  const view = state.view;
  const sinceUpdate = secondsSince(state.lastSyncAt, now);
  // The phone speaks in the words of the game being played (game 1 until the first view arrives).
  const game = view?.game ?? DEFAULT_GAME_ID;
  const banner = view ? bannerFor(view.flow, textFor(game)) : null;

  return (
    <GameProvider game={game}>
      <div className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 py-4">
        <header className="flex items-center justify-between gap-3">
          <BrandMark />
        </header>
        <div className="flex flex-wrap items-center gap-2">
          <ConnectionBadge state={state} showLatency />
          {sinceUpdate !== null && state.status === 'connected' ? (
            <Badge tone="neutral" icon="clock">
              {t('scanner.lastUpdate', { seconds: sinceUpdate })}
            </Badge>
          ) : null}
        </div>

        {state.status !== 'connected' && view ? (
          <Notice tone="warn">{t('display.reconnecting')}</Notice>
        ) : null}

        {view ? (
          <>
            <div
              role="status"
              data-testid="answer-state"
              data-answer-state={answerStateOf(view)}
              className={`flex items-center gap-4 rounded-clay border-3 p-5 ${ANSWER_STYLE[answerStateOf(view)].box}`}
            >
              <Icon name={ANSWER_STYLE[answerStateOf(view)].icon} className="size-12" />
              <p className="font-display text-3xl leading-tight font-bold">
                {t(ANSWER_STYLE[answerStateOf(view)].label)}
              </p>
            </div>

            <Card heading={t('scanner.game', { title: view.title })} headingId="scanner-game">
              <p className="font-display text-2xl text-ink" data-testid="scanner-phase">
                {banner?.headline}
              </p>
              <p className="mt-1 text-lg text-ink-soft">{banner?.detail}</p>
            </Card>

            {/* The lesson controls sit here, and inside the full-screen camera while it is on (never both at once). */}
            {sendCommand && !cameraLive && view.controls.length > 0 ? (
              <Card heading={t('scanner.controls.heading')} headingId="scanner-controls">
                <ScannerControls
                  view={view}
                  connected={state.status === 'connected'}
                  send={sendCommand}
                />
              </Card>
            ) : null}

            <CameraPanel
              teams={view.teams}
              checkCard={checkCard}
              answering={submitAnswer ? { view, submit: submitAnswer } : undefined}
              onLiveChange={setCameraLive}
              controls={
                sendCommand ? (
                  <ScannerControls
                    view={view}
                    connected={state.status === 'connected'}
                    send={sendCommand}
                  />
                ) : undefined
              }
            />

            {/* While the camera is live the same ten teams are shown with their letters, inside the camera card. */}
            {cameraLive ? null : (
              <Card heading={t('scanner.teams')} headingId="scanner-teams">
                {view.flow.question ? (
                  <p className="mb-3 font-display text-xl text-ink" data-testid="answered-summary">
                    {t('scanner.answered.summary', {
                      count: view.answeredTeamIds.length,
                      total: view.teams.length,
                    })}
                  </p>
                ) : null}
                <ul className="grid grid-cols-2 gap-2">
                  {[...view.teams]
                    .sort((a, b) => a.teamNo - b.teamNo)
                    .map((team) => {
                      const answered = view.answeredTeamIds.includes(team.id);
                      const reopened = view.reopenedTeamIds.includes(team.id);
                      return (
                        <li
                          key={team.id}
                          data-testid={`team-${team.teamNo}`}
                          data-answered={answered}
                          data-reopened={reopened}
                          aria-label={
                            answered
                              ? t('scanner.team.answeredSpoken', {
                                  no: team.teamNo,
                                  name: team.name,
                                })
                              : reopened
                                ? t('scanner.team.reopenedSpoken', {
                                    no: team.teamNo,
                                    name: team.name,
                                  })
                                : undefined
                          }
                          className="flex min-h-11 items-center gap-2 rounded-clay-sm border-2 border-mist bg-snow px-3"
                        >
                          <span
                            aria-hidden="true"
                            className="size-4 shrink-0 rounded-full border-2 border-ink"
                            style={{ backgroundColor: team.color }}
                          />
                          <span aria-hidden="true">{team.emoji}</span>
                          <span className="min-w-0 flex-1 truncate font-semibold">{team.name}</span>
                          {answered ? (
                            <Icon
                              name="check"
                              aria-hidden="true"
                              className="size-6 shrink-0 text-holly-800"
                            />
                          ) : reopened ? (
                            <Icon
                              name="refresh"
                              aria-hidden="true"
                              className="size-6 shrink-0 text-gold-700"
                            />
                          ) : null}
                        </li>
                      );
                    })}
                </ul>
              </Card>
            )}
          </>
        ) : (
          <Spinner label={t('display.connecting')} />
        )}

        <button
          type="button"
          onClick={() => setConfirmingUnpair(true)}
          className="mt-auto min-h-12 cursor-pointer self-center rounded-clay-sm px-4 text-lg text-ink-soft underline underline-offset-4"
        >
          {t('pair.unpair')}
        </button>

        <ConfirmDialog
          open={confirmingUnpair}
          title={t('scanner.unpair.title')}
          body={t('scanner.unpair.body')}
          confirmLabel={t('scanner.unpair.confirm')}
          onCancel={() => setConfirmingUnpair(false)}
          onConfirm={() => {
            setConfirmingUnpair(false);
            onUnpair();
          }}
        />
      </div>
    </GameProvider>
  );
}
