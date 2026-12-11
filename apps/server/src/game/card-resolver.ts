import {
  fail,
  parseCardPayload,
  type ApiError,
  type ScanCheckResult,
  type ScannedTeam,
} from '@reindeer/shared';
import type { TeamState } from './state';

/**
 * Maps the text a phone decoded from a QR card to a team of the live session, or says why it cannot.
 *
 * Pure and side-effect free on purpose: `scan:check` (a dry run) and `scan:submit` (the answer) both start here, so
 * a card means exactly the same thing to both. It never logs its input: card payloads are not written to logs
 * (docs/SECURITY.md).
 */
export type CardLookup = { ok: true; team: TeamState } | { ok: false; error: ApiError };

export function findCardTeam(teams: readonly TeamState[], payload: string): CardLookup {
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
  return { ok: true, team };
}

/** A team as the phone shows it: no id, no card code, nothing that identifies more than the name on the card. */
export function toScannedTeam(team: TeamState): ScannedTeam {
  return { teamNo: team.teamNo, name: team.name, emoji: team.emoji, color: team.color };
}

export function resolveCard(teams: readonly TeamState[], payload: string): ScanCheckResult {
  const found = findCardTeam(teams, payload);
  return found.ok ? { ok: true, team: toScannedTeam(found.team) } : found;
}
