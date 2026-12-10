import { z } from 'zod';
import { ERROR_CODES, type Ack } from '../errors';

/**
 * `scan:check` — the scanner phone asks the server "whose card is this?" (docs/REALTIME_PROTOCOL.md §4.4).
 *
 * It is a dry run: it changes nothing and scores nothing. Phase 3 adds `scan:submit`, which carries the answer.
 * The card text is validated and mapped to a team by the SERVER against the live session roster, so the phone never
 * needs (and never receives) the table of card codes.
 */

/** A real card payload is 9 characters; the limit only exists to refuse oversized junk before parsing. */
export const SCAN_PAYLOAD_MAX_LENGTH = 32;

export const scanCheckRequestSchema = z
  .object({
    payload: z.string().min(1).max(SCAN_PAYLOAD_MAX_LENGTH),
  })
  .strict();
export type ScanCheckRequest = z.infer<typeof scanCheckRequestSchema>;

/** The team a card belongs to, as shown to the teacher. */
export interface ScannedTeam {
  teamNo: number;
  name: string;
  emoji: string;
  color: string;
}

export type ScanCheckResult = Ack<{ team: ScannedTeam }>;

/**
 * The same result as a runtime schema, for the client: whatever comes back through the acknowledgement is `unknown`
 * until it has been through this (a server/client version skew must read as "unexpected answer", not as a crash).
 */
export const scanCheckResultSchema: z.ZodType<ScanCheckResult> = z.union([
  z.object({
    ok: z.literal(true),
    team: z.object({
      teamNo: z.number().int().min(1),
      name: z.string(),
      emoji: z.string(),
      color: z.string(),
    }),
  }),
  z.object({
    ok: z.literal(false),
    error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }),
  }),
]);
