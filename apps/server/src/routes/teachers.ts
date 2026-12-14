import { Router, type Request } from 'express';
import {
  createTeacherRequestSchema,
  setTeacherActiveRequestSchema,
  setTeacherPasswordRequestSchema,
  type TeacherAccount,
} from '@reindeer/shared';
import { hashPassword } from '../auth/password';
import type { ServerContext } from '../context';
import type { TeacherRecord } from '../db/repositories/types';
import { AppError } from '../errors';
import { isUuid } from '../util/uuid';
import { parseWith, requireTeacher, teacherOf } from './http';

/** What an admin sees of an account: never the password hash. */
export function teacherAccountOf(teacher: TeacherRecord): TeacherAccount {
  return {
    id: teacher.id,
    username: teacher.username,
    displayName: teacher.displayName,
    isAdmin: teacher.isAdmin,
    isActive: teacher.isActive,
    createdAt: teacher.createdAt,
    lastLoginAt: teacher.lastLoginAt,
  };
}

function teacherIdParam(req: Request): string {
  const id = req.params['id'];
  if (!isUuid(id)) throw new AppError('NOT_FOUND', 'Teacher not found');
  return id;
}

/**
 * Teacher accounts, managed on the web by an admin teacher (docs/SECURITY.md §2): list, create (the server hashes
 * the password), set a new password, and turn sign-in off or on. Accounts are never deleted: their games stay theirs.
 */
export function teachersRouter(ctx: ServerContext): Router {
  const router = Router();
  const signedIn = requireTeacher(ctx);

  const requireAdmin = (teacher: TeacherRecord): void => {
    if (!teacher.isAdmin) {
      throw new AppError('FORBIDDEN', 'Only an admin teacher can manage accounts');
    }
  };

  router.get('/teachers', signedIn, async (_req, res) => {
    requireAdmin(teacherOf(res));
    const teachers = await ctx.store.teachers.list();
    res.json({ teachers: teachers.map(teacherAccountOf) });
  });

  router.post('/teachers', signedIn, async (req, res) => {
    const admin = teacherOf(res);
    requireAdmin(admin);
    const body = parseWith(createTeacherRequestSchema, req.body);
    if (await ctx.store.teachers.findByUsername(body.username)) {
      throw new AppError('USERNAME_TAKEN', 'That username is already used by another account');
    }
    const passwordHash = await hashPassword(body.password);
    let created: TeacherRecord;
    try {
      created = await ctx.store.teachers.create({
        username: body.username,
        displayName: body.displayName,
        passwordHash,
      });
    } catch (error) {
      // Two admins creating the same username at once: the unique index decides.
      if (await ctx.store.teachers.findByUsername(body.username)) {
        throw new AppError('USERNAME_TAKEN', 'That username is already used by another account');
      }
      throw error;
    }
    ctx.logger.info({ teacherId: created.id, by: admin.id }, 'teacher account created');
    res.status(201).json({ teacher: teacherAccountOf(created) });
  });

  router.post('/teachers/:id/password', signedIn, async (req, res) => {
    const admin = teacherOf(res);
    requireAdmin(admin);
    const id = teacherIdParam(req);
    const body = parseWith(setTeacherPasswordRequestSchema, req.body);
    const passwordHash = await hashPassword(body.password);
    if (!(await ctx.store.teachers.setPasswordHash(id, passwordHash))) {
      throw new AppError('NOT_FOUND', 'Teacher not found');
    }
    ctx.logger.info({ teacherId: id, by: admin.id }, 'teacher password set');
    res.status(204).end();
  });

  router.post('/teachers/:id/active', signedIn, async (req, res) => {
    const admin = teacherOf(res);
    requireAdmin(admin);
    const id = teacherIdParam(req);
    const body = parseWith(setTeacherActiveRequestSchema, req.body);
    if (id === admin.id && !body.active) {
      // The admin would lock themselves out, and the school with them.
      throw new AppError('INVALID_TRANSITION', 'You cannot turn off your own account');
    }
    const updated = await ctx.store.teachers.setActive(id, body.active);
    if (!updated) throw new AppError('NOT_FOUND', 'Teacher not found');
    ctx.logger.info(
      { teacherId: id, by: admin.id, active: body.active },
      'teacher account turned on or off',
    );
    res.json({ teacher: teacherAccountOf(updated) });
  });

  return router;
}
