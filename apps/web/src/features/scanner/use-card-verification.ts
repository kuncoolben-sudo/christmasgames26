import { useCallback, useEffect, useRef, useState } from 'react';
import { encodeCardPayload, type ScannedTeam } from '@reindeer/shared';
import type { CheckCardResult } from '../../lib/realtime';

/** What the game server said about a card the phone read. */
export type Verdict =
  | { status: 'pending' }
  | { status: 'ok'; team: ScannedTeam }
  | { status: 'refused'; message: string; code: string }
  | { status: 'unreachable' };

export type CheckCard = (payload: string) => Promise<CheckCardResult>;

export interface CardVerification {
  /** By card code (`T07`). */
  verdicts: ReadonlyMap<string, Verdict>;
  /** Asks the server about a card, unless it is being asked or already answered "yes". */
  verify(cardCode: string): void;
  clear(): void;
}

/**
 * Phase 2's dry run: each card the phone reads steadily is checked once with the server (`scan:check`) — "does this
 * card belong to a team of this game?". It changes nothing and scores nothing. Without a `checkCard` (the Scanner
 * Lab has no server) nothing is asked.
 */
export function useCardVerification(checkCard: CheckCard | undefined): CardVerification {
  const [verdicts, setVerdicts] = useState<ReadonlyMap<string, Verdict>>(() => new Map());
  // What has been decided so far, readable at once (state only updates on the next render): two events in the same
  // instant must not ask the server twice.
  const known = useRef<ReadonlyMap<string, Verdict>>(verdicts);
  const ask = useRef(checkCard);
  useEffect(() => {
    ask.current = checkCard;
  });

  const record = useCallback((cardCode: string, verdict: Verdict) => {
    known.current = new Map(known.current).set(cardCode, verdict);
    setVerdicts(known.current);
  }, []);

  const verify = useCallback(
    (cardCode: string) => {
      const check = ask.current;
      if (!check) return;
      const previous = known.current.get(cardCode);
      if (previous?.status === 'pending' || previous?.status === 'ok') return;
      record(cardCode, { status: 'pending' });
      void check(encodeCardPayload(cardCode)).then((result) => {
        if (result.ok) {
          record(cardCode, { status: 'ok', team: result.team });
        } else if (
          result.error.code === 'OFFLINE' ||
          result.error.code === 'TIMEOUT' ||
          result.error.code === 'BAD_RESPONSE'
        ) {
          record(cardCode, { status: 'unreachable' });
        } else {
          record(cardCode, {
            status: 'refused',
            message: result.error.message,
            code: result.error.code,
          });
        }
      });
    },
    [record],
  );

  const clear = useCallback(() => {
    known.current = new Map();
    setVerdicts(known.current);
  }, []);

  return { verdicts, verify, clear };
}
