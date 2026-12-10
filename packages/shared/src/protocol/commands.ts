import { z } from 'zod';
import { TEAM_NAME_MAX_LENGTH } from '../constants';

/** Team names are shown on the projector: no control/format characters, no angle brackets. */
export const teamNameSchema = z
  .string()
  .trim()
  .min(1, 'Team name is required')
  .max(TEAM_NAME_MAX_LENGTH, `Team name must be at most ${TEAM_NAME_MAX_LENGTH} characters`)
  .regex(/^[^\p{C}<>]+$/u, 'Team name contains invalid characters');

const version = z.number().int().min(0);

/**
 * Commands the teacher dashboard may send (Phase 1 subset — see docs/REALTIME_PROTOCOL.md §5).
 * `expectedVersion` makes flow commands safe against double-clicks and two teacher devices.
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
  z.strictObject({ type: z.literal('end_session'), expectedVersion: version }),
]);
export type TeacherCommand = z.infer<typeof teacherCommandSchema>;
