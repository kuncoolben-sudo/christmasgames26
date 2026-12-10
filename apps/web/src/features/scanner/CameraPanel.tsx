import { useEffect, useState, type ReactNode } from 'react';
import type { TrackerEvent } from '@reindeer/vision';
import { EMPTY_CHECK, updateCheck, type CheckState } from './card-check';
import { CameraView } from './CameraView';
import type { TeamInfo } from './TeamReadings';
import { useCardScanner, type CardScanner, type CardScannerOptions } from './use-card-scanner';
import { useCardVerification, type CheckCard } from './use-card-verification';

export interface CameraPanelProps {
  teams: readonly TeamInfo[];
  /** Asks the game server whose card this is (`scan:check`). Absent where there is no server (the Scanner Lab). */
  checkCard?: CheckCard;
  /** Told whenever the camera goes live or stops, so the screen can rearrange itself around it. */
  onLiveChange?: (live: boolean) => void;
  /** Told about every change a card goes through (became steady, turned away, left the picture). */
  onEvent?: (event: TrackerEvent) => void;
  /** More controls shown with the live camera (the Scanner Lab's distance test). */
  extra?: (scanner: CardScanner) => ReactNode;
  /** Test hooks for the browser pieces (worker, camera environment). */
  scannerOptions?: Omit<CardScannerOptions, 'onEvent' | 'onSnapshot'>;
}

/**
 * The scanner phone's camera: runs the camera and the card reader, checks each card that holds steady with the game
 * server, and keeps the card check. The drawing is `CameraView`; nothing here renders more than that.
 */
export function CameraPanel({
  teams,
  checkCard,
  onLiveChange,
  onEvent,
  extra,
  scannerOptions,
}: CameraPanelProps) {
  const verification = useCardVerification(checkCard);
  const [check, setCheck] = useState<{ active: boolean; state: CheckState }>({
    active: false,
    state: EMPTY_CHECK,
  });

  const scanner = useCardScanner({
    ...scannerOptions,
    onEvent: (event) => {
      if (event.type === 'steady') verification.verify(event.card.cardCode);
      onEvent?.(event);
    },
    // Every new look at the picture counts towards the card check while it is open.
    onSnapshot: (snapshot) => {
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
    />
  );
}
