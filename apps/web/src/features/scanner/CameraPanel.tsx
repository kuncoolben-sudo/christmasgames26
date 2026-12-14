import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ScanMeta } from '@reindeer/shared';
import type { TrackerEvent } from '@reindeer/vision';
import { EMPTY_CHECK, updateCheck, type CheckState } from './card-check';
import { CameraView } from './CameraView';
import type { ScanSnapshot } from './pipeline/scan-pipeline';
import { describeSubmission } from './submission-text';
import type { TeamInfo } from './TeamReadings';
import {
  mayAnswer,
  useAnswerSubmission,
  type AnswerView,
  type SubmitAnswer,
} from './use-answer-submission';
import { useCardScanner, type CardScanner, type CardScannerOptions } from './use-card-scanner';
import { useCardVerification, type CheckCard } from './use-card-verification';

/** What the reader knew when it decided on the letter; stored with the answer so a disputed one can be looked at. */
function scanMetaFor(
  cardCode: string,
  snapshot: ScanSnapshot | null,
  capturedAt: number,
): ScanMeta {
  const detection = snapshot?.detections.find((d) => d.cardCode === cardCode);
  return {
    capturedAt,
    ...(snapshot ? { frameId: snapshot.stats.framesAnalyzed } : {}),
    ...(detection ? { angleDeg: Math.round(detection.angleDeg * 10) / 10 } : {}),
  };
}

export interface CameraPanelProps {
  teams: readonly TeamInfo[];
  /** Asks the game server whose card this is (`scan:check`). Absent where there is no server (the Scanner Lab). */
  checkCard?: CheckCard;
  /** Sends the answers the cards show (`scan:submit`). Absent where there is no game (the Scanner Lab). */
  answering?: { view: AnswerView; submit: SubmitAnswer };
  /** Told whenever the camera goes live or stops, so the screen can rearrange itself around it. */
  onLiveChange?: (live: boolean) => void;
  /** Told about every change a card goes through (became steady, turned away, left the picture). */
  onEvent?: (event: TrackerEvent) => void;
  /** More controls shown with the live camera (the Scanner Lab's distance test). */
  extra?: (scanner: CardScanner) => ReactNode;
  /** The teacher's lesson controls (Next step, End game), shown with the live camera. */
  controls?: ReactNode;
  /** Test hooks for the browser pieces (worker, camera environment). */
  scannerOptions?: Omit<CardScannerOptions, 'onEvent' | 'onSnapshot'>;
}

/**
 * The scanner phone's camera: runs the camera and the card reader, checks each card that holds steady with the game
 * server, sends the answers the cards show while answers are open, and keeps the card check. The drawing is
 * `CameraView`; nothing here renders more than that.
 */
export function CameraPanel({
  teams,
  checkCard,
  answering,
  onLiveChange,
  onEvent,
  extra,
  controls,
  scannerOptions,
}: CameraPanelProps) {
  // In the game the letters start hidden (the class may see the phone); the Lab always shows them.
  const [hideLetters, setHideLetters] = useState(answering !== undefined);
  const verification = useCardVerification(checkCard);
  const answers = useAnswerSubmission(answering?.submit, answering?.view ?? null);
  // The reader's latest look at the picture: the details stored with an answer come from it.
  const lastSnapshot = useRef<ScanSnapshot | null>(null);
  const [check, setCheck] = useState<{ active: boolean; state: CheckState }>({
    active: false,
    state: EMPTY_CHECK,
  });

  const scanner = useCardScanner({
    ...scannerOptions,
    onEvent: (event) => {
      if (event.type === 'steady') {
        verification.verify(event.card.cardCode);
        const { cardCode, teamNo, option } = event.card;
        if (option) {
          answers.onSteady(
            { cardCode, teamNo, option },
            scanMetaFor(cardCode, lastSnapshot.current, Date.now()),
          );
        }
      }
      onEvent?.(event);
    },
    // Every new look at the picture counts towards the card check while it is open.
    onSnapshot: (snapshot) => {
      lastSnapshot.current = snapshot;
      setCheck((previous) => {
        if (!previous.active) return previous;
        const state = updateCheck(previous.state, {
          cards: snapshot.cards,
          rejected: snapshot.rejected,
        });
        return state === previous.state ? previous : { ...previous, state };
      });
    },
  });
  const { snapshot } = scanner;
  const live = scanner.camera.status === 'live';

  useEffect(() => {
    onLiveChange?.(live);
  }, [live, onLiveChange]);

  const view = answering?.view;
  const idOf = new Map(view?.teams.map((team) => [team.id, team.teamNo]));
  const numbers = (ids: readonly string[] | undefined): Set<number> =>
    new Set((ids ?? []).flatMap((id) => idOf.get(id) ?? []));
  const latest = answers.latest;
  const latestTeam = latest ? teams.find((team) => team.teamNo === latest.teamNo) : undefined;

  return (
    <CameraView
      videoRef={scanner.videoRef}
      camera={scanner.camera}
      engine={scanner.engine}
      snapshot={snapshot}
      boostMode={scanner.boostMode}
      boostState={scanner.boostState}
      boostReason={scanner.boostReason}
      teams={teams}
      verdicts={verification.verdicts}
      answering={
        view
          ? {
              submissions: answers.submissions,
              answered: numbers(view.answeredTeamIds),
              reopened: numbers(view.reopenedTeamIds),
              canAnswer: new Set(
                view.teams
                  .filter((team) => mayAnswer(view, team.teamNo))
                  .map((team) => team.teamNo),
              ),
              questionOnScreen: view.flow.question !== null,
              onSend: (card) =>
                answers.send(card, scanMetaFor(card.cardCode, lastSnapshot.current, Date.now())),
              note:
                latest && latestTeam
                  ? describeSubmission(latestTeam, latest.submission, hideLetters)
                  : null,
            }
          : undefined
      }
      check={check}
      onStart={() => void scanner.start()}
      onStop={() => {
        scanner.stop();
        verification.clear();
      }}
      onBoostMode={scanner.setBoostMode}
      onToggleCheck={() => setCheck((previous) => ({ ...previous, active: !previous.active }))}
      onResetCheck={() => setCheck({ active: true, state: EMPTY_CHECK })}
      extra={extra?.(scanner)}
      fullScreen={answering !== undefined}
      hideLetters={answering !== undefined && hideLetters}
      onToggleLetters={answering ? () => setHideLetters((hidden) => !hidden) : undefined}
      controls={controls}
    />
  );
}
