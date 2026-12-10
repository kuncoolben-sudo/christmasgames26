import { describe, expect, it } from 'vitest';
import { cardCodeForTeam, encodeCardPayload } from '@reindeer/shared';
import { resolveCard } from '../src/game/card-resolver';
import type { TeamState } from '../src/game/state';

const team = (teamNo: number, over: Partial<TeamState> = {}): TeamState => ({
  id: `id-${teamNo}`,
  teamNo,
  name: `Team ${teamNo}`,
  color: '#112233',
  emoji: '⭐',
  cardCode: cardCodeForTeam(teamNo),
  score: 0,
  correctCount: 0,
  ...over,
});

describe('resolveCard', () => {
  const roster = [team(1), team(2), team(3)];

  it('returns the public identity of the team that owns the card — never its id, score or card code', () => {
    const result = resolveCard(roster, encodeCardPayload('T02'));
    expect(result).toEqual({
      ok: true,
      team: { teamNo: 2, name: 'Team 2', emoji: '⭐', color: '#112233' },
    });
    expect(JSON.stringify(result)).not.toMatch(/id-2|T02|score/);
  });

  it('says UNKNOWN_CARD for a genuine card whose team is not in this session', () => {
    expect(resolveCard(roster, encodeCardPayload('T09'))).toMatchObject({
      ok: false,
      error: { code: 'UNKNOWN_CARD' },
    });
  });

  it('says INVALID_PAYLOAD for anything else, with a message that does not echo the input', () => {
    for (const junk of ['', 'hello', 'RR1-T02-Z', 'RR1-T02', '<script>alert(1)</script>']) {
      const result = resolveCard(roster, junk);
      expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PAYLOAD' } });
      if (!result.ok && junk) expect(result.error.message).not.toContain(junk);
    }
  });

  it('tells a card from another game version apart from a misread', () => {
    const result = resolveCard(roster, 'RR2-T02-Q');
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PAYLOAD' } });
    if (!result.ok) expect(result.error.message).toMatch(/version/i);
  });
});
