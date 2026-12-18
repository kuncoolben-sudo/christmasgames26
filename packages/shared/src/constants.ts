/**
 * Frozen game constants. These encode the confirmed project rules — change them only on an explicit
 * decision from the project owner (see docs/GDD.md §5 and CLAUDE.md).
 */

/**
 * Bumped when the wire format changes in a way old clients cannot understand.
 * 2 = Phase 3: the views carry the current question and who has answered; `scan:submit` and the answer commands exist.
 * 3 = Phase 4: the display's view carries the race (`race`: every team's track position, rank and the activity awards).
 */
export const PROTOCOL_VERSION = 3;

/** Exactly 10 teams, exactly one QR card per team. */
export const TEAM_COUNT = 10;

/** Answer choices selected by rotating the QR card. */
export const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;
export type OptionKey = (typeof OPTION_KEYS)[number];

export const ACTIVITY_IDS = ['emoji_challenge', 'picture_quiz', 'boss_battle'] as const;
export type ActivityId = (typeof ACTIVITY_IDS)[number];

/**
 * The games of the app. Both are played with the same ten QR cards, devices and rules; they differ in story, look and
 * questions. `christmas` is game 1 (docs/GDD.md), `new_year` game 2 (docs/GDD_NEW_YEAR.md). A session plays one of them,
 * chosen by the teacher when it is created.
 */
export const GAME_IDS = ['christmas', 'new_year'] as const;
export type GameId = (typeof GAME_IDS)[number];
/** The game of a session that does not say which (every session created before game 2 existed). */
export const DEFAULT_GAME_ID: GameId = 'christmas';

export function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && (GAME_IDS as readonly string[]).includes(value);
}

/** How many questions each activity has, per game. */
export const GAME_QUESTION_COUNTS = {
  christmas: { emoji_challenge: 10, picture_quiz: 10, boss_battle: 5 },
  new_year: { emoji_challenge: 12, picture_quiz: 12, boss_battle: 8 },
} as const satisfies Record<GameId, Record<ActivityId, number>>;

/** The questions of game 1 (the Christmas game). */
export const QUESTIONS_PER_ACTIVITY = GAME_QUESTION_COUNTS.christmas;

/** All the questions of a game, every activity together. */
export function totalQuestions(game: GameId): number {
  const counts: Record<ActivityId, number> = GAME_QUESTION_COUNTS[game];
  return ACTIVITY_IDS.reduce((sum, activity) => sum + counts[activity], 0);
}

/** All the questions of game 1 (the Christmas game). */
export const TOTAL_QUESTIONS = 25;

/**
 * The race (docs/GDD.md §5). The track is 100 units long and every question of the game is worth an equal share of it,
 * so a team that answers everything correctly reaches the finish (the Grinch's lair, the clock tower) exactly. Progress
 * is counted for each team separately, from its own correct answers.
 */
export const RACE_TRACK_LENGTH = 100;

/** How far one right answer moves a team in `game` (game 1: 100 ÷ 25 = 4; game 2: 100 ÷ 32 = 3.125). */
export function raceUnitsPerCorrect(game: GameId): number {
  return RACE_TRACK_LENGTH / totalQuestions(game);
}

/** How far one right answer moves a team in game 1. */
export const RACE_UNITS_PER_CORRECT = raceUnitsPerCorrect('christmas');
/** The race is run in one leg per activity, in the order the activities are played. */
export const RACE_LEGS = ACTIVITY_IDS;
export const RACE_LEG_COUNT = RACE_LEGS.length;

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
