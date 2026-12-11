import { z } from 'zod';
import { OPTION_KEYS, type OptionKey } from '../constants';
import { ERROR_CODES, type ApiError, type Ack } from '../errors';

/**
 * The two scanner events (docs/REALTIME_PROTOCOL.md §5).
 *
 *  - `scan:check`  — "whose card is this?" A dry run: it changes nothing and scores nothing (Phase 2).
 *  - `scan:submit` — "this card shows letter X": the answer itself (Phase 3). The server decides whether it counts.
 *
 * Both carry the card TEXT, never a team id: the text is validated and mapped to a team by the SERVER against the
 * live session roster, so the phone never needs (and never receives) the table of card codes, and a modified phone
 * cannot answer for a team whose card it has not read.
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

// ---- scan:submit (Phase 3) ------------------------------------------------------------------------------------

/**
 * What the phone's reader knew when it decided on the letter. Stored with the answer (`answers.scan_meta`) so a
 * disputed answer can be looked at afterwards; it never influences scoring.
 */
export const scanMetaSchema = z
  .object({
    /** 0–1: how sure the reader was (share of agreeing pictures). */
    confidence: z.number().min(0).max(1).optional(),
    /** The measured card angle, degrees (-180…180 after normalising). */
    angleDeg: z.number().min(-360).max(360).optional(),
    /** The camera picture this reading was taken from (the reader's own counter). */
    frameId: z.number().int().min(0).optional(),
    /** Phone clock, ms since 1970 — informational only; the server stamps its own time. */
    capturedAt: z.number().int().min(0).optional(),
  })
  .strict();
export type ScanMeta = z.infer<typeof scanMetaSchema>;

export const scanSubmitRequestSchema = z
  .object({
    /** The card text the phone decoded (`RR1-T07-Q`). */
    payload: z.string().min(1).max(SCAN_PAYLOAD_MAX_LENGTH),
    /** The letter the card showed (the card's turn, read by the phone). */
    option: z.enum(OPTION_KEYS),
    meta: scanMetaSchema.optional(),
  })
  .strict();
export type ScanSubmitRequest = z.infer<typeof scanSubmitRequestSchema>;

/**
 * The answer to `scan:submit`. A refusal that happened AFTER the card was recognised still names the team, so the
 * phone can say "Team 7: already answered (A)" instead of a bare error; `recordedOption` is the letter the server
 * already holds for that team (only with `DUPLICATE_ANSWER`).
 */
export type ScanSubmitResult =
  | { ok: true; team: ScannedTeam; option: OptionKey }
  | { ok: false; error: ApiError; team?: ScannedTeam; recordedOption?: OptionKey };

const scannedTeamSchema = z.object({
  teamNo: z.number().int().min(1),
  name: z.string(),
  emoji: z.string(),
  color: z.string(),
});

/** Runtime check of the acknowledgement, for the client (see `scanCheckResultSchema`). */
export const scanSubmitResultSchema: z.ZodType<ScanSubmitResult> = z.union([
  z.object({ ok: z.literal(true), team: scannedTeamSchema, option: z.enum(OPTION_KEYS) }),
  z.object({
    ok: z.literal(false),
    error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }),
    team: scannedTeamSchema.optional(),
    recordedOption: z.enum(OPTION_KEYS).optional(),
  }),
]);
