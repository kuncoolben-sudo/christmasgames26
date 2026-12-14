import type { Server as HttpServer } from 'node:http';
import { Server, type DefaultEventsMap, type Namespace, type Socket } from 'socket.io';
import {
  ALLOWED_CLIENT_EVENTS,
  NAMESPACES,
  PROTOCOL_VERSION,
  SOCKET_TUNING,
  fail,
  scanCheckRequestSchema,
  scanSubmitRequestSchema,
  scannerCommandSchema,
  teacherCommandSchema,
  type Ack,
  type Presence,
  type RevokedReason,
  type Role,
  type ScanSubmitResult,
  type StateSyncPayload,
} from '@reindeer/shared';
import type { ServerContext } from '../context';
import { findCardTeam, resolveCard, toScannedTeam } from '../game/card-resolver';
import type { EngineChange, GameEngine } from '../game/engine';
import { buildDisplayView, buildScannerView, buildTeacherView } from '../game/views';
import { authenticateHandshake, toConnectError } from './handshake';
import { PresenceTracker } from './presence';
import { TokenBucket } from './rate-limit';

/**
 * The realtime gateway: three Socket.IO namespaces (one per role) around the session manager.
 * It authenticates sockets, keeps presence, enforces per-socket abuse limits and turns every engine change into a
 * role-specific `state:sync` snapshot. It never holds game rules — those live in the state machine.
 */

export interface SocketData {
  role: Role;
  sessionId: string;
  actorId: string;
  expiresAtMs: number;
}

type Nsp = Namespace<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;
type ClientSocket = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;

/** The part of a socket / broadcast operator the typed helpers below need. */
interface Emitter {
  emit(event: string, ...args: unknown[]): unknown;
}

const roomOf = (sessionId: string): string => `session:${sessionId}`;

/** Per-socket packet budget (burst, then steady rate per second). */
const PACKET_BUDGET: Record<Role, { capacity: number; perSecond: number }> = {
  teacher: { capacity: 20, perSecond: 10 },
  display: { capacity: 10, perSecond: 2 },
  scanner: { capacity: 40, perSecond: 20 },
};
/** A socket that keeps sending forbidden/over-limit packets is cut off. */
const MAX_VIOLATIONS = 25;
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

// Typed emit helpers: the event names and payload shapes come from @reindeer/shared (the same contract the web app
// compiles against), so a mismatch cannot hide in a stringly-typed `emit`.
const emitSync = <V>(target: Emitter, payload: StateSyncPayload<V>): void => {
  target.emit('state:sync', payload);
};
const emitPresence = (target: Emitter, presence: Presence): void => {
  target.emit('presence:update', presence);
};
const emitRevoked = (target: Emitter, reason: RevokedReason): void => {
  target.emit('session:revoked', { reason });
};

function reply(ack: unknown, payload: unknown): void {
  if (typeof ack !== 'function') return;
  try {
    ack(payload);
  } catch {
    // A throwing ack callback is the client's problem; it must never take the server down.
  }
}

/**
 * Socket.IO puts the acknowledgement callback LAST, so an emit without a payload delivers it as the first argument.
 * Reading it from the right place means a malformed client still gets an `INVALID_PAYLOAD` answer instead of silence.
 */
function payloadAndAck(first: unknown, second: unknown): { payload: unknown; ack: unknown } {
  if (typeof second === 'function') return { payload: first, ack: second };
  if (typeof first === 'function') return { payload: undefined, ack: first };
  return { payload: first, ack: undefined };
}

export interface Realtime {
  io: Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>;
  /** How many devices (teacher, projector, phone) of a session are connected to this instance right now. */
  devicesConnected(sessionId: string): number;
  /** Disconnects every client and closes the underlying HTTP server. */
  close(): Promise<void>;
}

export function createRealtime(httpServer: HttpServer, ctx: ServerContext): Realtime {
  const { config, logger, sessions, queue, clock } = ctx;

  const io = new Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>(
    httpServer,
    {
      serveClient: false,
      cors: { origin: config.webOrigins, methods: ['GET', 'POST'] },
      // Browsers always send Origin on the handshake; non-browser clients (tests, curl) do not. Auth is by token,
      // so this is defence in depth, not the primary control.
      allowRequest: (req, callback) => {
        const origin = req.headers.origin;
        if (!origin || config.webOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        logger.warn({ origin }, 'socket connection from a disallowed origin was refused');
        callback('Origin not allowed', false);
      },
      transports: [...SOCKET_TUNING.transports],
      pingInterval: SOCKET_TUNING.pingIntervalMs,
      pingTimeout: SOCKET_TUNING.pingTimeoutMs,
      maxHttpBufferSize: SOCKET_TUNING.maxPayloadBytes,
      connectTimeout: 10_000,
    },
  );

  const namespaces: Record<Role, Nsp> = {
    teacher: io.of(NAMESPACES.teacher),
    display: io.of(NAMESPACES.display),
    scanner: io.of(NAMESPACES.scanner),
  };

  const hasListeners = (role: Role, sessionId: string): boolean =>
    (namespaces[role].adapter.rooms.get(roomOf(sessionId))?.size ?? 0) > 0;

  const envelope = <V>(version: number, view: V): StateSyncPayload<V> => ({
    protocol: PROTOCOL_VERSION,
    version,
    serverTime: clock.now().getTime(),
    view,
  });

  // ---- views ------------------------------------------------------------------------------------------------

  const sendTeacherState = (target: Emitter, engine: GameEngine): void => {
    const view = buildTeacherView(engine.state, {
      persistence: queue.health(),
      recentEvents: engine.recentEvents(),
      question: engine.currentQuestion(),
    });
    emitSync(target, envelope(engine.state.version, view));
  };

  const sendStateTo = (role: Role, target: Emitter, engine: GameEngine): void => {
    switch (role) {
      case 'teacher':
        sendTeacherState(target, engine);
        return;
      case 'display':
        emitSync(
          target,
          envelope(engine.state.version, buildDisplayView(engine.state, engine.currentQuestion())),
        );
        return;
      case 'scanner':
        emitSync(target, envelope(engine.state.version, buildScannerView(engine.state)));
        return;
    }
  };

  // ---- presence ---------------------------------------------------------------------------------------------

  const presence = new PresenceTracker((sessionId, counts) => {
    emitPresence(namespaces.teacher.to(roomOf(sessionId)), counts);
  });

  // ---- broadcasting engine changes --------------------------------------------------------------------------

  const disconnectDevices = (sessionId: string, reason: RevokedReason): void => {
    for (const role of ['display', 'scanner'] as const) {
      const room = roomOf(sessionId);
      emitRevoked(namespaces[role].to(room), reason);
      // `true` closes the transport; it is drained first, so the `session:revoked` event above is delivered.
      namespaces[role].in(room).disconnectSockets(true);
    }
  };

  const broadcast = (engine: GameEngine, change: EngineChange): void => {
    const sessionId = engine.sessionId;
    // Revoked devices must not receive anything more than the revocation notice.
    if (change.reason === 'revoke') disconnectDevices(sessionId, 'devices_revoked');

    if (hasListeners('teacher', sessionId)) {
      sendStateTo('teacher', namespaces.teacher.to(roomOf(sessionId)), engine);
    }
    if (change.stateChanged) {
      for (const role of ['display', 'scanner'] as const) {
        if (hasListeners(role, sessionId))
          sendStateTo(role, namespaces[role].to(roomOf(sessionId)), engine);
      }
    }
    if (change.stateChanged && change.state.status === 'aborted') {
      disconnectDevices(sessionId, 'session_closed');
    }
  };
  const stopChanges = sessions.onChange(broadcast);
  // A deleted session is gone for every screen: devices get the closing notice, teacher tabs are simply cut off
  // (their reconnect is refused with NOT_FOUND, and the dashboard goes back to the list of games).
  const stopDeletes = sessions.onDelete((sessionId) => {
    disconnectDevices(sessionId, 'session_closed');
    namespaces.teacher.in(roomOf(sessionId)).disconnectSockets(true);
  });

  // The teacher's dashboard shows the persistence health, which changes independently of the game state.
  const stopHealth = queue.onHealthChange(() => {
    for (const engine of sessions.liveEngines()) {
      if (hasListeners('teacher', engine.sessionId)) {
        sendTeacherState(namespaces.teacher.to(roomOf(engine.sessionId)), engine);
      }
    }
  });

  // ---- connections ------------------------------------------------------------------------------------------

  const handleConnection = (role: Role, socket: ClientSocket): void => {
    const { sessionId, actorId, expiresAtMs } = socket.data;
    const room = roomOf(sessionId);
    const allowed = new Set<string>(ALLOWED_CLIENT_EVENTS[role]);
    const budget = PACKET_BUDGET[role];
    const bucket = new TokenBucket(budget.capacity, budget.perSecond, () => clock.now().getTime());
    let violations = 0;

    // Everything below that listens for packets is registered synchronously, so nothing sent right after the
    // handshake can be lost.

    // 1. Packet gate: unknown events and flooding are rejected before any handler runs.
    socket.use((packet, next) => {
      const [event, ...rest] = packet as unknown[];
      const ack = rest[rest.length - 1];
      const rejection =
        typeof event !== 'string' || !allowed.has(event)
          ? fail('FORBIDDEN', 'This event is not allowed')
          : !bucket.take()
            ? fail('RATE_LIMITED', 'Too many requests — slow down')
            : null;
      if (!rejection) {
        next();
        return;
      }
      reply(ack, rejection);
      violations += 1;
      if (violations >= MAX_VIOLATIONS) {
        logger.warn({ sessionId, role }, 'socket disconnected after repeated violations');
        socket.disconnect(true);
      }
    });

    // 2. Handlers (all reply through the acknowledgement callback; nothing fails silently).
    socket.on('client:ping', (ack: unknown) => {
      reply(ack, clock.now().getTime());
    });

    socket.on('state:request', (ack: unknown) => {
      void (async () => {
        try {
          const engine = await sessions.get(sessionId);
          if (!engine) {
            reply(ack, fail('NOT_FOUND', 'Session not found'));
            return;
          }
          sendStateTo(role, socket, engine);
          reply(ack, { ok: true, version: engine.state.version } satisfies Ack<{
            version: number;
          }>);
        } catch (error) {
          logger.error({ err: error, sessionId }, 'state:request failed');
          reply(ack, fail('INTERNAL', 'Could not read the game state'));
        }
      })();
    });

    if (role === 'teacher') {
      socket.on('teacher:command', (first: unknown, second: unknown) => {
        const { payload, ack } = payloadAndAck(first, second);
        const parsed = teacherCommandSchema.safeParse(payload);
        if (!parsed.success) {
          reply(ack, fail('INVALID_PAYLOAD', 'That command is not valid'));
          return;
        }
        void (async () => {
          try {
            const engine = sessions.peek(sessionId) ?? (await sessions.get(sessionId));
            if (!engine) {
              reply(ack, fail('NOT_FOUND', 'Session not found'));
              return;
            }
            reply(ack, engine.dispatch(parsed.data, { role: 'teacher', id: actorId }));
          } catch (error) {
            logger.error({ err: error, sessionId }, 'teacher:command failed');
            reply(ack, fail('INTERNAL', 'The command could not be processed'));
          }
        })();
      });
    }

    if (role === 'scanner') {
      // Phase 2 dry run: "whose card is this?" Validates the card text against the live roster; changes nothing.
      // The payload is deliberately never logged (docs/SECURITY.md).
      socket.on('scan:check', (first: unknown, second: unknown) => {
        const { payload, ack } = payloadAndAck(first, second);
        const parsed = scanCheckRequestSchema.safeParse(payload);
        if (!parsed.success) {
          reply(ack, fail('INVALID_PAYLOAD', 'That scan is not valid'));
          return;
        }
        void (async () => {
          try {
            const engine = sessions.peek(sessionId) ?? (await sessions.get(sessionId));
            if (!engine) {
              reply(ack, fail('NOT_FOUND', 'Session not found'));
              return;
            }
            reply(ack, resolveCard(engine.state.teams, parsed.data.payload));
          } catch (error) {
            logger.error({ err: error, sessionId }, 'scan:check failed');
            reply(ack, fail('INTERNAL', 'The card could not be checked'));
          }
        })();
      });

      // Phase 3: the answer. The phone says "this card shows letter X"; WHO the card belongs to, whether the
      // question takes answers, whether the team already answered and whether the letter is right are all decided
      // here. Only the outcome is logged, never the card text.
      socket.on('scan:submit', (first: unknown, second: unknown) => {
        const { payload, ack } = payloadAndAck(first, second);
        const parsed = scanSubmitRequestSchema.safeParse(payload);
        if (!parsed.success) {
          reply(ack, fail('INVALID_PAYLOAD', 'That answer is not valid'));
          return;
        }
        void (async () => {
          try {
            const engine = sessions.peek(sessionId) ?? (await sessions.get(sessionId));
            if (!engine) {
              reply(ack, fail('NOT_FOUND', 'Session not found'));
              return;
            }
            const card = findCardTeam(engine.state.teams, parsed.data.payload);
            if (!card.ok) {
              reply(ack, card satisfies ScanSubmitResult);
              return;
            }
            const team = toScannedTeam(card.team);
            const outcome = engine.submitAnswer(
              { teamId: card.team.id, option: parsed.data.option, meta: parsed.data.meta ?? null },
              { role: 'scanner', id: actorId },
            );
            const result: ScanSubmitResult = outcome.ok
              ? { ok: true, team, option: outcome.answer.option }
              : {
                  ok: false,
                  error: outcome.error,
                  team,
                  ...(outcome.existing ? { recordedOption: outcome.existing.option } : {}),
                };
            reply(ack, result);
          } catch (error) {
            logger.error({ err: error, sessionId }, 'scan:submit failed');
            reply(ack, fail('INTERNAL', 'The answer could not be processed'));
          }
        })();
      });

      // The teacher's phone runs the lesson too: the next step and the end of the game, nothing else. The schema
      // admits only those two; the engine checks the step is legal and `expectedVersion` is current, exactly as for
      // the dashboard, and records the scanner as the actor (docs/SECURITY.md §3).
      socket.on('scan:command', (first: unknown, second: unknown) => {
        const { payload, ack } = payloadAndAck(first, second);
        const parsed = scannerCommandSchema.safeParse(payload);
        if (!parsed.success) {
          reply(ack, fail('INVALID_PAYLOAD', 'That command is not valid'));
          return;
        }
        void (async () => {
          try {
            const engine = sessions.peek(sessionId) ?? (await sessions.get(sessionId));
            if (!engine) {
              reply(ack, fail('NOT_FOUND', 'Session not found'));
              return;
            }
            reply(ack, engine.dispatch(parsed.data, { role: 'scanner', id: actorId }));
          } catch (error) {
            logger.error({ err: error, sessionId }, 'scan:command failed');
            reply(ack, fail('INTERNAL', 'The command could not be processed'));
          }
        })();
      });
    }

    // 3. Membership, presence and the initial snapshot.
    void socket.join(room);
    presence.join(sessionId, role);

    // A credential that expires while the socket is open ends the connection; the client must log in / pair again.
    const expiryTimer = setTimeout(
      () => {
        socket.disconnect(true);
      },
      Math.min(MAX_TIMEOUT_MS, Math.max(0, expiresAtMs - clock.now().getTime())),
    );
    expiryTimer.unref();

    socket.on('disconnect', () => {
      clearTimeout(expiryTimer);
      presence.leave(sessionId, role);
    });

    void (async () => {
      try {
        const engine = await sessions.get(sessionId);
        if (!engine || !socket.connected) return;
        sendStateTo(role, socket, engine);
        if (role === 'teacher') emitPresence(socket, presence.get(sessionId));
      } catch (error) {
        logger.error({ err: error, sessionId, role }, 'initial state:sync failed');
      }
    })();
  };

  for (const role of ['teacher', 'display', 'scanner'] as const) {
    const nsp = namespaces[role];
    nsp.use((socket, next) => {
      authenticateHandshake(role, socket.handshake.auth, ctx).then(
        (result) => {
          socket.data = {
            role,
            sessionId: result.sessionId,
            actorId: result.actorId,
            expiresAtMs: result.expiresAtMs,
          };
          next();
        },
        (error: unknown) => {
          next(toConnectError(error, logger));
        },
      );
    });
    nsp.on('connection', (socket) => {
      handleConnection(role, socket);
    });
  }

  return {
    io,
    devicesConnected: (sessionId) => {
      const counts = presence.get(sessionId);
      return counts.display + counts.scanner + counts.teacher;
    },
    close: async () => {
      stopChanges();
      stopDeletes();
      stopHealth();
      await io.close(); // also closes the HTTP server it is attached to
    },
  };
}
