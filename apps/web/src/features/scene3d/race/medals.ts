/**
 * Gold, silver and bronze for the first three places. Each medal also carries its number, so the place never depends on
 * colour alone; the pairs are checked in `test/theme-contrast.test.ts`.
 */
export const MEDAL_STYLE = {
  1: 'border-gold-700 bg-gold-400 text-ink',
  2: 'border-silver-700 bg-silver-300 text-ink',
  3: 'border-bronze-800 bg-bronze-400 text-ink',
} as const;

export type MedalPlace = keyof typeof MEDAL_STYLE;

/** The medal for a place, or `null` from fourth place on — and for a team that has not scored anything yet. */
export function medalFor(rank: number, score: number): MedalPlace | null {
  return score > 0 && (rank === 1 || rank === 2 || rank === 3) ? rank : null;
}
