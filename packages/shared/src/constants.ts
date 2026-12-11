/**
 * Frozen game constants. These encode the confirmed project rules — change them only on an explicit
 * decision from the project owner (see docs/GDD.md §5 and CLAUDE.md).
 */

/**
 * Bumped when the wire format changes in a way old clients cannot understand.
 * 2 = Phase 3: the views carry the current question and who has answered; `scan:submit` and the answer commands exist.
 */
export const PROTOCOL_VERSION = 2;

/** Exactly 10 teams, exactly one QR card per team. */
export const TEAM_COUNT = 10;

/** Answer choices selected by rotating the QR card. */
export const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;
export type OptionKey = (typeof OPTION_KEYS)[number];

export const ACTIVITY_IDS = ['emoji_challenge', 'picture_quiz', 'boss_battle'] as const;
export type ActivityId = (typeof ACTIVITY_IDS)[number];

export const QUESTIONS_PER_ACTIVITY = {
  emoji_challenge: 10,
  picture_quiz: 10,
  boss_battle: 5,
} as const satisfies Record<ActivityId, number>;

export const TOTAL_QUESTIONS = 25;

/** Where an answer came from: the teacher's scanner phone, or typed in by the teacher (the fallback). */
export const ANSWER_SOURCES = ['scanner', 'teacher'] as const;
export type AnswerSource = (typeof ANSWER_SOURCES)[number];

export const POINTS_PER_CORRECT = 10;
export const BOSS_MAX_HP = 100;
export const BOSS_DAMAGE_PER_CORRECT = 10;

export const TEAM_NAME_MAX_LENGTH = 24;
export const SESSION_TITLE_MAX_LENGTH = 60;

/** Unambiguous alphabet: no 0/O or 1/I. 32 symbols. */
export const PAIRING_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PAIRING_CODE_LENGTH = 6;

export const DEVICE_ROLES = ['display', 'scanner'] as const;
export type DeviceRole = (typeof DEVICE_ROLES)[number];

export const ROLES = ['teacher', 'display', 'scanner'] as const;
export type Role = (typeof ROLES)[number];

/** Socket.IO namespace per role. */
export const NAMESPACES = {
  teacher: '/teacher',
  display: '/display',
  scanner: '/scanner',
} as const satisfies Record<Role, string>;
