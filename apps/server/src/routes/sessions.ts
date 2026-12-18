import { Router } from 'express';
import {
  createSessionRequestSchema,
  pairingRequestSchema,
  redeemRequestSchema,
  type PairingResponse,
  type RedeemResponse,
} from '@reindeer/shared';
import type { ServerContext } from '../context';
import { AppError } from '../errors';
import { summarizeState } from '../game/session-manager';
import { parseWith, requireTeacher, sessionIdParam, teacherOf } from './http';
import type { RouteLimiters } from './rate-limits';

export function sessionsRouter(ctx: ServerContext): Router {
  const router = Router();
  const teacherOnly = requireTeacher(ctx);

  router.get('/sessions', teacherOnly, async (_req, res) => {
    res.json({ sessions: await ctx.sessions.list(teacherOf(res).id) });
  });

  router.post('/sessions', teacherOnly, async (req, res) => {
    const body = parseWith(createSessionRequestSchema, req.body);
    const session = await ctx.sessions.create(teacherOf(res).id, body.title, body.game);
    res.status(201).json({ session });
  });

  router.get('/sessions/:id', teacherOnly, async (req, res) => {
    const engine = await ctx.sessions.getOwned(sessionIdParam(req), teacherOf(res).id);
    res.json({ session: summarizeState(engine.state) });
  });

  // Only a finished or aborted game; everything stored about it goes too (docs/DATABASE.md).
  router.delete('/sessions/:id', teacherOnly, async (req, res) => {
    const sessionId = sessionIdParam(req);
    await ctx.sessions.deleteClosed(sessionId, teacherOf(res).id);
    ctx.pairing.revokeSession(sessionId);
    res.status(204).end();
  });

  router.post('/sessions/:id/pairing', teacherOnly, async (req, res) => {
    const teacher = teacherOf(res);
    const engine = await ctx.sessions.getOwned(sessionIdParam(req), teacher.id);
    const body = parseWith(pairingRequestSchema, req.body);
    if (engine.state.status !== 'active')
      throw new AppError('SESSION_CLOSED', 'This session has ended');

    const { code, expiresAt } = ctx.pairing.issue({
      sessionId: engine.sessionId,
      role: body.role,
      teacherId: teacher.id,
    });
    const response: PairingResponse = { code, role: body.role, expiresAt: expiresAt.toISOString() };
    res.status(201).json(response);
  });

  router.post('/sessions/:id/devices/revoke', teacherOnly, async (req, res) => {
    const teacher = teacherOf(res);
    const engine = await ctx.sessions.getOwned(sessionIdParam(req), teacher.id);
    ctx.pairing.revokeSession(engine.sessionId);
    // Bumping the epoch invalidates every device token; the realtime gateway reacts to the change by
    // disconnecting the display and scanner sockets of this session.
    const result = engine.revokeDevices({ role: 'teacher', id: teacher.id });
    if (!result.ok) throw new AppError(result.error.code, result.error.message);
    res.json({ deviceEpoch: result.deviceEpoch });
  });

  return router;
}

export function pairingRouter(ctx: ServerContext, limiters: RouteLimiters): Router {
  const router = Router();

  router.post('/pair/redeem', ...limiters.redeem, async (req, res) => {
    const body = parseWith(redeemRequestSchema, req.body);
    const grant = ctx.pairing.redeem(body.code);
    if (!grant) throw new AppError('PAIRING_INVALID', 'That code is wrong or has expired');

    const engine = await ctx.sessions.get(grant.sessionId);
    if (!engine || engine.state.status === 'aborted') {
      throw new AppError('SESSION_CLOSED', 'That session is no longer available');
    }
    const deviceId = ctx.ids.uuid();
    const { token, expiresAt } = await ctx.tokens.signDevice({
      sessionId: engine.sessionId,
      role: grant.role,
      epoch: engine.state.deviceEpoch,
      deviceId,
    });
    engine.audit('device_paired', { role: grant.role }, { role: grant.role, id: deviceId });

    const response: RedeemResponse = {
      token,
      role: grant.role,
      sessionId: engine.sessionId,
      expiresAt: expiresAt.toISOString(),
    };
    res.json(response);
  });

  return router;
}
