import type { OptionKey } from '@reindeer/shared';
import type { Submission } from './use-answer-submission';

/**
 * What a team's tile says about its ANSWER (not about what its card shows right now).
 *
 *  - `sending` / `sent` / `already` / `refused` / `failed`: the phone's own send and the server's verdict
 *  - `answered`  the server says the team has answered (a tick), but this phone did not send it (or was reloaded)
 *  - `reopened`  the teacher let the team answer once more
 *  - `none`      nothing to report
 */
export type TileStatus =
  | { kind: 'sending' }
  | { kind: 'sent'; letter: OptionKey }
  | { kind: 'already'; letter: OptionKey | null }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'answered' }
  | { kind: 'reopened' }
  | { kind: 'none' };

export interface TileStatusInput {
  submission: Submission | undefined;
  /** The server lists the team among those that have answered. */
  answered: boolean;
  /** The server lists the team among those the teacher reopened. */
  reopened: boolean;
}

export function tileStatus({ submission, answered, reopened }: TileStatusInput): TileStatus {
  if (submission) {
    switch (submission.status) {
      case 'sending':
        return { kind: 'sending' };
      case 'sent':
        return { kind: 'sent', letter: submission.option };
      case 'already':
        return { kind: 'already', letter: submission.recorded };
      case 'refused':
        return { kind: 'refused' };
      case 'failed':
        return { kind: 'failed' };
    }
  }
  if (answered) return { kind: 'answered' };
  if (reopened) return { kind: 'reopened' };
  return { kind: 'none' };
}

/** Does the team have an answer on the server (as far as this status can tell)? */
export function hasAnswer(status: TileStatus): boolean {
  return status.kind === 'sent' || status.kind === 'already' || status.kind === 'answered';
}
