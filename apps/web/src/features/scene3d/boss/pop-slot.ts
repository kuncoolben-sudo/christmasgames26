/**
 * Where the number for blow number `index` rises from, in percent of the scene, relative to the anchor. A pop lives
 * about 1.3 s and the blows land about 0.4 s apart, so up to four are on screen at once: consecutive ones are thrown
 * wide apart sideways (each text is about a fifth of the scene wide), and so are the next ones, so none sits on another.
 */
const POP_COLUMNS = [-24, 10, -14, 24] as const;
const POP_RAISE = [0, 3, 1, 4] as const;

export function popSlot(index: number): { dx: number; dy: number } {
  const slot = index % POP_COLUMNS.length;
  return { dx: POP_COLUMNS[slot] ?? 0, dy: -(POP_RAISE[slot] ?? 0) };
}
