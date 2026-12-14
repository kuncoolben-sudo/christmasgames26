import { Router } from 'express';
import { loginRequestSchema, type LoginResponse, type TeacherProfile } from '@reindeer/shared';
import { getDummyHash, verifyPassword } from '../auth/password';
import type { ServerContext } from '../context';
import { AppError } from '../errors';
import { parseWith, requireTeacher, teacherOf } from './http';
import type { RouteLimiters } from './rate-limits';

export function authRouter(ctx: ServerContext, limiters: RouteLimiters): Router {
  const router = Router();

  router.post('/auth/login', ...limiters.login, async (req, res) => {
    const body = parseWith(loginRequestSchema, req.body);
    const username = body.username.trim().toLowerCase();

    const teacher = await ctx.store.teachers.findByUsername(username);
    // Always run one scrypt verification — for unknown users against a dummy hash — so response time and error
    // message do not reveal whether the account exists.
    const passwordOk = await verifyPassword(
      body.password,
      teacher?.passwordHash ?? (await getDummyHash()),
    );
    if (!teacher || !teacher.isActive || !passwordOk) {
      throw new AppError('UNAUTHENTICATED', 'Wrong username or password');
    }

    await ctx.store.teachers.touchLogin(teacher.id, ctx.clock.now());
    const { token, expiresAt } = await ctx.tokens.signTeacher(teacher.id);
    const response: LoginResponse = {
      token,
      expiresAt: expiresAt.toISOString(),
      teacher: {
        id: teacher.id,
        username: teacher.username,
        displayName: teacher.displayName,
        isAdmin: teacher.isAdmin,
      },
    };
    ctx.logger.info({ teacherId: teacher.id }, 'teacher logged in');
    res.json(response);
  });

  router.get('/auth/me', requireTeacher(ctx), (_req, res) => {
    const teacher = teacherOf(res);
    const profile: TeacherProfile = {
      id: teacher.id,
      username: teacher.username,
      displayName: teacher.displayName,
      isAdmin: teacher.isAdmin,
    };
    res.json({ teacher: profile });
  });

  return router;
}
