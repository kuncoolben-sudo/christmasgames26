# Security and authentication

Threat model in one sentence: the players are **primary-school students in the same room as the equipment**, so the
realistic adversaries are curious pupils (peeking at answers, replaying links, spamming buttons, photographing cards) and
opportunistic internet scanners hitting a public URL — not a targeted attacker. The design still follows normal web
hygiene because the application is cloud-hosted.

## 1. Roles and what they may do

| Role | Authenticates with | May | May **not** |
| --- | --- | --- | --- |
| **Teacher** | username + password → teacher JWT (12 h) | create/list own sessions, pair/revoke devices, send teacher commands for sessions **they own**, see full state (including answer keys in P3) | touch another teacher's session |
| **Display** | single-use pairing code → device JWT (12 h, bound to one session) | receive the *public* view of one session | send any state-changing event; see answer keys before reveal |
| **Scanner** | single-use pairing code → device JWT (12 h, bound to one session) | receive the scanner view; submit scans (P2/P3) for its session | send teacher commands; see scores/keys |
| **Anonymous** | — | `GET /api/health`, `/api/ready`, `POST /api/auth/login`, `POST /api/pair/redeem` (all rate-limited) | anything else |

## 2. Teacher authentication

* **Password storage:** `scrypt` (`node:crypto`, asynchronous, N = 2¹⁵, r = 8, p = 1, 16-byte random salt, 64-byte key),
  stored as `scrypt$N$r$p$salt$hash`. Verification uses `timingSafeEqual`. No plaintext password is ever stored or logged.
* **Account provisioning:** there is no public sign-up. The first account is created from environment variables
  (`BOOTSTRAP_TEACHER_USERNAME` + `BOOTSTRAP_TEACHER_PASSWORD_HASH`; the hash is produced offline with
  `npm run teacher:hash`), so no plaintext password ever sits in a hosting dashboard. Existing usernames are never
  overwritten. In `development` only, a documented default account is created when the store is empty.
* **Login hardening:** per-IP **and** per-(IP, username) rate limits; the same response time and message for "unknown
  user" and "wrong password" (a dummy hash is verified for unknown users); generic error text.
* **Session token:** JWT (HS256) with `iss`, `aud`, `sub`, `role=teacher`, `iat`, `exp`. Secret from `JWT_SECRET`
  (≥ 32 chars; the server refuses to start in production without it). It is sent as `Authorization: Bearer …` (REST) or in
  the socket `auth` payload — **never in cookies**, so CSRF does not apply, and never in URLs.
* The dashboard keeps the token in `sessionStorage` (cleared when the tab closes).

## 3. Device authentication (display and scanner)

The projector PC and the teacher's phone must not need the teacher's password, and a leaked link must not allow takeover.

1. The logged-in teacher requests a **pairing code** for a session and a role.
2. The device redeems it (`POST /api/pair/redeem`). The code is **single-use**, **5 minutes**, 6 symbols from a 32-symbol
   alphabet (~10⁹ combinations) and redemption failures are rate-limited per IP, making guessing impractical within the
   lifetime of a code.
3. The server returns a **device JWT**: `role ∈ {display, scanner}`, `sid` (session), `did` (device id), `epoch`.
4. Every socket handshake re-checks signature, expiry, role/namespace match, session existence and `epoch`.
5. **Revocation:** `POST /api/sessions/:id/devices/revoke` increments the session's `device_epoch` and disconnects all
   device sockets. Old tokens are dead immediately; devices must be re-paired.
6. A device token is useless outside its session and cannot call any REST endpoint other than the public ones.
7. The server closes a socket at the moment its token expires, and a revoked device is told why (`session:revoked`) before it
   is disconnected. The exact handshake rules and their error codes are in
   [REALTIME_PROTOCOL.md §3](REALTIME_PROTOCOL.md#3-authentication-on-the-socket-handshake).

Device tokens live in `localStorage` (so a refreshed projector tab stays paired) under a role-specific key.

## 4. Authorization on the realtime layer

* Namespace-per-role: `/teacher`, `/display`, `/scanner` have disjoint, typed event whitelists. Handlers for
  `teacher:command` exist **only** on `/teacher`.
* Teacher sockets must also prove ownership of the requested `sessionId`; a session that is missing and a session that belongs to
  another teacher are both answered `NOT_FOUND`, so ids cannot be probed. The same rule applies to every REST route.
* Every inbound packet passes the `socket.use` gate: event whitelist → per-socket rate limit → handler, which parses the payload with
  zod before touching it. A socket that keeps breaking these rules is disconnected.
* All game rules are re-checked server-side on every command (state machine guards). The client's idea of the state is
  irrelevant — there is nothing a modified client can do except send commands the server will reject.

## 5. Threat register

| # | Threat | Mitigation | Phase |
| --- | --- | --- | --- |
| T1 | Student reads answer keys from network traffic | keys absent from every view until `revealed`; keys never in `session_questions.payload` | P1 (structure) / P3 |
| T2 | Student forges a scan for another team | scanner role needs a valid device token; card codes are checked against the session's teams; one answer per team; teacher can reopen | P3 |
| T3 | Student photographs/holds up another team's card | classroom process + 10 unique cards; scanning is by the teacher only; cards can be rotated by the teacher between lessons | process |
| T4 | Brute-forcing pairing codes / passwords | single-use short-lived codes, IP rate limits, scrypt, uniform error | P1 |
| T5 | Token theft (XSS/shoulder-surf) | no `dangerouslySetInnerHTML`; React escaping; **strict CSP with no inline script/style and no `eval`** (§6), verified end-to-end; device tokens revocable; teacher token 12 h, kept in `sessionStorage` | P1 |
| T6 | Flooding the server with events | per-socket token bucket, 64 KiB packet limit, disconnect after 25 violations, `express-rate-limit` on HTTP (numbers in §6) | P1 |
| T7 | SQL injection | parameterised queries only (`$1…`); no string-built SQL; migrations are static files | P1 |
| T8 | XSS through team names | length/charset validation (no control chars, no `<` `>`), React escapes output | P1 |
| T9 | CORS misconfiguration | explicit origin allow-list from `PUBLIC_WEB_ORIGINS`; no wildcard; no cookies | P1 |
| T10 | Cross-session data access | ownership check on every REST route and teacher socket; device tokens bound to `sid`; composite FKs in the DB | P1 |
| T11 | Secrets leaking via repo or logs | `.env*` ignored; `.env.example` only; pino redaction; startup refuses weak/missing secrets in production | P1 |
| T12 | Data API exposure of Supabase tables | RLS on all tables, no policies, privileges revoked from `anon`/`authenticated`; no Supabase keys in the web bundle | P1 |
| T13 | Dependency compromise | lockfile committed, `npm ci` in CI, `npm audit --omit=dev --audit-level=high` job (currently 0 findings; an `overrides` entry pins a patched `ws`), minimal dependency set | P1 |
| T14 | Server restart or crash loses the lesson | write-behind snapshots + audit log, graceful shutdown flush, rehydration | P1 |
| T15 | Replay of an old scan | one active answer per team/question (DB partial unique index); scans are only accepted while a question is `open` | P3 |

## 6. Transport, browser hardening and abuse limits

* HTTPS/WSS only in production (Vercel and Render terminate TLS). Camera access (`getUserMedia`) additionally requires a
  secure context, so the scanner cannot work over plain HTTP anyway.
* API responses carry `helmet` headers (checked against a production-mode boot of the built server).
* **The web app is served with these headers** (`apps/web/vercel.json`):

  | Header | Value |
  | --- | --- |
  | `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self' https: wss:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` |
  | `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |
  | `X-Content-Type-Options` / `X-Frame-Options` | `nosniff` / `DENY` |
  | `Referrer-Policy` | `strict-origin-when-cross-origin` |
  | `Permissions-Policy` | `camera=(self), microphone=(), geolocation=(), payment=(), usb=()` — the camera is needed by the scanner (Phase 2) and by nothing else |
  | `Cross-Origin-Opener-Policy` | `same-origin` |

  The policy has no `'unsafe-inline'` and no `'unsafe-eval'`: the build emits one external module script and one stylesheet, and
  fonts are self-hosted. **It is tested, not assumed:** `npm run e2e` serves the production build with exactly these headers
  (the only change is adding the loopback API origin to `connect-src`) and fails on any console error, so a violation — the
  QR images (`data:`), the WebGL scene (`blob:`), the fonts, the cross-origin WebSocket — breaks the run. Known follow-ups:
  `connect-src https: wss:` is deliberately broader than necessary until the API host exists — tighten it to the Render URL in
  Phase 6 — and Phase 2 will add `'wasm-unsafe-eval'` to `script-src` for OpenCV.js.
* `trust proxy` is enabled for Render so rate limiting sees client IPs, not the proxy.
* **Abuse limits** (defaults in `apps/server/src/routes/rate-limits.ts` and `realtime/gateway.ts`; in-memory per process, which matches
  the single-instance deployment):

  | Where | Limit | Window |
  | --- | --- | --- |
  | `POST /api/auth/login` | 40 requests per IP | 15 min |
  | `POST /api/auth/login` | 8 *failed* attempts per (IP, username) | 15 min |
  | `POST /api/pair/redeem` | 15 *failed* redemptions per IP | 15 min |
  | every other `/api` route | 600 requests per IP | 1 min |
  | JSON request body | 10 KB | — |
  | socket packets | teacher burst 20 / 10 s⁻¹ · display burst 10 / 2 s⁻¹ · scanner burst 40 / 20 s⁻¹ | continuous |
  | socket payload / violations | 64 KiB · disconnect after 25 rejected packets | — |

  Exceeding an HTTP limit answers `429 {error:{code:"RATE_LIMITED"}}`.

## 7. Secrets, repository hygiene and answer keys

* No secret is committed. Required secrets: `JWT_SECRET`, `DATABASE_URL`, `BOOTSTRAP_TEACHER_PASSWORD_HASH`.
* **⚠ The GitHub repository is currently public.** Quiz answer keys stored in `content/questions/*.json` are therefore
  public, and students could look them up. For real lessons choose one of:
  1. make the repository **private** (simplest; recommended), or
  2. keep only sample content in the repo and load the real question bank into the database (the `session_questions`
     snapshot mechanism already supports this) — a content-import script is planned for Phase 3.
  The files shipped in Phase 1 are *sample* content for pipeline validation only.
* Rotate `JWT_SECRET` to invalidate all tokens at once (everyone logs in/re-pairs).

## 8. Privacy (students are minors)

* **No student personal data is collected or stored.** Teams have a name and colour; the UI tells teachers to use group
  names, not real names. No analytics, no third-party trackers, no cookies.
* Stored data: teacher username/display name/password hash, session/team/answer records, audit events.
* Thailand's PDPA treats children's data with extra care; keeping the system PII-free avoids the issue. If real student
  names are ever added, a retention policy and consent flow are required first.
* Logs contain ids and event types, never tokens, passwords or card payloads. Sessions can be deleted (`ON DELETE
  CASCADE` removes teams, questions, answers and events).

## 9. What Phase 1 tests prove

Unit/integration tests assert: password hash/verify and uniform login errors; JWT tamper/expiry/audience rejection; pairing
code single-use/expiry/lockout; socket rejection for missing, expired, wrong-role, wrong-session and revoked tokens;
a scanner cannot execute teacher commands; stale-version and double-advance protection; rate-limit behaviour; views
contain no answer keys; RLS enabled on every table; the 10-team and one-answer constraints. A real-browser end-to-end run
(three browsers) additionally proves: a wrong password is refused, pairing and revocation work, the app runs under the CSP above,
and there are no console errors. A production-mode boot of the built server was checked by hand: it refuses to start without
`DATABASE_URL`, with a short `JWT_SECRET` or with a wildcard origin, has no development account, and allows CORS only for the
configured origin. See [RISKS_AND_TESTING.md](RISKS_AND_TESTING.md).

## 10. Residual risks (accepted for now)

* Stateless teacher JWTs cannot be revoked individually (12 h lifetime; rotate `JWT_SECRET` in an emergency).
* In-memory rate-limit and pairing stores reset on restart and are per-instance (acceptable for one instance).
* The CSP allows `connect-src https: wss:` (any HTTPS host) until the API origin is fixed in Phase 6; script injection is still blocked
  by `script-src 'self'`.
* Anyone in the room who sees the pairing code during its 5-minute window could pair a rogue display (harmless) or
  scanner (hostile) — the dashboard shows the live device count so a surprise second scanner is visible, and devices can
  be revoked. Teachers should generate the scanner code only when ready to use it.
