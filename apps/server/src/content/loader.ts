import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { z } from 'zod';
import {
  bossFileSchema,
  emojiFileSchema,
  pictureFileSchema,
  teamsFileSchema,
  type ContentStatus,
  type Question,
  type TeamTemplate,
} from '@reindeer/shared';

/**
 * Loads and validates the authoring files in /content. Invalid content is a start-up error: a lesson must never
 * begin with a malformed question set (docs/GDD.md §11).
 */

export class ContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentError';
  }
}

export interface LoadedContent {
  teams: TeamTemplate[];
  /** All 25 questions in play order: emoji (10), picture (10), boss (5). */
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

export async function loadContent(dir: string): Promise<LoadedContent> {
  const [teams, emoji, picture, boss] = await Promise.all([
    readValidated(dir, 'teams.json', teamsFileSchema),
    readValidated(dir, 'questions/emoji-challenge.json', emojiFileSchema),
    readValidated(dir, 'questions/picture-quiz.json', pictureFileSchema),
    readValidated(dir, 'questions/boss-battle.json', bossFileSchema),
  ]);
  const questions: Question[] = [...emoji.questions, ...picture.questions, ...boss.questions];
  const status: ContentStatus = [emoji.status, picture.status, boss.status].every(
    (s) => s === 'approved',
  )
    ? 'approved'
    : 'sample';
  const version = createHash('sha256')
    .update(JSON.stringify({ teams: teams.teams, questions }))
    .digest('hex')
    .slice(0, 12);
  return { teams: teams.teams, questions, version, status };
}
