import { fail, parseCardPayload, type ScanCheckResult } from '@reindeer/shared';
import type { TeamState } from './state';

/**
 * Maps the text a phone decoded from a QR card to a team of the live session, or says why it cannot.
 *
 * Pure and side-effect free on purpose (this is Phase 2's dry-run `scan:check`; scoring arrives with `scan:submit`
 * in Phase 3). It never logs its input: card payloads are not written to logs (docs/SECURITY.md).
 */
export function resolveCard(teams: readonly TeamState[], payload: string): ScanCheckResult {
  const parsed = parseCardPayload(payload);
  if (!parsed.ok) {
    return fail(
      'INVALID_PAYLOAD',
      parsed.reason === 'version'
        ? 'This card is from a different version of the game'
        : 'This is not a Christmas Reindeer Race card',
    );
  }
  const team = teams.find((candidate) => candidate.cardCode === parsed.cardCode);
  if (!team) return fail('UNKNOWN_CARD', 'This card does not belong to a team in this game');
  return {
    ok: true,
    team: { teamNo: team.teamNo, name: team.name, emoji: team.emoji, color: team.color },
  };
}
