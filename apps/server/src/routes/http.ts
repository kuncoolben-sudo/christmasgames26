import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';
import { AppError } from '../errors';
import type { TeacherRecord } from '../db/repositories/types';
import type { ServerContext } from '../context';
import { isUuid } from '../util/uuid';

/** Locals set by `requireTeacher`. */
export interface TeacherLocals extends Record<string, unknown> {
  teacher: TeacherRecord;
}

export type TeacherResponse = Response<unknown, TeacherLocals>;

/** Parses an untrusted payload; the first problem becomes a 400 with a readable message. */
export function parseWith<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const where = issue && issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
  throw new AppError(
    'INVALID_PAYLOAD',
    `Invalid request — ${where}${issue?.message ?? 'bad payload'}`,
  );
}

export function sessionIdParam(req: Request): string {
  const id = req.params['id'];
  if (!isUuid(id)) throw new AppError('NOT_FOUND', 'Session not found');
  return id;
}

const BEARER = /^Bearer\s+(\S+)$/i;

/** Verifies the bearer token, checks the teacher still exists and is active, and exposes them to the handler. */
export function requireTeacher(ctx: ServerContext): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    void (async () => {
      const header = req.headers.authorization;
      const match = header ? BEARER.exec(header) : null;
      if (!match?.[1]) throw new AppError('UNAUTHENTICATED', 'Invalid or missing credentials');
      const verified = await ctx.tokens.verify(match[1]);
      if (verified.kind !== 'teacher') {
        throw new AppError('FORBIDDEN', 'This credential cannot be used here');
      }
      const teacher = await ctx.store.teachers.findById(verified.teacherId);
      if (!teacher?.isActive)
        throw new AppError('UNAUTHENTICATED', 'Invalid or missing credentials');
      res.locals['teacher'] = teacher;
    })().then(
      () => {
        next();
      },
      (error: unknown) => {
        next(error);
      },
    );
  };
}

export function teacherOf(res: Response): TeacherRecord {
  return (res as TeacherResponse).locals.teacher;
}
