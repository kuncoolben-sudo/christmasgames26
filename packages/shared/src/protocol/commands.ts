import { z } from 'zod';
import { OPTION_KEYS, TEAM_NAME_MAX_LENGTH } from '../constants';

/** Team names are shown on the projector: no control/format characters, no angle brackets. */
export const teamNameSchema = z
  .string()
  .trim()
  .min(1, 'Team name is required')
  .max(TEAM_NAME_MAX_LENGTH, `Team name must be at most ${TEAM_NAME_MAX_LENGTH} characters`)
  .regex(/^[^\p{C}<>]+$/u, 'Team name contains invalid characters');

const version = z.number().int().min(0);

/**
 * Commands the teacher dashboard may send (docs/REALTIME_PROTOCOL.md §5).
 * `expectedVersion` makes flow commands safe against double-clicks and two teacher devices.
 *
 * Phase 3 adds the two answer commands. They name a team by its id (the dashboard knows the roster) and need no
 * `expectedVersion`: their own rules already make a repeat harmless (a second `manual_answer` is a duplicate; a
 * second `reopen_answer` finds nothing left to reopen).
 */
export const teacherCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('advance'), expectedVersion: version }),
  z.strictObject({ type: z.literal('pause'), expectedVersion: version.optional() }),
  z.strictObject({ type: z.literal('resume'), expectedVersion: version.optional() }),
  z.strictObject({
    type: z.literal('rename_team'),
    teamId: z.string().min(1).max(64),
    name: teamNameSchema,
    expectedVersion: version.optional(),
  }),
  z.strictObject({
    type: z.literal('reopen_answer'),
    teamId: z.string().min(1).max(64),
    expectedVersion: version.optional(),
  }),
  z.strictObject({
    type: z.literal('manual_answer'),
    teamId: z.string().min(1).max(64),
    option: z.enum(OPTION_KEYS),
    expectedVersion: version.optional(),
  }),
  /**
   * Plays the opening or the ending film again from its first shot, on the projector. Needs no `expectedVersion`:
   * a double click only plays it again.
   */
  z.strictObject({ type: z.literal('replay_story'), expectedVersion: version.optional() }),
  z.strictObject({ type: z.literal('end_session'), expectedVersion: version }),
]);
export type TeacherCommand = z.infer<typeof teacherCommandSchema>;

/**
 * What the paired scanner phone may command (`scan:command`): the two flow commands of SCANNER_COMMAND_TYPES, with
 * the same `expectedVersion` guard as on the dashboard, so a double tap or a phone and a laptop pressing at once can
 * never skip a step.
 */
export const scannerCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('advance'), expectedVersion: version }),
  z.strictObject({ type: z.literal('end_session'), expectedVersion: version }),
]);
export type ScannerCommand = z.infer<typeof scannerCommandSchema>;
