import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { z } from 'zod';
import {
  activityFileSchemas,
  GAME_IDS,
  teamsFileSchema,
  type ContentStatus,
  type GameId,
  type Question,
  type TeamTemplate,
} from '@reindeer/shared';

/**
 * Loads and validates the authoring files in /content, for every game. Invalid content is a start-up error: a lesson
 * must never begin with a malformed question set (docs/GDD.md §11, docs/GDD_NEW_YEAR.md §8).
 */

/** Where each game's files are, below the content directory: game 1 at the top (as before game 2 existed). */
export const GAME_CONTENT_DIRS: Readonly<Record<GameId, string>> = {
  christmas: '',
  new_year: 'new-year',
};

export class ContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentError';
  }
}

export interface LoadedContent {
  game: GameId;
  teams: TeamTemplate[];
  /** All the game's questions in play order: emoji, picture, boss (game 1: 10 + 10 + 5; game 2: 12 + 12 + 8). */
  questions: Question[];
  /** Short hash of the validated content; stored with every session for reproducibility. */
  version: string;
  /** `sample` unless every file has been marked `approved` by the teacher. */
  status: ContentStatus;
}

async function readValidated<S extends z.ZodType>(
  dir: string,
  relative: string,
  schema: S,
): Promise<z.output<S>> {
  let raw: string;
  try {
    raw = await readFile(path.join(dir, relative), 'utf8');
  } catch (error) {
    throw new ContentError(`Cannot read ${relative}: ${(error as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    throw new ContentError(`${relative} is not valid JSON: ${(error as Error).message}`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new ContentError(`${relative} is invalid:\n${issues.join('\n')}`);
  }
  return parsed.data;
}

/** The content of every game, by game. */
export type ContentLibrary = Readonly<Record<GameId, LoadedContent>>;

/** Loads one game's files from its folder below `dir`. */
export async function loadGameContent(dir: string, game: GameId): Promise<LoadedContent> {
  const at = (file: string) => path.posix.join(GAME_CONTENT_DIRS[game], file);
  const files = activityFileSchemas(game);
  const [teams, emoji, picture, boss] = await Promise.all([
    readValidated(dir, at('teams.json'), teamsFileSchema),
    readValidated(dir, at('questions/emoji-challenge.json'), files.emoji),
    readValidated(dir, at('questions/picture-quiz.json'), files.picture),
    readValidated(dir, at('questions/boss-battle.json'), files.boss),
  ]);
  const questions: Question[] = [...emoji.questions, ...picture.questions, ...boss.questions];
  const status: ContentStatus = [emoji.status, picture.status, boss.status].every(
    (s) => s === 'approved',
  )
    ? 'approved'
    : 'sample';
  // Game 1's hash is computed as it always was, so its sessions keep the content version they were created with.
  const hashed =
    game === 'christmas'
      ? { teams: teams.teams, questions }
      : { game, teams: teams.teams, questions };
  const version = createHash('sha256').update(JSON.stringify(hashed)).digest('hex').slice(0, 12);
  return { game, teams: teams.teams, questions, version, status };
}

/** Loads every game. One invalid file of any game stops the server. */
export async function loadContent(dir: string): Promise<ContentLibrary> {
  const loaded = await Promise.all(GAME_IDS.map((game) => loadGameContent(dir, game)));
  const library = {} as Record<GameId, LoadedContent>;
  for (const content of loaded) library[content.game] = content;
  return library;
}
