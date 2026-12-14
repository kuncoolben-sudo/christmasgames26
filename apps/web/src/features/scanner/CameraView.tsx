import type { ReactNode, RefObject } from 'react';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { Spinner } from '../../components/Spinner';
import { t, type MessageKey } from '../../i18n';
import type { CameraErrorKind } from './camera/camera';
import type { CameraState } from './camera/use-camera';
import { CardCheckPanel } from './CardCheckPanel';
import { CardOverlay } from './CardOverlay';
import type { CheckState } from './card-check';
import { hintMessage, pickHints } from './hints';
import type { BoostMode, ScanSnapshot } from './pipeline/scan-pipeline';
import { ScanDetails } from './ScanDetails';
import { TeamReadings, type AnswerTiles, type TeamInfo } from './TeamReadings';
import type { EngineState } from './use-card-scanner';
import type { Verdict } from './use-card-verification';
import { useVideoSize } from './use-video-size';
import type { BoostState } from './vision/protocol';

const CAMERA_ERROR: Record<CameraErrorKind, { title: MessageKey; body: MessageKey }> = {
  denied: { title: 'scanner.camera.error.denied.title', body: 'scanner.camera.error.denied.body' },
  insecure: {
    title: 'scanner.camera.error.insecure.title',
    body: 'scanner.camera.error.insecure.body',
  },
  unsupported: {
    title: 'scanner.camera.error.unsupported.title',
    body: 'scanner.camera.error.unsupported.body',
  },
  'in-app-browser': {
    title: 'scanner.camera.error.inAppBrowser.title',
    body: 'scanner.camera.error.inAppBrowser.body',
  },
  'no-camera': {
    title: 'scanner.camera.error.noCamera.title',
    body: 'scanner.camera.error.noCamera.body',
  },
  'in-use': { title: 'scanner.camera.error.inUse.title', body: 'scanner.camera.error.inUse.body' },
  interrupted: {
    title: 'scanner.camera.error.interrupted.title',
    body: 'scanner.camera.error.interrupted.body',
  },
  failed: { title: 'scanner.camera.error.failed.title', body: 'scanner.camera.error.failed.body' },
};

/** Errors where trying again can help. For the others (an insecure page, a browser without a camera API) it cannot. */
const RETRYABLE: ReadonlySet<CameraErrorKind> = new Set([
  'denied',
  'in-use',
  'interrupted',
  'failed',
  'no-camera',
]);

export interface CameraViewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  camera: CameraState;
  engine: EngineState;
  snapshot: ScanSnapshot | null;
  boostMode: BoostMode;
  boostState: BoostState;
  boostReason?: string | null;
  teams: readonly TeamInfo[];
  verdicts: ReadonlyMap<string, Verdict>;
  /** The answers (Phase 3): what each team's tile shows, and the line about the latest one. Absent in the Lab. */
  answering?: AnswerTiles & {
    /** A question is on the screen (so "N of 10 teams have answered" means something). */
    questionOnScreen: boolean;
    note: string | null;
  };
  check: { active: boolean; state: CheckState };
  onStart(): void;
  onStop(): void;
  onBoostMode(mode: BoostMode): void;
  onToggleCheck(): void;
  onResetCheck(): void;
  /** More controls for the live camera, shown below the readings (the Scanner Lab's distance test). */
  extra?: ReactNode;
  /**
   * The live camera fills the whole screen (the game's scanner phone, Plickers style), with the tiles and controls in a
   * panel at the bottom. Without it the camera stays inside its card (the Scanner Lab).
   */
  fullScreen?: boolean;
  /** The tiles and the picture say that a card is read, not which letter it shows. */
  hideLetters?: boolean;
  /** Shows the Show answers / Hide answers switch. */
  onToggleLetters?: () => void;
  /** The teacher's lesson controls (Next step, End game), shown with the live camera. */
  controls?: ReactNode;
}

/** The camera card of the scanner screen: start button, live picture with the cards marked, readings, card check. */
export function CameraView({
  videoRef,
  camera,
  engine,
  snapshot,
  boostMode,
  boostState,
  boostReason = null,
  teams,
  verdicts,
  answering,
  check,
  onStart,
  onStop,
  onBoostMode,
  onToggleCheck,
  onResetCheck,
  extra,
  fullScreen = false,
  hideLetters = false,
  onToggleLetters,
  controls,
}: CameraViewProps) {
  const live = camera.status === 'live';
  // Every wrapper below is always rendered (only its classes change), so the <video> the camera is attached to is
  // never re-created when the picture goes full screen.
  const full = fullScreen && live;
  const size = useVideoSize(videoRef, live);
  const aspect =
    size ??
    (camera.settings ? { width: camera.settings.width, height: camera.settings.height } : null);
  const ratio = aspect && aspect.height > 0 ? aspect.width / aspect.height : 16 / 9;
  const frame = snapshot?.stats.frame ?? null;
  const cards = snapshot?.cards ?? [];

  const steady = cards.filter((card) => card.visible && card.state === 'steady').length;
  const hints = pickHints(cards, snapshot?.frameHints ?? []);

  const verified = new Set(
    [...verdicts]
      .filter(([, v]) => v.status === 'ok')
      .map(([cardCode]) => Number(cardCode.slice(1))),
  );
  const problems = [...verdicts].filter(
    ([, v]) => v.status === 'refused' || v.status === 'unreachable',
  );

  return (
    <Card heading={t('scanner.camera.title')} headingId="scanner-camera">
      <div className="flex flex-col gap-4">
        {camera.status === 'idle' && engine.status !== 'failed' ? (
          <>
            <p className="text-lg text-ink-soft">{t('scanner.camera.intro')}</p>
            <p className="text-base text-ink-soft">{t('scanner.camera.privacy')}</p>
            <Button size="lg" icon="camera" fullWidth onClick={onStart}>
              {t('scanner.camera.start')}
            </Button>
          </>
        ) : null}

        {camera.status === 'starting' ? <Spinner label={t('scanner.camera.starting')} /> : null}

        {camera.status === 'error' && camera.error ? (
          <Notice
            tone="error"
            title={t(CAMERA_ERROR[camera.error].title)}
            action={
              RETRYABLE.has(camera.error) ? (
                <Button icon="refresh" onClick={onStart}>
                  {t('scanner.camera.retry')}
                </Button>
              ) : undefined
            }
          >
            <p>{t(CAMERA_ERROR[camera.error].body)}</p>
          </Notice>
        ) : null}

        {engine.status === 'failed' ? (
          <Notice
            tone="error"
            title={t('scanner.engine.failed.title')}
            action={
              <Button icon="refresh" onClick={onStart}>
                {t('scanner.camera.retry')}
              </Button>
            }
          >
            <p>{t('scanner.engine.failed.body')}</p>
          </Notice>
        ) : null}

        <div
          className={full ? 'fixed inset-0 z-50 flex flex-col bg-ink' : 'contents'}
          data-testid="camera-stage"
          data-fullscreen={full}
        >
          {full ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
              <p className="mr-auto font-display text-xl text-snow">{t('scanner.camera.title')}</p>
              {onToggleLetters ? (
                <Button
                  variant="secondary"
                  icon={hideLetters ? 'eye' : 'eye-off'}
                  aria-pressed={!hideLetters}
                  data-testid="toggle-letters"
                  onClick={onToggleLetters}
                >
                  {t(hideLetters ? 'scanner.letters.show' : 'scanner.letters.hide')}
                </Button>
              ) : null}
              <Button variant="secondary" icon="x" onClick={onStop}>
                {t('scanner.camera.stop')}
              </Button>
            </div>
          ) : null}
          {/* The video element exists from the start (the camera is attached to it), but is only shown once live. */}
          <div
            className={
              full
                ? 'relative flex min-h-0 flex-1 items-center justify-center [container-type:size]'
                : 'contents'
            }
          >
            <div
              className={
                full
                  ? 'relative overflow-hidden bg-ink'
                  : live
                    ? 'relative mx-auto overflow-hidden rounded-clay-sm border-3 border-ink bg-ink'
                    : 'sr-only'
              }
              style={
                full
                  ? { aspectRatio: `${ratio}`, width: `min(100cqw, calc(100cqh * ${ratio}))` }
                  : live
                    ? { aspectRatio: `${ratio}`, width: `min(100%, calc(60dvh * ${ratio}))` }
                    : undefined
              }
            >
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                aria-label={t('scanner.camera.videoLabel')}
                className="absolute inset-0 size-full object-fill"
              />
              {live && frame ? (
                <CardOverlay cards={cards} frame={frame} hideLetters={hideLetters} />
              ) : null}
            </div>
          </div>

          {live ? (
            <div
              className={
                full
                  ? 'flex max-h-[55dvh] shrink-0 flex-col gap-3 overflow-y-auto overscroll-contain rounded-t-clay bg-snow p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
                  : 'contents'
              }
            >
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col gap-1"
                data-testid="scan-status"
              >
                {engine.status === 'starting' ? (
                  <p className="text-lg text-ink-soft">{t('scanner.engine.starting')}</p>
                ) : hints.length > 0 ? (
                  hints.map((hint) => (
                    <p key={hint} className="text-lg font-semibold text-gold-700">
                      {hintMessage(hint)}
                    </p>
                  ))
                ) : steady > 0 ? (
                  <p className="text-lg font-semibold text-holly-800">
                    {t('scanner.status.reading', { count: steady, total: teams.length })}
                  </p>
                ) : (
                  <p className="text-lg text-ink-soft">{t('scanner.status.searching')}</p>
                )}
              </div>

              {problems.map(([cardCode, verdict]) => (
                <Notice key={cardCode} tone="warn">
                  {verdict.status === 'refused'
                    ? t('scanner.verify.refused', {
                        no: Number(cardCode.slice(1)),
                        message: verdict.message,
                      })
                    : t('scanner.verify.unreachable', { no: Number(cardCode.slice(1)) })}
                </Notice>
              ))}

              {check.active ? (
                <CardCheckPanel
                  teams={teams}
                  state={check.state}
                  cameraLive={live}
                  onReset={onResetCheck}
                  onClose={onToggleCheck}
                />
              ) : (
                <>
                  {answering ? (
                    <div className="flex flex-col gap-1" aria-live="polite">
                      {answering.questionOnScreen ? (
                        <p className="font-display text-xl text-ink" data-testid="answered-summary">
                          {t('scanner.answered.summary', {
                            count: answering.answered.size,
                            total: teams.length,
                          })}
                        </p>
                      ) : null}
                      {answering.note ? (
                        <p className="text-base font-semibold text-ink" data-testid="answer-note">
                          {answering.note}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  <TeamReadings
                    teams={teams}
                    cards={cards}
                    verified={verified}
                    answering={answering}
                    hideLetters={hideLetters}
                    compact={full}
                  />
                  {controls}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={onToggleCheck}>
                      {t('scanner.check.start')}
                    </Button>
                    {full ? null : (
                      <Button variant="secondary" icon="power" onClick={onStop}>
                        {t('scanner.camera.stop')}
                      </Button>
                    )}
                  </div>
                </>
              )}

              {extra}

              <ScanDetails
                stats={snapshot?.stats ?? null}
                detections={snapshot?.detections ?? []}
                cameraSettings={camera.settings}
                boostMode={boostMode}
                boostState={boostState}
                boostReason={boostReason}
                onBoostMode={onBoostMode}
              />
              <p className="text-sm text-ink-soft">
                {t(answering ? 'scanner.camera.live' : 'scanner.camera.practice')}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
