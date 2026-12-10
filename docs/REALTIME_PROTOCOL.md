# HTTP API and Socket.IO event architecture

The wire contract is implemented once, in [`packages/shared/src/protocol`](../packages/shared/src/protocol), as zod
schemas + TypeScript event maps used by **both** the server and the web app. This document is the human-readable
specification. Items marked **(P2)**, **(P3)**… are designed now but implemented in that phase.

## 1. Principles

1. **Server-authoritative.** Clients send *commands*; the server validates, applies and broadcasts the resulting *state*.
2. **One namespace per role** (`/teacher`, `/display`, `/scanner`). Each namespace has its own authentication, its own
   typed event map and its own whitelist of inbound events. A scanner socket physically cannot emit teacher commands.
3. **Snapshot-per-change.** After every state change the server emits a full, role-specific `state:sync`. There are no
   patches to lose or reorder. Clients keep the highest `version` they have seen.
4. **Every command is acknowledged** with `{ok:true,…}` or `{ok:false,error:{code,message}}`. Nothing fails silently.
5. **Secrets never leave the server** unless revealed: answer keys are absent from every view until the reveal step.
6. **Payloads are untrusted.** Every inbound payload is parsed with zod before use; unknown events are rejected and counted
   against the rate limit.

## 2. HTTP API (`/api`)

All bodies are JSON (≤ 10 KB). Errors have the shape `{ "error": { "code": "…", "message": "…" } }` with an HTTP status
that matches the code (400, 401, 403, 404, 409, 429, 500, 503).

| Method & path | Auth | Request → Response |
| --- | --- | --- |
| `GET /api/health` | none | liveness → `{status:"ok", uptimeSec, version}` |
| `GET /api/ready` | none | readiness (includes DB ping) → 200 / 503 `{status, store:"postgres"\|"memory"}` |
| `POST /api/auth/login` | none, **rate-limited** | `{username, password}` → `{token, expiresAt, teacher:{id,username,displayName}}` |
| `GET /api/auth/me` | teacher | → `{teacher}` |
| `GET /api/sessions` | teacher | own sessions, newest first → `{sessions: SessionSummary[]}` |
| `POST /api/sessions` | teacher | `{title}` → 201 `{session: SessionSummary}` (creates 10 teams + 25-question snapshot) |
| `GET /api/sessions/:id` | teacher (owner) | → `{session: SessionSummary}` |
| `POST /api/sessions/:id/pairing` | teacher (owner) | `{role:"display"\|"scanner"}` → `{code, role, expiresAt}` — single-use, 5 min |
| `POST /api/sessions/:id/devices/revoke` | teacher (owner) | bumps `device_epoch`, disconnects every device → `{deviceEpoch}` |
| `POST /api/pair/redeem` | none, **rate-limited** | `{code}` → `{token, role, sessionId, expiresAt}` |

`SessionSummary = {id, title, status, phase, paused, version, createdAt, updatedAt}`.

## 3. Authentication on the socket handshake

```ts
io(`${API}/teacher`, { auth: { token, sessionId } })   // teacher JWT + the session to control
io(`${API}/display`, { auth: { token } })              // device JWT (carries sessionId)
io(`${API}/scanner`, { auth: { token } })
```

Tokens travel in the Socket.IO `auth` payload — never in the URL — so they do not appear in proxy or access logs.
A namespace middleware verifies signature, expiry, issuer/audience, **role = namespace**, that the session exists and is
not closed for devices, that `epoch` matches (devices), and that the teacher **owns** the session. Rejections surface to
the client as `connect_error` with `err.message = <ErrorCode>` and **no automatic retry** (Socket.IO does not retry after
a middleware rejection), so the UI can show "re-pair this device" instead of looping.

### Device pairing flow

```mermaid
sequenceDiagram
  participant T as Teacher dashboard
  participant S as Server
  participant X as Display / Scanner device
  T->>S: POST /api/sessions/:id/pairing {role:"scanner"}   (teacher JWT)
  S-->>T: {code:"K7M2QX", expiresAt}
  Note over T: shows the code and a QR of /scanner?code=K7M2QX
  X->>S: POST /api/pair/redeem {code:"K7M2QX"}
  S-->>X: {token (device JWT, 12 h), role, sessionId}
  X->>S: socket connect /scanner {auth:{token}}
  S-->>X: state:sync (immediately)
  S-->>T: presence:update {scanner:1}
```

Codes are 6 characters from an unambiguous 32-symbol alphabet (no `0/O/1/I`), single-use, expire after 5 minutes, and
failed redemptions are rate-limited per IP.

## 4. Server → client events (all namespaces)

| Event | Payload | When |
| --- | --- | --- |
| `state:sync` | `{version:int, serverTime:int, view}` — `view` is `TeacherView`, `DisplayView` or `ScannerView` according to the namespace | on connect, after every state change, and in reply to `state:request` |
| `presence:update` | `{display:int, scanner:int, teacher:int}` — number of live sockets per role | on every connect/disconnect |
| `session:revoked` | `{reason:"devices_revoked"\|"session_closed"}` | just before the server disconnects a device |

### View contents

| Field | `TeacherView` | `DisplayView` | `ScannerView` |
| --- | --- | --- | --- |
| `sessionId`, `title`, `version`, `status` | ✔ | ✔ | ✔ |
| `flow` — `phase`, `paused`, `question{activity,index,total,status}` | ✔ | ✔ | ✔ |
| `teams` — `id, teamNo, name, color, emoji` | ✔ | ✔ | ✔ |
| `teams[].score` | ✔ | ✔ (revealed scores only) | — |
| `teams[].cardCode`, `correctCount` | ✔ | — | — |
| `boss{hp,maxHp}` | ✔ | ✔ | — |
| `allowedCommands`, `nextStep`, `persistence`, `recentEvents` | ✔ | — | — |
| `acceptingAnswers` | — | — | ✔ |
| question prompt/options **(P3)** | ✔ + key | ✔ prompt/options, key only after reveal | — |

## 5. Client → server events

### Common (all namespaces)

| Event | Payload → ack | Notes |
| --- | --- | --- |
| `state:request` | `() → {ok:true, version}` | server also re-emits `state:sync` to the caller |
| `client:ping` | `() → serverTimeMs` | application-level RTT for the connection badge |

### `/teacher`

| Event | Payload → ack |
| --- | --- |
| `teacher:command` | `TeacherCommand → {ok:true, version} \| {ok:false, error}` |

`TeacherCommand` is a discriminated union on `type`:

| `type` | Extra fields | Allowed when | Effect |
| --- | --- | --- | --- |
| `advance` | `expectedVersion` (required) | active, not paused, phase ≠ `finished` | moves the flow one step (see [state machine](STATE_MACHINE.md)) |
| `pause` | `expectedVersion?` | active, not paused, phase ∉ {`lobby`,`finished`} | freezes the flow; scans are rejected |
| `resume` | `expectedVersion?` | active and paused | unfreezes |
| `rename_team` | `teamId`, `name` (1–24 chars, no control chars) | session active | renames a team |
| `end_session` | `expectedVersion` (required) | session active | status → `aborted`; read-only afterwards |
| `reopen_answer` **(P3)** | `teamId` | current question open/closed/revealed | voids the team's answer so it can answer again |
| `manual_answer` **(P3)** | `teamId`, `option` | question open | teacher fallback when a card cannot be scanned |

`expectedVersion` makes flow commands **idempotent against double-clicks and two teacher devices**: if the server is no
longer at that version the command fails with `STALE_STATE` instead of skipping a step.

### `/scanner`

| Event | Payload → ack |
| --- | --- |
| `scan:submit` **(P2/P3)** | `{cardCode, option, confidence, angleDeg, frameId, capturedAt}` → `{ok:true, status:"accepted"\|"duplicate"…}` |

In Phase 1 the scanner namespace carries only the common events (status, presence, ping).

### `/display`

No state-changing events. **(P5)** may add `cinematic:finished` so the dashboard can show "cinematic done".

## 6. Reconnection, ordering and resync

| Concern | Behaviour |
| --- | --- |
| Transport | WebSocket first, long-polling fallback (school firewalls); single server instance so no sticky sessions needed |
| Heartbeat | `pingInterval 10 s`, `pingTimeout 8 s` — a dead phone socket is noticed within ~18 s |
| Client back-off | `reconnectionDelay 500 ms → 5 s`, factor 0.5 jitter, unlimited attempts |
| After connect | server immediately emits `state:sync`; the client replaces its state with it |
| Version rule | a snapshot with a **lower** version than the client holds is ignored — *except* the first snapshot after a (re)connect, which is always accepted (the server may have restarted from an older persisted snapshot) |
| Mobile suspend | the web client force-reconnects on `visibilitychange` (tab visible) and `online` events and re-requests state |
| Auth errors | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `DEVICE_REVOKED`, `NOT_FOUND`, `SESSION_CLOSED` are **fatal**: reconnection stops and the UI asks the user to log in / re-pair |
| Lost ack | commands carry `expectedVersion`, so retrying after a lost ack is safe |
| Server restart | session is rehydrated lazily from PostgreSQL on first connection; clients resync automatically |

## 7. Abuse protection

* Per-socket **token bucket** (teacher/display: burst 20, 10 events/s · scanner: burst 40, 20 events/s). An exhausted
  bucket gets `RATE_LIMITED` acks; repeated violations disconnect the socket.
* `maxHttpBufferSize = 64 KiB`; every payload is zod-validated; unknown events are rejected.
* Connection attempts without a valid token never reach the application layer.

## 8. Error codes

| Code | Meaning |
| --- | --- |
| `UNAUTHENTICATED` | missing/invalid token or credentials |
| `TOKEN_EXPIRED` | token expired — log in / re-pair |
| `FORBIDDEN` | authenticated but not allowed (wrong role or not the session owner) |
| `INVALID_PAYLOAD` | failed schema validation |
| `NOT_FOUND` | session / pairing code unknown |
| `STALE_STATE` | `expectedVersion` does not match the current version |
| `INVALID_TRANSITION` | command is not allowed in the current phase/status |
| `GAME_PAUSED` | the game is paused |
| `SESSION_CLOSED` | the session is finished or aborted |
| `RATE_LIMITED` | too many requests |
| `PAIRING_INVALID` | pairing code unknown, expired or already used |
| `DEVICE_REVOKED` | device token no longer valid for this session |
| `INTERNAL` | unexpected server error (details only in server logs) |
| *(P3)* `DUPLICATE_ANSWER`, `QUESTION_NOT_OPEN`, `UNKNOWN_CARD`, `UNKNOWN_TEAM` | answer-path errors, added with the answer pipeline |
