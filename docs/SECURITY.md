# Security and authentication

Threat model in one sentence: the players are **primary-school students in the same room as the equipment**, so the
realistic adversaries are curious pupils (peeking at answers, replaying links, spamming buttons, photographing cards) and
opportunistic internet scanners hitting a public URL — not a targeted attacker. The design still follows normal web
hygiene because the application is cloud-hosted.

## 1. Roles and what they may do

| Role | Authenticates with | May | May **not** |
| --- | --- | --- | --- |
| **Teacher** | username + password → teacher JWT (12 h) | create/list own sessions, pair/revoke devices, send teacher commands for sessions **they own**, see full state (including the answer key of the question on screen and every team's answer) | touch another teacher's session |
| **Display** | single-use pairing code → device JWT (12 h, bound to one session) | receive the *public* view of one session | send any state-changing event; see the answer key or any team's right/wrong **before the reveal** |
| **Scanner** | single-use pairing code → device JWT (12 h, bound to one session) | receive the scanner view; check a card (`scan:check`) and submit an answer (`scan:submit`) for its session; send the **next step** and **end the game** (`scan:command`, the two flow commands only, version-guarded) | send any other teacher command (pause, rename, reopen, type in an answer, replay); see scores, the question text or the key; say whether an answer is right (the server decides) |
| **Anonymous** | — | `GET /api/health`, `/api/ready`, `POST /api/auth/login`, `POST /api/pair/redeem` (all rate-limited) | anything else |

## 2. Teacher authentication

* **Password storage:** `scrypt` (`node:crypto`, asynchronous, N = 2¹⁵, r = 8, p = 1, 16-byte random salt, 64-byte key),
  stored as `scrypt$N$r$p$salt$hash`. Verification uses `timingSafeEqual`. No plaintext password is ever stored or logged.
* **Account provisioning:** there is no public sign-up. The first account is created from environment variables
  (`BOOTSTRAP_TEACHER_USERNAME` + `BOOTSTRAP_TEACHER_PASSWORD_HASH`; the hash is produced offline with
  `npm run teacher:hash`), so no plaintext password ever sits in a hosting dashboard. Existing usernames are never
  overwritten. That first account is an **admin** (`teachers.is_admin`; the migration that added the flag made the
  oldest existing account the admin). In `development` only, a documented default account is created when the store is
  empty.
* **More teachers, on the web:** the admin adds the other teachers at `/teacher/accounts` (a link on the games list,
  shown to admins only). The admin types a username and a first password; the browser sends the password once over
  HTTPS and the **server** hashes it (the same scrypt), so nobody has to run `teacher:hash`. The admin can also set a
  new password for any account (a teacher who forgot theirs) and turn an account off or on. A turned-off account is
  refused at once on every request and socket handshake (both re-read `is_active`), even with a token it already
  holds; a dashboard already connected keeps its socket until it reconnects. The admin cannot turn off their own
  account, so the school cannot lock itself out. Accounts are never deleted, because their games belong to them.
  Every route checks `is_admin` on the server (`FORBIDDEN` otherwise); the web page only hides the link. Passwords are
  10–256 characters, the same rule as `teacher:hash`. Setting a new password does not end sign-ins already made with
  the old one (they expire with their token).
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
| T1 | Student reads answer keys from network traffic | the key is in the **teacher's** view only; the projector's view carries it from `revealed` on and the phone's view never (builders list their fields explicitly, so nothing leaks by spreading); never in `session_questions.payload`; asserted on the wire by the socket tests and on the real screen by the end-to-end run (the projector shows no right/wrong until the reveal, and not after closing either) | P1 (structure) / **P3 (built)** |
| T2 | Student forges a scan for another team | scanner role needs a valid device token; the phone sends card text, never a team id — the **server** maps it to a team of the live roster; one answer per team (the first counts); the teacher can reopen | **P3 (built)** |
| T3 | Student photographs/holds up another team's card | classroom process + 10 unique cards; scanning is by the teacher only; cards can be rotated by the teacher between lessons | process |
| T4 | Brute-forcing pairing codes / passwords | single-use short-lived codes, IP rate limits, scrypt, uniform error | P1 |
| T5 | Token theft (XSS/shoulder-surf) | no `dangerouslySetInnerHTML`; React escaping; **strict CSP with no inline script/style and no JavaScript `eval`** (§6), verified end-to-end; device tokens revocable; teacher token 12 h, kept in `sessionStorage` | P1 |
| T6 | Flooding the server with events | per-socket token bucket, 64 KiB packet limit, disconnect after 25 violations, `express-rate-limit` on HTTP (numbers in §6) | P1 |
| T7 | SQL injection | parameterised queries only (`$1…`); no string-built SQL; migrations are static files | P1 |
| T8 | XSS through team names | length/charset validation (no control chars, no `<` `>`), React escapes output | P1 |
| T9 | CORS misconfiguration | explicit origin allow-list from `PUBLIC_WEB_ORIGINS`; no wildcard; no cookies | P1 |
| T10 | Cross-session data access | ownership check on every REST route and teacher socket; device tokens bound to `sid`; composite FKs in the DB | P1 |
| T11 | Secrets leaking via repo or logs | `.env*` ignored; `.env.example` only; pino redaction; startup refuses weak/missing secrets in production | P1 |
| T12 | Data API exposure of Supabase tables | RLS on all tables, no policies, privileges revoked from `anon`/`authenticated`; no Supabase keys in the web bundle | P1 |
| T13 | Dependency compromise | lockfile committed, `npm ci` in CI, `npm audit --omit=dev --audit-level=high` job (currently 0 findings; an `overrides` entry pins a patched `ws`), minimal dependency set | P1 |
| T14 | Server restart or crash loses the lesson | write-behind snapshots + audit log, graceful shutdown flush, rehydration | P1 |
| T15 | Replay of an old scan, or the same card held up twice | one active answer per team/question (machine guard `DUPLICATE_ANSWER` + the DB partial unique index); answers are only accepted while a question is `open` (a reopened team excepted); the reply to a duplicate carries the letter already recorded and changes nothing | **P3 (built)** |
| T16 | A student prints or photographs a card of another team and shows it to the phone | cards carry only a team number, emoji and name (no quiz content, no secret); who may answer is decided by the server (one answer per team per question); the teacher stands at the phone and sees whose card it is on screen | P2 / **P3 (built)** |
| T17 | A forged or damaged card text (garbage, another game's QR, a card of a future format) reaches the server | `scan:check` validates length (≤ 32), format, version and check character with zod before use, then resolves the code against the **live roster** — the phone never holds the table of codes; unknown cards answer `UNKNOWN_CARD`; the text is never logged | P2 |
| T18 | The classroom camera feed leaks | frames are analysed **on the phone**, in a worker, and are never sent anywhere or stored; the only thing sent is the decoded card text (9 characters) in `scan:check`; the screen says so; `Permissions-Policy` allows the camera for this origin only | P2 |
| T19 | A third-party script or an injected string runs in the page through the card reader's dependencies (zxing-wasm, jsQR, OpenCV.js) | all three are bundled and served from our own origin (no CDN); the policy allows WebAssembly compilation (`'wasm-unsafe-eval'`) but **not** JavaScript `eval` — the OpenCV clean-up, which needs `eval`, therefore stays off in production (§6); `npm audit` covers the three packages | P2 |
| T20 | A hostile or compromised scanner phone answers for **all ten teams** (card texts are short and guessable: `RR1-T01-…` to `T10`) | accepted residual risk: the scanner is the teacher's own device and holds a device token that only a one-time code can obtain (5 min window), is revocable, and shows up in the dashboard's device count; every answer is audited with its `source`, and the teacher can reopen any team — see §10 | **P3** |
| T21 | A modified client tries to answer outside the window, with an invalid letter, or floods answers | zod validates `scan:submit` (`A`–`D` only, `meta` bounded and strict, text ≤ 32 characters) before any handler runs; the machine refuses answers when paused, not open or duplicated; scanner bucket 40 burst / 20 s⁻¹; 25 violations disconnect the socket | **P3 (built)** |
| T22 | The teacher's *Enter answer* is used to answer twice, or to put a letter in for a team after the window | it is the same code path as a scanned answer: one per team, only while `open` or for a reopened team; the answer is stored with source `teacher` and written to the audit log, so a typed-in answer is always distinguishable | **P3 (built)** |
| T23 | Stored scores or boss HP edited by hand, or a bug that writes them inconsistently | scores and boss HP are **derived** from the active answers (never kept as a second counter); loading a session recomputes them and **refuses** one whose stored totals, answers or reopened list disagree (`SnapshotError`), instead of quietly picking one | **P3 (built)** |
| T24 | A picture file or a question text carries script | pictures are static WebP files served from our own origin and shown with `<img>` (`img-src 'self'`); question text is data rendered by React (escaped); no `dangerouslySetInnerHTML`; the sample-picture test checks every file is a real 512×512 WebP of ≤ 60 KB | **P3 (built)** |
| T25 | A page script that got in (T5) sends what it reads to a host the attacker controls | the header's `connect-src` has to allow `https:`/`wss:` (a static header cannot name the game server), so the **build writes a second policy into the page** that allows only the game server; a browser enforces both (§6); the Vercel build fails without a valid `VITE_API_URL`; proved in a real browser by `npm run e2e` and on the deployed page by `npm run smoke:remote` | **P6** |
| T26 | A second game server on the production database (an old `.env` on a laptop, a "staging" service) or a deploy in the middle of a lesson shows a class an old state or loses a step | the database refuses a second answer for a team and question (unique index), and an instance whose write is refused drops only that write and logs it — it no longer retries it for ever and reports the database as unwritable; the shutdown writes the final state before it disconnects anyone; the instance that loaded a lesson during an overlap can still go stale, so this is **an operational rule** (`docs/DEPLOYMENT.md` §6.1), not a guarantee | **P6** |
| T27 | The smoke-test password leaks, or a workflow input runs as shell | the password is read from the environment, never from the command line, and never printed; the manual workflow has a read-only token, takes the addresses through `env:` and passes them as quoted arguments; `--no-login` needs no account (§10) | **P6** |
| T28 | Someone with the scanner phone (or a stolen device token) moves the lesson on or ends it | the phone may send only `advance` and `end_session` (`scan:command`), each with `expectedVersion`; the phone is the teacher's own, paired with a one-time code and revocable from the dashboard, as in T20; End game asks for confirmation on the phone; every step is audited with `actorRole: 'scanner'`; an ended game cannot be restarted, which is why the confirmation is there | **built** |

## 6. Transport, browser hardening and abuse limits

* HTTPS/WSS only in production (Vercel and Render terminate TLS). Camera access (`getUserMedia`) additionally requires a
  secure context, so the scanner cannot work over plain HTTP anyway.
* API responses carry `helmet` headers (checked against a production-mode boot of the built server).
* **The web app is served with these headers** (`apps/web/vercel.json`):

  | Header | Value |
  | --- | --- |
  | `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self' https: wss:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` |
  | `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |
  | `X-Content-Type-Options` / `X-Frame-Options` | `nosniff` / `DENY` |
  | `Referrer-Policy` | `strict-origin-when-cross-origin` |
  | `Permissions-Policy` | `camera=(self), microphone=(), geolocation=(), payment=(), usb=()` — the camera is needed by the scanner (Phase 2) and by nothing else |
  | `Cross-Origin-Opener-Policy` | `same-origin` |

  The policy has no `'unsafe-inline'` and no `'unsafe-eval'`: the build emits one external module script and one stylesheet, and
  fonts are self-hosted. **It is tested, not assumed:** `npm run e2e` serves the production build with exactly these headers
  (the only change is adding the loopback API origin to `connect-src`) and fails on any console error, so a violation — the
  QR images (`data:`), the WebGL scene (`blob:`), the fonts, the cross-origin WebSocket, and since Phase 2 the card reader's
  worker and WebAssembly — breaks the run.

  **`connect-src` is narrowed to the one game server at build time (Phase 6).** The header above cannot name the game
  server — a static header knows no environment variables, and the Render address is only known when the web app is built —
  so it allows `https:` and `wss:` as a whole. The build (`apps/web/build-tools/deployment.ts`) therefore also writes a second policy
  into the page, as the first element of `<head>`:
  `<meta http-equiv="Content-Security-Policy" content="connect-src 'self' https://<api> wss://<api>">` (Safari does not let the
  `https:` origin stand for `wss:`, so both are listed; Vite writes the quotes as `&#39;`, which the browser reads back as
  quotes). A browser enforces **every** policy it is given, and a `<meta>` policy can only narrow, never widen, so the page may
  talk to itself and to the game server and to nothing else: script that got in could not send what it reads anywhere. The
  build **fails on Vercel** when `VITE_API_URL` is missing or is not `https://…`, instead of shipping a site that cannot find
  its server. Proved three ways: unit tests of the tag and the guard (`apps/web/test/deployment.test.ts`); `npm run e2e`
  reads the built page's tag and then, in the real browser under the production headers, makes the page `fetch` and open a
  WebSocket to an unrelated host — both are blocked (`securitypolicyviolation`, `connect-src`) while a request to the game
  server succeeds (mutation-checked: build without the tag and the step fails); `npm run smoke:remote` reads the tag of the
  *deployed* page and compares it with the server it was given. What it does not do: a `<meta>` policy cannot carry
  `frame-ancestors`, `report-uri` or `sandbox` (the header does), and it protects nothing before the parser reaches it, which is
  why it is first in `<head>`.

  **`'wasm-unsafe-eval'` (added in Phase 2).** The card reader (zxing-wasm) is WebAssembly that runs in a Web Worker. Compiling
  WebAssembly needs this keyword — and the header also applies to the worker's own script response, which is why it is in
  the global policy. It allows **WebAssembly compilation only**; it does not allow `eval()` or `new Function()`. The `.wasm`
  file is served by us (`'self'`), and the host must send it as `application/wasm` (Vercel and GitHub Pages do; otherwise the
  browser still works, through a slower fallback, and logs an error).

  **OpenCV.js and `'unsafe-eval'` — an open owner decision.** The optional "extra clean-up" (OpenCV.js sharpening/upscaling for
  marginal pictures) is a 15 MB WebAssembly build whose loader builds functions from strings with `new Function(...)`, which
  only `'unsafe-eval'` allows. We measured this in a real Chromium under the production policy: the reader works fully, and
  the clean-up reports **"Not available"** with the reason (the loader first tests whether the page may evaluate code, so it
  does not even download the 15 MB). Granting `'unsafe-eval'` to the whole site weakens the protection against script
  injection (threat T5), so the default is **off in production**. What it would buy: in the synthetic tests the clean-up
  turned marginal pictures (symbols of 2–3 pixels per square with blur and noise) from 4–38 % readable into 96–100 %
  readable, and could not help heavy motion blur at all ([PHASE2_REPORT.md](PHASE2_REPORT.md)); whether it matters with a
  real iPhone is not known yet. Options, in order of preference: (1) leave it off and see what the real-phone test says;
  (2) serve the worker script with its own, narrower policy that adds `'unsafe-eval'` for that file only (a worker takes its
  policy from its own response; untested on Vercel); (3) replace the two OpenCV filters with plain TypeScript. The Scanner Lab
  hosted on GitHub Pages (no policy) lets the owner measure the benefit first.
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
     snapshot mechanism already supports this). **A content-import script was planned for Phase 3 and is not built yet**:
     today the server reads `content/questions/*.json` when a session is created, so real questions still mean a private
     repository (or a deployment that mounts its own `content/` folder). It stays an owner decision (GDD Q8).
  The files shipped so far are *sample* content for pipeline validation only. The same goes for the 40 sample pictures in
  `apps/web/public/images/picture-quiz/` — they are generated drawings and carry no secret, but the *answers* to the picture
  quiz are in the JSON file.
* Rotate `JWT_SECRET` to invalidate all tokens at once (everyone logs in/re-pairs).

## 8. Privacy (students are minors)

* **No student personal data is collected or stored.** Teams have a name and colour; the UI tells teachers to use group
  names, not real names. No analytics, no third-party trackers, no cookies.
* Stored data: teacher username/display name/password hash, session/team/answer records, audit events.
* Thailand's PDPA treats children's data with extra care; keeping the system PII-free avoids the issue. If real student
  names are ever added, a retention policy and consent flow are required first.
* **The camera picture never leaves the phone.** Frames are analysed on the device, in a worker, and are neither stored nor
  uploaded; the screen says so before the camera starts. The only thing the scanner sends is the decoded card text (nine
  characters such as `RR1-T07-Q`, which identifies a team card, not a person).
* Logs contain ids and event types, never tokens, passwords or card payloads. The teacher deletes an ended game
  from the games list (`DELETE /api/sessions/:id`, owner only; `ON DELETE CASCADE` removes teams, questions, answers and
  events). The API allows the `DELETE` method in CORS for the listed web origins only.

## 9. What Phase 1 tests prove

Unit/integration tests assert: password hash/verify and uniform login errors; JWT tamper/expiry/audience rejection; pairing
code single-use/expiry/lockout; socket rejection for missing, expired, wrong-role, wrong-session and revoked tokens;
a scanner cannot execute teacher commands; stale-version and double-advance protection; rate-limit behaviour; views
contain no answer keys; RLS enabled on every table; the 10-team and one-answer constraints. A real-browser end-to-end run
(the teacher's laptop, the projector and the phone) additionally proves: a wrong password is refused, pairing and revocation work, the app runs under the CSP above,
and there are no console errors. A production-mode boot of the built server was checked by hand: it refuses to start without
`DATABASE_URL`, with a short `JWT_SECRET` or with a wildcard origin, has no development account, and allows CORS only for the
configured origin. Phase 2 adds: `scan:check` validation and roster lookup (malformed, wrong version, unknown card,
oversized, wrong role), the scanner whitelist, and the production-policy run with a camera playing a real printed card
through the worker and WebAssembly reader. **Phase 3 adds:** the visibility matrix on the wire (the projector's view has no
key and no verdict before the reveal, the phone's view never has question text, the teacher's has the key), every answer rule
(paused, closed, duplicate, reopened, wrong letter, unknown card, a scanner trying teacher commands), scores and boss HP
derived from answers and reversed by a reopen, a restored session being refused when its totals disagree, and — in the
real-browser run under the production policy — a card read by the fake camera becoming an answer, the projector showing no
verdict until the reveal, and the pictures loading under the CSP. **Phase 4 adds** no new input and no new permission: the 3D scenes only read the
projector's public view. The race and the awards in that view are derived from the *published* answers (a leg is published
when its race screen opens, never while a question is still unrevealed) and carry no key, no verdict and no per-team
answer — tested on the wire, and in the real-browser run under the production policy, which also loads the scene code,
the canvas and the fonts without any relaxation of the policy (no `unsafe-eval`, no extra origin). **Phase 6 adds**
(`npm run smoke:prod`, on the built server in production mode with a real PostgreSQL): the refusal of every unsafe
configuration with plain-text output that contains no secret; no secret (JWT secret, database password, the teacher's
password or its hash, a teacher token) in the server's log after sign-in traffic, in any refusal message, or in the
database-connection failure messages (a log that is read, not assumed: `assertNoSecrets`); the whole-lesson, crash, outage
and overlap scenarios additionally fail on any log line at level `error` that they did not expect; CORS and
Socket.IO origin checks in both directions; the login limits; the database connection refusing a certificate it should
refuse (TLS modes) and working through a strict pooler; the deployed-site script against a production web build (headers,
policy tag, `.wasm` type, deep links) and its own unit tests against deliberately broken sites. See
[RISKS_AND_TESTING.md](RISKS_AND_TESTING.md).

## 10. Residual risks (accepted for now)

* Stateless teacher JWTs cannot be revoked individually (12 h lifetime; rotate `JWT_SECRET` in an emergency).
* The card reader's optional OpenCV clean-up is off in production because it needs `'unsafe-eval'` (§6); a rescue stage for
  marginal pictures is therefore not available there until the owner decides (GDD Q10).
* **Anyone holding the scanner token can answer for any team (T20).** The card text is not a secret (it is printed in large
  type on the card). This is inherent in "one phone scans ten cards"; the controls are the short pairing window, revocation, the
  device count on the dashboard, the audit log and *Reopen*. If a class needs stronger guarantees, the next step would be a
  per-session secret in each card's text, which would mean reprinting the cards.
* In-memory rate-limit and pairing stores reset on restart and are per-instance (acceptable for one instance).
* The *header* still allows `connect-src https: wss:`; the narrowing to the game server is the page's own `<meta>` policy (§6).
  A page served by something other than this build (a hand-made upload, another host) would not have it.
* **A server that shares the production database is a hazard** (T26). Two game servers on one database each hold the lessons
  they loaded in memory and know nothing of each other; the unique index on answers and the refuse-and-drop handling make the
  recorded data safe, but one of them goes stale (`docs/DEPLOYMENT.md` §6). The rules are operational: no second server on the
  production `DATABASE_URL` — never a laptop with the production string in its `.env`, never a "staging" service — and no
  deploy during a lesson.
* **The smoke-test credentials** (`SMOKE_TEACHER_USERNAME`/`SMOKE_TEACHER_PASSWORD`) are a teacher's real password stored as a
  GitHub secret if the owner chooses to run `smoke:remote` from Actions. The workflow is manual, reads the repository with a
  read-only token, passes the addresses to the script through the environment (never interpolated into a shell command), and
  the script never prints the password. If the owner prefers not to store it, run the script on their own computer, or use
  `--no-login`, which checks everything that needs no account.
* The database pooler is trusted to keep a connection's session settings (`statement_timeout`); a transaction-mode pooler
  would not, so the documentation says to use the session pooler (`docs/DEPLOYMENT.md` §2).
* Anyone in the room who sees the pairing code during its 5-minute window could pair a rogue display (harmless) or
  scanner (hostile) — the dashboard shows the live device count so a surprise second scanner is visible, and devices can
  be revoked. Teachers should generate the scanner code only when ready to use it.
