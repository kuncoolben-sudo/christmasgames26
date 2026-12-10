import { OPTION_KEYS, TEAM_COUNT, type OptionKey } from '../constants';

/**
 * The QR answer card contract (docs/GDD.md §6, docs/CARDS.md). Pure functions, no I/O: the scanner (phone), the
 * card generator and the server all share exactly this definition, so a card can never mean one thing on paper and
 * another thing on the server.
 */

// ---- payload --------------------------------------------------------------------------------------------------

/** Prefix + format version of the text inside the QR symbol. Bump the digit if the format ever changes. */
export const CARD_PAYLOAD_PREFIX = 'RR1';

/** Team cards are `T01`…`T10` (the same codes as `content/teams.json`). */
const CARD_CODE = /^T(0[1-9]|10)$/;
const PAYLOAD = /^(RR)(\d)-(T(?:0[1-9]|10))-([0-9A-Z])$/;

const CHECK_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * One check character (0-9A-Z) over the payload body. A weighted sum catches every single-character misread and
 * every swap of two neighbouring characters. It is an integrity check against decoder garbage — NOT a secret
 * (docs/SECURITY.md T2/T3): the server still decides what a card means.
 */
export function cardCheckChar(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const value = valueOf(body.charAt(i));
    sum += (i + 1) * value;
  }
  return CHECK_ALPHABET.charAt(sum % CHECK_ALPHABET.length);
}

function valueOf(char: string): number {
  const index = CHECK_ALPHABET.indexOf(char);
  return index >= 0 ? index : 36; // '-' (the only other character the payload contains)
}

export function isCardCode(value: string): boolean {
  return CARD_CODE.test(value);
}

/** `7` → `T07`. */
export function cardCodeForTeam(teamNo: number): string {
  if (!Number.isInteger(teamNo) || teamNo < 1 || teamNo > TEAM_COUNT) {
    throw new RangeError(`teamNo must be an integer between 1 and ${TEAM_COUNT}`);
  }
  return `T${String(teamNo).padStart(2, '0')}`;
}

/** `T01` → `RR1-T01-K`. Short enough (9 characters) for the smallest QR symbol (version 1) at the strongest ECC. */
export function encodeCardPayload(cardCode: string): string {
  if (!isCardCode(cardCode)) throw new RangeError(`"${cardCode}" is not a card code (T01…T10)`);
  const body = `${CARD_PAYLOAD_PREFIX}-${cardCode}`;
  return `${body}-${cardCheckChar(body)}`;
}

export type CardPayloadFailure = 'format' | 'version' | 'checksum';

export type CardPayloadResult =
  { ok: true; cardCode: string; teamNo: number } | { ok: false; reason: CardPayloadFailure };

/** Validates the text a decoder returned. Strict: anything that is not exactly one of our cards is rejected. */
export function parseCardPayload(text: string): CardPayloadResult {
  const match = PAYLOAD.exec(text);
  if (!match) return { ok: false, reason: 'format' };
  const [, , versionDigit, cardCode, check] = match;
  if (cardCode === undefined || check === undefined || versionDigit === undefined) {
    return { ok: false, reason: 'format' };
  }
  if (`RR${versionDigit}` !== CARD_PAYLOAD_PREFIX) return { ok: false, reason: 'version' };
  const body = `${CARD_PAYLOAD_PREFIX}-${cardCode}`;
  if (cardCheckChar(body) !== check) return { ok: false, reason: 'checksum' };
  return { ok: true, cardCode, teamNo: Number(cardCode.slice(1)) };
}

// ---- orientation ----------------------------------------------------------------------------------------------

/**
 * Angle convention used everywhere (image coordinates, y pointing DOWN): the angle of the vector from the QR
 * symbol's own top-left corner to its own top-right corner, in degrees, clockwise positive, normalised to
 * (-180, 180]. An upright card is 0°; a card turned a quarter clockwise is +90°; a quarter counter-clockwise -90°.
 *
 * The student turns the card so that the letter they pick is at the TOP. The letters sit on the card's four edges:
 * A top, B right, C bottom, D left. So:
 *
 *   A  = upright                        angle   0°
 *   B  = turned 90° counter-clockwise   angle -90°   (the right edge, B, comes to the top)
 *   C  = upside down                    angle 180°
 *   D  = turned 90° clockwise           angle +90°   (the left edge, D, comes to the top)
 */
export type QuarterTurns = 0 | 1 | 2 | 3;

/** Clockwise quarter turns of the card as seen by the camera → the answer. */
export const OPTION_BY_QUARTER_TURN: Readonly<Record<QuarterTurns, OptionKey>> = {
  0: 'A',
  1: 'D',
  2: 'C',
  3: 'B',
};

/** Where the card has to be turned to for each answer (canonical angle in degrees, see above). */
export const ANGLE_BY_OPTION: Readonly<Record<OptionKey, number>> = {
  A: 0,
  B: -90,
  C: 180,
  D: 90,
};

/**
 * Orientation tuning that is part of the contract (the GDD promises it to teachers).
 * `maxAxisDeviationDeg`: how far from a perfect quarter turn a card may be and still count. 25° leaves a 40° wide
 * dead zone around every diagonal, where the reading is refused ("turn it straighter") instead of guessed.
 */
export const CARD_TUNING = {
  maxAxisDeviationDeg: 25,
} as const;

export type OrientationReading =
  | { status: 'ok'; option: OptionKey; angleDeg: number; deviationDeg: number }
  | { status: 'ambiguous'; nearest: OptionKey; angleDeg: number; deviationDeg: number };

/** Normalises any angle to (-180, 180]. */
export function normalizeAngleDeg(angleDeg: number): number {
  let a = angleDeg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

/**
 * Turns a measured card angle into an answer, or refuses when the card is too close to a diagonal.
 * Prefers a refusal to a guess: a wrong letter is worse than "please turn it straighter".
 */
export function readOrientation(
  angleDeg: number,
  maxAxisDeviationDeg: number = CARD_TUNING.maxAxisDeviationDeg,
): OrientationReading {
  if (!Number.isFinite(angleDeg)) throw new RangeError('angleDeg must be a finite number');
  const angle = normalizeAngleDeg(angleDeg);
  const turns = Math.round(angle / 90);
  const deviation = Math.abs(angle - turns * 90);
  const quarter = (((turns % 4) + 4) % 4) as QuarterTurns;
  const option = OPTION_BY_QUARTER_TURN[quarter];
  if (deviation <= maxAxisDeviationDeg)
    return { status: 'ok', option, angleDeg: angle, deviationDeg: deviation };
  return { status: 'ambiguous', nearest: option, angleDeg: angle, deviationDeg: deviation };
}

export function isOptionKey(value: string): value is OptionKey {
  return (OPTION_KEYS as readonly string[]).includes(value);
}
