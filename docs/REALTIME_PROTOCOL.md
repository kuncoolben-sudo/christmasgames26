# HTTP API and Socket.IO event architecture

The wire contract is implemented once, in [`packages/shared/src/protocol`](../packages/shared/src/protocol), as zod
schemas + TypeScript event maps used by **both** the server and the web app. This document is the human-readable
specification. The wire-protocol version is **3** (`PROTOCOL_VERSION`): Phase 3 changed the views and added the answer
events, and Phase 4 added `race` to the display view, so a stale cached page from an earlier phase is refused with
`PROTOCOL_MISMATCH` and asks for a reload. Items marked **(P4)**,
**(P5)**… are designed now but implemented in that phase.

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
| `GET /api/health` | none | liveness, no I/O → `{status:"ok", uptimeSec, protocol, version}` (`protocol` is the wire-protocol version; the web app refuses to run against a different one) |
| `GET /api/ready` | none | readiness (includes a DB round-trip) → 200 `{status:"ready", store:"postgres"\|"memory", persistence:"ok"\|"degraded"}` / 503 `{status:"unavailable", store}` |
| `POST /api/auth/login` | none, **rate-limited** | `{username, password}` → `{token, expiresAt, teacher:{id,username,displayName,isAdmin}}` (`isAdmin` is optional on the wire, so a web app newer than its server still parses the answer) |
| `GET /api/auth/me` | teacher | → `{teacher}` |
| `GET /api/sessions` | teacher | own sessions, newest first → `{sessions: SessionSummary[]}` (each with its `game`) |
| `POST /api/sessions` | teacher | `{title, game?}` → 201 `{session: SessionSummary}` — `game` is `christmas` (game 1, the default when left out) or `new_year` (game 2); creates 10 teams + the game's question snapshot (25 or 32). Any other `game` is `INVALID_PAYLOAD` (an older server, which knows no `game`, refuses the field too, so a client sends it only for game 2) |
| `GET /api/sessions/:id` | teacher (owner) | → `{session: SessionSummary}` (`NOT_FOUND` for a session that does not exist **or belongs to another teacher**) |
| `DELETE /api/sessions/:id` | teacher (owner) | deletes an **ended** game (`finished` or `aborted`) with its teams, questions, answers and events (the foreign keys cascade) → 204; `INVALID_TRANSITION` (409) while it is still active, `NOT_FOUND` for a missing or foreign one. Any device or teacher dashboard still connected to it is disconnected (`session:revoked`, reason `session_closed`) and its unused pairing codes are cancelled |
| `GET /api/teachers` | admin teacher | every account, oldest first → `{teachers: TeacherAccount[]}` (never a password hash); `FORBIDDEN` for a teacher who is not an admin |
| `POST /api/teachers` | admin teacher | `{username, displayName, password}` (username lower-cased, `[a-z0-9._-]{3,40}`; password 10–256) → 201 `{teacher}`; the server hashes the password; `USERNAME_TAKEN` (409) |
| `POST /api/teachers/:id/password` | admin teacher | `{password}` → 204 |
| `POST /api/teachers/:id/active` | admin teacher | `{active}` → `{teacher}`; turning off your own account is `INVALID_TRANSITION` (409) |
| `POST /api/sessions/:id/pairing` | teacher (owner) | `{role:"display"\|"scanner"}` → 201 `{code, role, expiresAt}` — single-use, 5 min |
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
A namespace middleware (`apps/server/src/realtime/handshake.ts`) checks, in this order:

| Role | Checks (first failure wins) |
| --- | --- |
| all | `auth` has the right shape → signature, expiry, issuer/audience (`UNAUTHENTICATED`, `TOKEN_EXPIRED`) |
| `teacher` | token is a teacher token (`FORBIDDEN` otherwise) · `sessionId` present (`INVALID_PAYLOAD`) · account exists and is active (`UNAUTHENTICATED`) · the teacher **owns** the session — a missing session and somebody else's session are both `NOT_FOUND`, so session ids cannot be probed |
| `display`, `scanner` | token is a device token whose role equals the namespace (`FORBIDDEN`) · the session exists (`NOT_FOUND`) · `epoch` ≥ the session's `device_epoch` (`DEVICE_REVOKED`) · the session is not `aborted` (`SESSION_CLOSED`). A **finished** session still accepts devices, so the projector can keep showing the closing screen. |

Rejections surface to the client as `connect_error` with `err.message = <ErrorCode>` and `err.data = {code, message}`, and
**no automatic retry** (Socket.IO does not retry after a middleware rejection), so the UI can show "re-pair this device"
instead of looping. A handshake that does not complete within 10 s is abandoned (`connectTimeout`).

**Credential expiry.** The server remembers when each socket's token expires and disconnects the socket at that moment
(`io server disconnect`). The client reconnects, receives `TOKEN_EXPIRED` (a fatal code) and sends the teacher back to the
login page with an explanation; a device returns to the pairing screen.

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
| `state:sync` | `{protocol:int, version:int, serverTime:int, view}` — `view` is `TeacherView`, `DisplayView` or `ScannerView` according to the namespace (each has a `role` discriminator) | on connect, after every state change, and in reply to `state:request` |
| `presence:update` | `{display:int, scanner:int, teacher:int}` — number of live sockets per role | on every connect/disconnect |
| `session:revoked` | `{reason:"devices_revoked"\|"session_closed"}` | just before the server disconnects a device |

The client validates every snapshot with the same zod schema the server uses (`packages/shared/src/domain/views.ts`). A snapshot
that fails validation is dropped and a fresh one is requested; a `protocol` different from the app's own stops the client
with `PROTOCOL_MISMATCH` and the UI asks for a reload (a stale cached page after a server deploy).

### View contents

| Field | `TeacherView` | `DisplayView` | `ScannerView` |
| --- | --- | --- | --- |
| `role`, `sessionId`, `title`, `version` | ✔ | ✔ | ✔ |
| `game` — `christmas` \| `new_year`: the game the session plays (its story, look and number of questions). A client reads a view without it (an older server) as `christmas` | ✔ | ✔ | ✔ |
| `flow` — `phase`, `paused`, `status` (`active`\|`finished`\|`aborted`), `question{activity,index,total,status}\|null` | ✔ | ✔ | ✔ |
| `teams` — always exactly 10: `id, teamNo, name, color, emoji` | ✔ | ✔ | ✔ |
| `teams[].score` | ✔ the real total | ✔ the **published** score: the answers of a question that is not yet revealed are left out | — |
| `teams[].cardCode`, `correctCount` | ✔ | — | — |
| `boss{hp,maxHp}` | ✔ the real HP | ✔ the **published** HP (same rule as the scores) | — |
| `race{legs, runningLeg, standings[10], awards[]}` | — | ✔ the **published** race (see below) | — |
| `allowedCommands`, `nextStep`, `persistence`, `deviceEpoch`, `recentEvents` (audit rows: `id, version, at, type, actorRole, data`) | ✔ | — | — |
| `acceptingAnswers` (true only while a question is open and the game is not paused) | — | — | ✔ |
| `answeredTeamIds` — teams with an answer to the current question, in team-number order | — | inside `activeQuestion` | ✔ |
| `reopenedTeamIds` — teams the teacher let answer again | — | — | ✔ |
| `nextStep` (what the phone's Next step button does, or `null`) and `controls` (which of `advance`, `end_session` the phone may send now) | — | — | ✔ |
| `activeQuestion` — the question the game is on, `null` outside a question | ✔ `{content, correct, answers[10]}` | ✔ `{content, answeredTeamIds, reveal}` | — (the phone never receives question text) |

`content` is the question as the audience sees it: the prompt, the four options (text, or the picture key and its Thai alt
text), **never the key**. The two views differ in what comes with it:

* **Teacher** — `correct` (the key) from the moment the question is shown, and `answers`: one entry per team in team-number
  order, `{teamId, option, correct, source, reopened}` (`option`, `correct` and `source` are `null` while the team has not
  answered; `source` is `scanner` or `teacher`).
* **Display** — `answeredTeamIds` only says *who* has answered. `reveal` is `null` until the question status is `revealed`;
  then it is `{correct, results[10]}` with `results` entries `{teamId, option, outcome: correct|wrong|none, points}`.
  This is the **only** place the key and a team's verdict reach the projector, so the answers cannot leak early.

**Race (display only).** The race is computed by the server (`race-manager.ts`) and published like the scores — never ahead of
its screen:

* `legs` — how many legs are published: 0 before the first race screen, 1 after `emoji_race` opens, 2 after `picture_race`,
  3 from `boss_result` on. `runningLeg` — the leg the screen is running now (1-based), `null` when no race screen is up.
* `standings` — one entry per team in team-number order: `{teamId, from, to, rank}`. `to` is where the team stands (0 … 100,
  `RACE_UNITS_PER_CORRECT` = 4 per right answer of the published legs); `from` is where the run on the screen starts (the end
  of the previous leg; equal to `to` when no race screen is up, so a scene that always animates `from → to` simply stands
  still). `rank` is the competition ranking by **published points** (1, 1, 3 …); the podium uses it as it is.
* `awards` — one `{activity, teamIds[], rightAnswers}` for every published leg in which somebody was right: the team(s) with
  the most right answers in it. (The field is `rightAnswers`, never `correct`: the server tests grep the display's JSON for
  that word to catch a leaked key, and the key is only allowed inside a revealed question.)

The 3D scenes only **draw** this view and the boss `hp`: the arena's blow-by-blow strength meter and the baubles are played
by the projector from the published reveal (`BattleDirector`), and always arrive at the published number; a projector that
joins or reconnects mid-round shows the published state without replaying it.

Every builder lists its fields explicitly instead of spreading the engine state, so a field added to the state later cannot
reach a client by accident; `apps/server/test/views.test.ts` and the socket tests assert the visibility matrix on the wire.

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
| `rename_team` | `teamId`, `name` (trimmed, 1–24 chars, no control characters, no `<` `>`), `expectedVersion?` | session active | renames a team |
| `end_session` | `expectedVersion` (required) | session active | status → `aborted`; read-only afterwards |
| `reopen_answer` | `teamId`, `expectedVersion?` | not paused; question open/closed/revealed; the team has an active answer to it | voids that answer (points and boss damage go with it) and lets the team answer once more — even when the question is closed or revealed |
| `replay_story` | `expectedVersion?` | active, not paused (`GAME_PAUSED`), phase `intro` or `ending` (`INVALID_TRANSITION`) | plays the opening or ending film again from its first shot: `flow.storyReplays` goes up by one and the projector starts a new film whenever that number changes |
| `manual_answer` | `teamId`, `option`, `expectedVersion?` | the same rules as a scanned answer: not paused, question `open` (or the team was reopened), the team has not answered | the teacher's fallback when a card cannot be scanned; recorded with source `teacher` |

`expectedVersion` makes flow commands **idempotent against double-clicks and two teacher devices**: if the server is no
longer at that version the command fails with `STALE_STATE` instead of skipping a step. The two answer commands do not need
it — their own rules already make a repeat harmless (a second `manual_answer` is a `DUPLICATE_ANSWER`; a second
`reopen_answer` finds no answer left to take back) — and the dashboard does not send it. `replay_story` is the same: a double click only plays the film again.

**Additive field (no protocol version bump).** The flow view gained `storyReplays` (an integer, 0 at the start of a session). A client that does not know the field ignores it, and a view from a server that predates it parses as 0, so protocol version 3 is unchanged. The counter is not persisted: a restarted server begins again at 0 and the film plays once more.

### `/scanner`

| Event | Payload → ack |
| --- | --- |
| `scan:check` | `{payload}` — the text the phone decoded from a card (at most 32 characters) → `{ok:true, team:{teamNo,name,emoji,color}}` or `{ok:false, error}` |
| `scan:submit` | `{payload, option, meta?}` — the card text, the letter the phone read (`A`–`D`) and optionally `meta {confidence, angleDeg, frameId, capturedAt}` → `{ok:true, team, option}` or `{ok:false, error, team?, recordedOption?}` |
| `scan:command` | `{type:'advance', expectedVersion}` or `{type:'end_session', expectedVersion}` — the teacher's Next step and End game, from the phone → `{ok:true, version}` or `{ok:false, error}` |

The scanner namespace also carries the common events (state, presence, ping); its whitelist is exactly
`state:request`, `client:ping`, `scan:check`, `scan:submit` and `scan:command`.

**`scan:command` lets the teacher run the lesson from the phone in their hand.** It accepts exactly two commands, the
dashboard's `advance` and `end_session`, with the same `expectedVersion` guard (a double tap, or the phone and the laptop
pressing at once, gets `STALE_STATE` and changes nothing). Anything else, including the other teacher commands, is
`INVALID_PAYLOAD`. The engine checks the step exactly as for the dashboard and records `actorRole: 'scanner'` in the
audit log. Ending the game disconnects every device at once, the phone that asked included, so the phone's answer to
`end_session` is the `session:revoked` notice (`session_closed`), not the acknowledgement. The phone parses `nextStep`
and `controls` with defaults (`null`, `[]`), so a newer phone talking to an older server simply shows no controls.

**`scan:check` (Phase 2) is a dry run: "whose card is this?"** The server parses the card text (`RR1-T07-Q`: format,
card code, check character), looks the card code up in the **live session's roster** and answers with the team as the
teacher sees it. The phone never receives the table of card codes, and the server never trusts the phone's idea of which
team a card is. It changes **nothing**: no answer, no score, no version bump, no `state:sync`. It works in every
phase and while the game is paused, because it never touches the game.

| Answer | When |
| --- | --- |
| `INVALID_PAYLOAD` | the text is malformed, is not a game card ("This is not a Christmas Reindeer Race card"), or is from another format version ("…a different version of the game") |
| `UNKNOWN_CARD` | a well-formed card whose code no team of this game has |
| `NOT_FOUND` | the session no longer exists |
| `INTERNAL` | unexpected error (logged without the card text) |

The phone asks **once** per card, when the card first holds a steady reading (and again only after the answer was
"could not ask"), never once per camera frame. Card text is **never written to the server logs**.

**`scan:submit` (Phase 3) is the answer.** The phone says "this card shows letter X" — the same card text as
`scan:check`, plus the letter. It never sends a team id: the server maps the card text to a team of the live session
(`UNKNOWN_CARD` / `INVALID_PAYLOAD` as for `scan:check`), then applies the answer rules of the
[state machine](STATE_MACHINE.md#answers-phase-3) in this order, and the first failure is the reply:

| Reply | When |
| --- | --- |
| `{ok:true, team, option}` | the answer was accepted — the letter is the one the server stored |
| `SESSION_CLOSED` | the session is finished or aborted |
| `GAME_PAUSED` | the game is paused |
| `QUESTION_NOT_OPEN` | no question is on the screen, it has not been opened yet, or answers are closed (and the team was not reopened) |
| `DUPLICATE_ANSWER` | the team already answered; the reply carries `recordedOption`, the letter the server already holds — **the first answer counts**, and a later, different letter changes nothing |
| `INVALID_PAYLOAD` / `UNKNOWN_CARD` | the card text is not a card of this game (answered before any of the above, because the team is not known yet) |

A refusal that happens *after* the card was recognised still carries `team`, so the phone can say "Team 7: already
answered (A)" instead of a bare error. `meta` is stored with the answer (`answers.scan_meta`) so a disputed answer can be
looked at afterwards; it **never** influences scoring, and the server stamps its own time. The server judges the letter
against its own key — the phone cannot say whether an answer is right.

**Ordering guarantee.** When an answer is accepted the server updates every client first (`state:sync` to the teacher,
projector and phone, synchronously) and only then calls the acknowledgement. The phone therefore already holds the new
`answeredTeamIds` when the ack arrives. Card text is **never logged**: only the outcome is (`answer_accepted` in the audit
log carries the team number, question, letter, verdict and source — not the card).

### `/display`

No state-changing events. The films of Phase 5 run inside the projector's page (their clock is not on the server) and add no
event; a `cinematic:finished` event so that the dashboard can show "film done" was considered and not built.

## 6. Reconnection, ordering and resync

| Concern | Behaviour |
| --- | --- |
| Transport | **Long-polling first, then an upgrade to WebSocket** where the network allows it (`SOCKET_TUNING.transports = ['polling', 'websocket']`, one constant for the web client and the server); single server instance so no sticky sessions needed. *Not* `['websocket', 'polling']`: Socket.IO does not move on to the second transport when the first one fails to open, so a network that refuses or silently drops WebSocket connections would keep a device from ever connecting — the "fallback" this table used to promise did not exist until Phase 6 put a filtering proxy in front of the server and watched the projector never connect. Cost: the first connection takes a couple of plain HTTP requests before it upgrades (a few tens of milliseconds on a good network). Tested: `npm run e2e` (a proxy answers every upgrade with 403), `smoke:prod` *transport*, `smoke:remote` (a projector allowed long-polling only), `client.test.ts` |
| Heartbeat | `pingInterval 10 s`, `pingTimeout 8 s` — a dead phone socket is noticed within ~18 s |
| Client back-off | Socket.IO's own reconnection for transport failures: `reconnectionDelay 500 ms → 5 s`, ±50 % jitter, unlimited attempts. When Socket.IO will *not* retry (the server closed the socket, or a non-fatal handshake error such as `RATE_LIMITED`/`INTERNAL`) the client schedules `connect()` itself on the same curve: 500, 1000, 2000, 4000, then 5000 ms (±50 %). Connection attempts time out after 10 s. |
| After connect | server immediately emits `state:sync`; the client replaces its state with it |
| Version rule | a snapshot with a **lower** version than the client holds is ignored (an equal version is accepted) — *except* the first snapshot after each (re)connect, which is always accepted, because the server may have restarted from an older persisted snapshot |
| Mobile suspend / network change | the web client force-reconnects on `visibilitychange` (tab visible again) and on the browser `online` event; `offline` flips the badge to "No internet" immediately |
| Fatal errors | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, `SESSION_CLOSED`, `DEVICE_REVOKED` (`FATAL_CONNECT_ERRORS` in `@reindeer/shared`) stop reconnection; the UI asks the user to log in / re-pair. `session:revoked` has the same effect for a device that is already connected. |
| Lost ack | commands carry `expectedVersion`, so retrying after a lost ack is safe |
| Server restart | session is rehydrated lazily from PostgreSQL on first connection; clients resync automatically. On SIGTERM (a deploy) the server **first writes everything the database has not seen (≤ 3 s), then disconnects the sockets**, so a device that reconnects to the next instance reads the final state, not one a few versions behind (found in Phase 6; `realtime.test.ts` fails if the order is reversed). Measured with two real processes on one database and a slow link: old instance gone 1.7 s after SIGTERM, all three devices back at the final version 0.3 s later |
| Idle lessons | a lesson that no device is connected to is freed from the server's memory after 2 h without a change (a finished or aborted one after 30 min) and loaded again, unchanged, when a device next connects; never while the database lacks anything of it |

## 7. Abuse protection

* Per-socket **token bucket** (`apps/server/src/realtime/gateway.ts`), refilled continuously:

  | Role | Burst | Sustained |
  | --- | --- | --- |
  | `teacher` | 20 events | 10 / s |
  | `display` | 10 events | 2 / s |
  | `scanner` | 40 events | 20 / s |

  An exhausted bucket answers `RATE_LIMITED`; an event that is not on the namespace's whitelist answers `FORBIDDEN`. Both count
  as violations, and the socket is disconnected after **25** of them.
* `maxHttpBufferSize = 64 KiB`; every payload is zod-validated; unknown events are rejected before any handler runs.
* Connection attempts without a valid token never reach the application layer; the handshake itself times out after 10 s.
* HTTP limits (login, pairing, general API) are listed in [SECURITY.md §6](SECURITY.md#6-transport-browser-hardening-and-abuse-limits).

## 8. Error codes

| Code | Meaning |
| --- | --- |
| `UNAUTHENTICATED` | missing/invalid token or credentials |
| `TOKEN_EXPIRED` | token expired — log in / re-pair |
| `FORBIDDEN` | authenticated but not allowed (credential of the wrong kind for this namespace, or an event that is not allowed on it) |
| `INVALID_PAYLOAD` | failed schema validation |
| `NOT_FOUND` | session unknown **or not owned by the caller** (deliberately indistinguishable) |
| `UNKNOWN_CARD` | **(`scan:check`, `scan:submit`)** a well-formed card that belongs to no team of this game |
| `UNKNOWN_TEAM` | **(Phase 3)** the team id of `reopen_answer` / `manual_answer` is not one of this game's ten (a scanned card never gets here: an unknown card is `UNKNOWN_CARD`) |
| `DUPLICATE_ANSWER` | **(Phase 3)** this team already has an answer to this question; the first one counts |
| `QUESTION_NOT_OPEN` | **(Phase 3)** answers are not being taken: nothing is on the screen, the question has not been opened, or answers are closed (a reopened team is the only exception) |
| `STALE_STATE` | `expectedVersion` does not match the current version |
| `INVALID_TRANSITION` | command is not allowed in the current phase/status |
| `GAME_PAUSED` | the game is paused |
| `SESSION_CLOSED` | the session is finished or aborted |
| `RATE_LIMITED` | too many requests |
| `PAIRING_INVALID` | pairing code unknown, expired or already used (one message for all three, so codes cannot be probed) |
| `DEVICE_REVOKED` | device token no longer valid for this session |
| `INTERNAL` | unexpected server error (details only in server logs) |

The web client adds a few codes of its own that never travel over the wire: `NETWORK` (no response), `TIMEOUT` (no answer
within the timeout, 10 s), `BAD_RESPONSE` (answer failed schema validation) and `PROTOCOL_MISMATCH`.

The three answer-path errors map to HTTP-style statuses in `HTTP_STATUS_BY_CODE` (`UNKNOWN_TEAM` 404, `DUPLICATE_ANSWER`
and `QUESTION_NOT_OPEN` 409) although they only ever travel in socket acknowledgements today.
