# Phase 6 report — integration testing and cloud deployment

> **Status: Phase 6 is built, tested and documented (2026-12-12). It has been verified on one development machine only:
> the _built_ server in production mode, a real PostgreSQL 16, a production build of the web app and real Chromium.
> Nothing has been deployed — no Supabase project, Render service or Vercel project exists — and no real iPhone,
> classroom computer, projector or school Wi-Fi was involved.** The Phase 2 acceptance with a real iPhone
> ([PHASE2_REPORT.md](PHASE2_REPORT.md), [CARDS.md §8](CARDS.md)) is still pending. This is the last phase of the plan
> ([CLAUDE.md](../CLAUDE.md)); what remains is the owner's list in §7.

## 1. Summary

Before this phase the server had only ever run as a development process or inside a test; the migrations had only been
applied by tests; the web client asked for a WebSocket first and never fell back; and "cloud deployment" was a design
document and a `render.yaml` that nobody had executed. Phase 6 runs the game the way the cloud will run it, breaks it on
purpose, fixes what broke, and gives the owner one command that says whether a real deployment is wired correctly.

| Part | Phase 6 behaviour |
| --- | --- |
| **`npm run smoke:prod`** | builds the server and runs it **as Render does** — production mode, the real `dist` bundle, a real PostgreSQL, a production build of the web app — through **10 scenarios and 94 steps in 88 s**: it refuses unsafe settings, applies the migrations, plays a whole 110-step lesson, survives a deploy and a crash in the middle of a question, a database that refuses and then goes silent, two instances on one database, and networks that block WebSockets. Part of CI |
| **Defects it found** | **seven real defects**, all fixed, each with a regression test that fails without the fix (§3.3) |
| **`npm run load`** | plays up to **40 classes at once** (120 sockets, 9,000 answers), then cuts every connection in the same instant, and checks every class against the database. One machine, no network (§3.4) |
| **`npm run smoke:remote`** | checks a **deployed** web app and game server in about a minute — sign-in, a mini lesson, headers, CORS, the WebSocket upgrade, the QR reader's `.wasm` — and says what is wrong in words. Also a manual GitHub workflow (§3.5) |
| **The page is locked to its game server** | the web build writes a Content-Security-Policy `connect-src` that names only the configured API; a Vercel build without an https `VITE_API_URL` **fails**; a real browser blocks every other destination (§3.6) |
| **`render.yaml`** | runs the migrations **before** each deploy and redeploys only for server changes; a test keeps the file in step with the code |
| **CI** | a new `integration` job (PostgreSQL 16 service) runs `smoke:prod` and a small load; a new manual workflow runs `smoke:remote` (§3.8) |

| | |
| --- | --- |
| Rules delivered | **none changed.** The game rules, the state machine and the wire contract are as in Phase 5: protocol version stays **3**, there is **no new migration**. What changed is how the server starts, saves, shuts down and is reached |
| New package | `@reindeer/ops` (`ops/`): the three scripts, ten scenarios, and the stand-ins they need — a PostgreSQL proxy that can be strict, slow, silent or TLS-only, a proxy that blocks WebSockets, a Vercel stand-in that reads `vercel.json`, a throw-away certificate authority. 55 tests of its own |
| Code | against `main`: `ops/` ≈ 5,800 lines in 32 files · server, web and shared source ≈ 360 lines added and ≈ 90 removed in 19 files · tests in server, web and e2e ≈ 2,200 lines in 15 files · CI and blueprint ≈ 130 lines · documents: the Deployment guide rewritten and seven others updated |
| Automated tests | **2,462 tests in 165 files** (Phase 5: 2,337 in 157): shared 69 · cards 23 · vision 78 · sound 336 · server 498 (440) · web 1,403 (1,391) · **ops 55** (new) — §3.7 |
| Browser run | `npm run e2e`: **42 steps** (40 in Phase 5), 146 s, WebGL required, under the production security headers. Two new steps (§3.6) |
| Dependencies | **no new third-party package** (the lock file gains only the `ops` workspace); `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities** |

**What was verified, and how.** The built server, started as a child process with the environment Render would give it,
against a PostgreSQL it does not share a process with, driven by three real Socket.IO clients per class (teacher,
projector, phone). Each scenario breaks something on purpose — a bad setting, a SIGTERM, a SIGKILL, a database that
refuses and then goes silent, a second server, a network that drops WebSockets — and then checks the three screens, the
database and its own arithmetic against each other. The checks themselves were tested the same way: each script that
judges a deployment was run against a site and a server with one thing wrong at a time (§3.5, §3.7).

**What was not verified** (the full list is §6): any real host; Supabase's own pooler; Render's reading of the two blueprint
keys this phase added; a real phone, a projector, a classroom computer or a school's Wi-Fi; any browser but Chromium;
the first run of the new CI job on a GitHub runner.

## 2. Deliverables

| Path | What it is |
| --- | --- |
| `ops/` | the `@reindeer/ops` workspace. `src/smoke-prod.ts` and `src/scenarios/*` (refusal, migrate, boot, tls, lesson, restart, db-outage, overlap, transport, remote); `src/load.ts`; `src/smoke-remote.ts`; `src/lib/*` (the stand-ins, the statistics, the checks of a deployed site). Reports go to `ops/artifacts/` (git-ignored) |
| `package.json` | `npm run smoke:prod`, `npm run smoke:remote -- --api … --web …`, `npm run load` |
| `.github/workflows/ci.yml` | the new **`integration`** job between `check` and `audit` |
| `.github/workflows/smoke-remote.yml` | manual workflow: *Smoke test of the deployed game* |
| `render.yaml` | `preDeployCommand` (migrations before the new version takes over) and `buildFilter` |
| `apps/web/vite.config.ts`, `apps/web/build-tools/deployment.ts` | the policy tag in the built page and the Vercel guard |
| `apps/server/src/**` | the fixes of §3.3 (transport policy, logging, connection handling, write queue, shutdown order, idle sessions, readiness) |
| `apps/server/test/render-blueprint.test.ts` | keeps `render.yaml` and the code in step |
| `docs/DEPLOYMENT.md` | rewritten: topology, variables, first-time checklist, CI/CD, **one instance and what a deploy does to a lesson**, load numbers, pre-lesson checklist, verifying a deployment, runbook |
| `docs/SECURITY.md`, `docs/RISKS_AND_TESTING.md`, `docs/ARCHITECTURE.md`, `docs/REALTIME_PROTOCOL.md`, `docs/DATABASE.md` | threats T25–T27, risks R40–R43, the Phase 6 exit criteria (§4D), the transport policy, the restart and idle-lesson behaviour, the pooler choice |

## 3. Evidence

### 3.1 How it was checked

One Linux container (4 CPUs, 15.7 GiB, Node 22.23), a local PostgreSQL 16 and Chromium from Playwright with software WebGL.
The server under test is always the **built** bundle (`apps/server/dist`). Every scenario creates and drops its own scratch
database (the role in `TEST_DATABASE_URL` must be allowed to `CREATE DATABASE`) and takes its own free ports, so the
scenarios do not depend on each other. **Every latency here is a loopback number**: it shows what the software costs, not
what a network adds.

### 3.2 `npm run smoke:prod` — ten scenarios, 94 steps, 88 s

| Scenario | Steps | What it proves | Measured |
| --- | ---: | --- | --- |
| **refusal** | 14 | the server will not start with no or a short `JWT_SECRET`, no / wildcard / path web origin, no or non-PostgreSQL `DATABASE_URL`, half a bootstrap account, a hash that is not scrypt, `DATABASE_SSL=verify` without a certificate, nothing at all (every problem listed at once), a database it cannot reach, a wrong database password (**not echoed**), or a database nobody migrated — each with a readable message and no secret in it | 0.2 s each |
| **migrate** | 6 | the pre-deploy command applies every migration to an empty database, a second run changes nothing, row-level security stays on with the API roles locked out, **two deploys migrating at once apply each file once**, and it exits non-zero quickly when the database is unreachable or unset | 0.6 s in all |
| **boot** | 13 | `/api/health` (no database access) and `/api/ready` (a database round trip), the security headers, JSON errors and no stack traces, CORS on REST **and** on Socket.IO polling, sign-in, the rate limit following `X-Forwarded-For` behind Render's proxy, **no secret in the logs**, a request line is `{method, path, status, time}`, and SIGTERM ends the process | SIGTERM → exit 230 ms |
| **tls** | 5 | through a strict pooler stand-in: `DATABASE_SSL=require` boots, signs in and saves; `verify` with the right CA connects; `verify` with another CA refuses to start; `disable` against a pooler that insists on TLS, and `require` against a database without TLS, both refuse and say why | |
| **lesson** | 7 | a whole lesson — **all 110 steps, ten teams answering every question** — on three devices; scores and boss HP agree on the three screens, in the database and with the script's own arithmetic; a finished lesson refuses further commands; no error in the log | command → screen p50 1.4–1.6 ms, p99 2.4 ms; answer acknowledged p50 1.5 ms (n = 226) |
| **restart** | 8 | SIGTERM in the middle of a question: the database already holds every answer, the new server resumes the lesson, the screens reconnect by themselves, a team that already answered is still refused and is told what it sent; SIGKILL after the write queue caught up loses nothing; SIGKILL straight after a burst brings the lesson back consistent and counts nobody twice; the lesson finishes after two restarts and a crash | SIGTERM → exit 10 ms; devices back 453 ms after the new server listens; **1 version taken back** by the harshest crash |
| **db-outage** | 9 | the database refuses: the class carries on, the teacher is told within 5 s, `/api/health` stays instant, `/api/ready` says 503, sign-in fails cleanly, a projector that reconnects shows the live game, and persistence recovers by itself; the database goes **silent**: answers are still acknowledged at once, `/api/ready` answers 503 instead of hanging, the teacher is told persistence is *degraded*, and the queue recovers without a restart | back to *ok* 201 ms (refused) and 305 ms (silent) after the database returns; `/api/ready` 503 in 5.0 s |
| **overlap** | 10 | a rolling deploy: the old instance (database three versions behind, slow link) **writes first and lets the devices go afterwards**; the devices come back to the new instance at the lesson's final version; a third instance meets the same team's answer a second time and the database keeps **one**; that instance logs the refusal, its persistence does not stick, and it stops cleanly | old instance exits in 1,733 ms; devices back in 276 ms; third instance exits in 9 ms |
| **transport** | 4 | a 20-step lesson plays on a normal network, behind a proxy that **refuses** WebSockets (403), behind a firewall that silently **drops** them, and when the network starts blocking them **mid-lesson**. A control — the old WebSocket-first client behind the same proxy — never connects, so the scenario cannot pass by accident | refused / dropped: command → projector p50 7 ms; the control gave up after 6 s |
| **remote** | 18 | the deployed-site checks (§3.5) against a production web build served by a Vercel stand-in and the built server, and then the same checks **failing** on each of two wrong deployments | real `vite build` 1.7 s; whole scenario 3.5 s |

### 3.3 Defects found and fixed

| # | What was wrong | Found by | Fix | Guard |
| ---: | --- | --- | --- | --- |
| 1 | The web client asked for a WebSocket first and **never fell back**: behind a proxy that refuses upgrades the projector, the phone and the teacher's page never connected (Socket.IO falls back only when polling is tried first) | *transport* — the control client above | `SOCKET_TUNING.transports = ['polling', 'websocket']`, one constant shared by the client and the server | `client.test.ts`; *transport*; `npm run e2e` (a proxy that refuses every upgrade) |
| 2 | Every request log line carried **every response header** — the CSP, the rate-limit partition key, any future `Set-Cookie` — about 1 KB a line | *boot* — the shape of a request line | the response serializer keeps the status code only | *boot* |
| 3 | `statement_timeout` was sent as a start-up parameter, which a PgBouncer-style pooler **refuses** (*unsupported startup parameter*): behind such a pooler the server could not start | *tls* — the strict-pooler stand-in | the limit is set by a query on each new connection (pg-pool `onConnect`) | *tls*; `pg-db.test.ts` |
| 4 | A connection that dies silently (no RST, no FIN) was waited on **for ever**: the write queue wedged while the dashboard still said *saved*, and `/api/ready` hung | *db-outage* — the silent database | `query_timeout` (the statement limit + 5 s), TCP keep-alive, broken connections discarded instead of reused, readiness bounded to 5 s | *db-outage*; `pg-db.test.ts` |
| 5 | In a rolling deploy one **refused write** (the unique index rejecting an answer the other instance had already recorded) was retried for ever and reported the **whole database** as unwritable | *overlap* | permanent data errors (SQLSTATE class 22 and 23 only) drop only that write, logged at error level; transient errors — a dropped connection, a timeout, a missing table — are still waited out | *overlap*; `persistence-queue-refusals.test.ts` (27 tests) |
| 6 | On SIGTERM the old instance closed the sockets **before** writing the last versions, so the devices reconnected to a lesson three versions behind | *overlap* | it writes (a bounded 3 s) and then disconnects the devices | *overlap*; `realtime.test.ts` fails if the order is reversed |
| 7 | A lesson nobody used was **never freed** (about 0.6 MB each) | the memory column of `npm run load` | `SessionManager.evictIdle`: an active lesson with no device and no change for 2 h, a finished one after 30 min, swept every 10 min — never while the database lacks anything of it; it is loaded again, unchanged, when a device connects | `session-manager.test.ts` |

Each regression test was run with its fix taken out and failed; the fix was then restored.

### 3.4 `npm run load` — what a classroom costs the server

Each class is a teacher, a projector and a phone playing 110 steps with ten teams answering, at about nine teacher commands
a second — far faster than a person presses *Next step* — so one scripted class stands for many real ones. Measured on the
final code, on **one 4-CPU machine shared by the server, PostgreSQL and the load generator**:

| Classes at once | Sockets | Answers | Press → every screen (p50 / p95 / p99) | Server CPU (average / peak) | Server memory (start → peak) | Reconnect storm: all devices back in |
| ---: | ---: | ---: | --- | --- | --- | --- |
| 5 | 15 | 1,125 | 0.7 / 2.0 / 53 ms | 8 % / 20 % | 96 → 122 MiB | 758 ms |
| 20 | 60 | 4,500 | 0.6 / 2.4 / 47 ms | 23 % / 48 % | 114 → 142 MiB | 763 ms |
| 40 | 120 | 9,000 | 0.7 / 4.5 / 43 ms (max 79) | 36 % / 56 % | 125 → 164 MiB | 789 ms |

Every class's final scores and boss HP were identical on the three screens, in the database and in the script's own
arithmetic; no command was refused as too fast; `/api/health` never failed during a storm; the database write queue was
7–10 ms behind the screens. A lesson kept in memory costs about **590 KiB** (30 short lessons kept: RSS 123 → 140 MiB).
**What this does not show:** Wi-Fi, a phone's radio, a projector's browser, the distance to Singapore, Render's *Starter*
instance (about half a CPU and 512 MB, shared) or Supabase's pooler. It shows that the server's own work for a classroom is
small. Memory eviction is tested with an injected clock (`session-manager.test.ts`); no load run waits 30 minutes.

### 3.5 `npm run smoke:remote` — one command for a real deployment

`npm run smoke:remote -- --api <game server> --web <web app>` (credentials only in `SMOKE_TEACHER_USERNAME` and
`SMOKE_TEACHER_PASSWORD`, never on the command line and never printed; `--no-login` skips everything that needs them):

1. waits up to 90 s for a sleeping server and prints its progress; a name that does not exist or a wrong certificate is
   reported at once, because waiting will not help;
2. the server: health, protocol version, readiness (`postgres`, persistence *ok*), no `X-Powered-By`, CORS allowed for the
   web origin and denied for another, on REST and on Socket.IO;
3. the page: the security headers, the policy tag naming **this** game server, deep links (`/teacher`, `/display`,
   `/scanner`, `/lab`) answering with the app, assets cached for ever, and the QR reader's `.wasm` served as
   `application/wasm` with the right magic bytes;
4. the game: a wrong password is refused with 401, a session named `[smoke test] <time>` is created, a projector and a
   phone are paired, all three devices upgrade to WebSocket, a mini lesson (scores 10 / 0 / 10, a duplicate answer refused,
   the three screens agree), a fourth projector on long-polling only follows, and the session is ended (it becomes
   `aborted`).

It is itself tested in two ways. **Against the stand-in:** the `remote` scenario of `smoke:prod` passes on a correct
deployment and **fails** on a page built for another server and on a server that does not list the page's origin.
**Check by check:** `remote-checks.test.ts` (44 tests) feeds each check a deployment with one thing wrong — ten
deliberate breakages of the checks themselves (an `immutable` cache header dropped, a `.wasm` served as
`application/octet-stream`, a policy tag after the first script, …), each of which makes at least one test fail.
The stand-in implements only what `vercel.json` uses (`headers`, a catch-all rewrite, the filesystem first); it is **not**
Vercel.

### 3.6 The page is locked to its game server

`vercel.json` keeps a static `connect-src 'self' https: wss:`, because a header cannot see build variables. The web build
therefore also writes `<meta http-equiv="Content-Security-Policy" content="connect-src 'self' <API origin> <API websocket
origin>">` as the first element of `<head>`; a browser enforces **both** policies, so the page may talk to its own origin and
its game server and to nothing else. On Vercel (`VERCEL` is set) the build **fails** unless `VITE_API_URL` is an absolute
https address. `deployment.test.ts` (12 tests) covers the tag and the guard; the e2e step *the page is locked to this game
server* reads the built page and then, in a real browser, shows that a `fetch` and a `WebSocket` to another host are
blocked by the policy (`securitypolicyviolation`, `connect-src`) while the game's own `/api/health` answers 200. Mutation
check: the same step fails, naming the missing tag, when the web is built without the plugin.

### 3.7 Automated tests

| Workspace | Tests | Files | Phase 5 |
| --- | ---: | ---: | ---: |
| `@reindeer/shared` | 69 | 6 | 69 |
| `@reindeer/cards` | 23 | 2 | 23 |
| `@reindeer/vision` | 78 | 7 | 78 |
| `@reindeer/sound` | 336 | 5 | 336 |
| `@reindeer/server` | 498 | 21 | 440 |
| `@reindeer/web` | 1,403 | 121 | 1,391 |
| `@reindeer/ops` | 55 | 3 | — |
| **Total** | **2,462** | **165** | 2,337 in 157 |

All pass on PostgreSQL 16 (`TEST_DATABASE_URL`), none skipped; the database tests also run on PGlite without it. New:
`persistence-queue-refusals.test.ts` (27), `pg-db.test.ts` and `pg-db.postgres.test.ts`, `render-blueprint.test.ts` (12:
every variable the server reads is declared, none misspelt, **no secret value in the file**, the commands and the health
path name things that exist; eight deliberate mistakes in `render.yaml` each fail a test), `deployment.test.ts` (12),
`remote-checks.test.ts` (44), `pg-proxy.test.ts`, `stats.test.ts`, and additions to `realtime`, `session-manager`, `http`
and `client` tests.

### 3.8 CI

| Job | What it runs |
| --- | --- |
| **check** | typecheck, lint, all tests against a PostgreSQL 16 service |
| **integration** (new) | `npm run smoke:prod` and `npm run load -- --quick --skip-build` against a PostgreSQL 16 service; uploads `ops/artifacts/*.json` |
| **audit** | `npm audit --omit=dev --audit-level=high` |
| **e2e** | builds both apps and drives real Chromium contexts, camera included |
| *Smoke test of the deployed game* (manual) | `npm run smoke:remote` against addresses the owner types in |

The first run of the delivering pull request failed in three jobs — `check`, `integration` and `e2e` — for one reason
that had nothing to do with the game ([§5, finding 12](#5-findings-and-decisions)). The `integration` scenarios and the
manual workflow had therefore not run on a GitHub runner when this report was written; the result of the re-run after the fix
is on the pull request.

## 4. Phase 6 exit criteria

The thirteen criteria with their evidence are in [RISKS_AND_TESTING.md §4D](RISKS_AND_TESTING.md). Status:

| # | Criterion | Status |
| --- | --- | --- |
| 1–12 | refusal of unsafe settings · migrations · a whole lesson that agrees three ways · a deploy and a crash mid-question · a database that refuses or goes silent · two instances on one database · no WebSockets · TLS modes and a strict pooler · blueprint and code agree · the page locked to its server · the deployed-site script fails on each wrong deployment · capacity and idle memory | **met on this machine**: §3.2–§3.7 |
| 13 | CI runs all of it | **defined**; its first run failed for the reason in §5.12 and was re-run after the fix (§3.8) |
| — | a **real** deployment answers `smoke:remote` | **not met — nothing is deployed** (§7, step 5) |
| — | a real iPhone reads a printed card at 1, 2 and 3 m | **not met** (Phase 2 acceptance, [CARDS.md §8](CARDS.md)) |
| — | a rehearsal in a real classroom: projector computer, school Wi-Fi, speakers | **not met** (§7, step 8) |

## 5. Findings and decisions

1. **Polling first, WebSocket second, everywhere.** Socket.IO's fallback exists only when polling is allowed first; the
   shared constant makes the client and the server agree (defect 1).
2. **One game-server instance, and the rules around it** ([Deployment §6.1](DEPLOYMENT.md)): Auto-Deploy **off**, deploy
   between lessons, never a second server on the production database. What *is* guaranteed during a rolling deploy is
   tested with two real processes; what is **not** is that an instance that loaded a lesson while another one was running
   goes stale when the other exits — there is no lease between instances (R41, T26). Fixing that is out of scope for one
   instance in one classroom.
3. **The Session pooler (port 5432), not the Transaction pooler (6543).** The statement limit is set per connection and the
   write queue relies on session state. The stand-in behaves like PgBouncer's defaults; **Supabase's own pooler was not
   tried**.
4. **Migrations run before the new version takes over** (`preDeployCommand`), forward-only, one transaction per file under an
   advisory lock; because the old version is still serving, a migration must work with both versions (add first, remove in
   a later release).
5. **Health is not readiness.** Render's health check points at `/api/health`, which touches nothing; `/api/ready` pings
   the database with a 5 s bound. A database outage therefore degrades *saving* — the teacher is told within 5 s — but does
   not make Render replace the server in the middle of a lesson.
6. **Saving is write-behind, so a hard crash can take back the very last step.** The queue was 1–10 ms behind in every
   run; the harshest test (SIGKILL straight after a burst) took back **one** version. The lesson comes back consistent and
   nobody is counted twice; the teacher repeats the step.
7. **A refused write is not retried for ever, and only a permanent one is dropped** (defect 5). A dropped write is logged
   with its ids at error level so that it can be found.
8. **Idle lessons are freed** after 2 h (active, with no device) or 30 min (finished), and are loaded again unchanged when a
   device returns (defect 7).
9. **The page can only talk to its own game server** (§3.6) — a stolen or mistyped API address in the web build cannot
   send the teacher's token anywhere else.
10. **The deployed-site check never sees a password it can print:** the credentials come only from the environment, an
    absent pair is an error unless `--no-login` is given, and the session it creates is named `[smoke test]` and ended.
11. **Things the harness taught me about the tools.** Vite writes the apostrophes of the policy tag as `&#39;`, so a check
    that compared the raw text rejected a correct build until it decoded the entities. Chromium logs **two** console messages
    for a blocked `fetch` and one for a blocked WebSocket, so the e2e's final *no unexpected console errors* step failed
    until the new step declared exactly the five it expects — the step stays exact rather than silent. My first draft of
    the security document claimed that no secret reached any log over every scenario; the scenarios assert it for *boot*,
    *refusal* and *tls* only, so the document now says that.
12. **A source directory that `.gitignore` hid.** The helper that writes the policy tag lived in `apps/web/build/`, and the
    repository ignores every directory called `build/` (build output). The file existed on disk, so every local gate
    passed; it was never committed, so the first CI run of the pull request failed with *cannot find module* in `check`
    (typecheck), `integration` (the script's import) and `e2e` (the web build). The directory is now `apps/web/build-tools/`,
    which no ignore rule matches, and the gates were run again from a **fresh clone** of the fixed commit — the only run
    that can see this class of mistake, because it is the only one that has nothing but what was committed.

## 6. Limitations and what was not verified

- **Nothing is deployed.** No Supabase project, Render service or Vercel project exists, so no script here has touched a
  real host. The first real deployment is where something unforeseen will show.
- **Two blueprint keys were written from memory.** `preDeployCommand` and `buildFilter` are Render Blueprint keys; Render's
  documentation could not be reached from the build environment. If Render rejects the file it names the key: delete it and
  set the same thing in the dashboard ([Deployment §3](DEPLOYMENT.md) has the equivalent of each).
- **Supabase's pooler is untested.** The strict-pooler stand-in reproduces PgBouncer's start-up-parameter refusal and TLS-only
  behaviour; Supavisor may differ.
- **All timings are loopback.** Real latency adds a round trip to every command; the free plan's cold start (up to a
  minute) is tolerated by `smoke:remote` but a lesson must not begin on a sleeping server — the blueprint uses a plan that
  does not sleep, which costs money and is the owner's decision.
- **A single instance.** No leases; a second server on the production database is a hazard, not a feature (R41).
- **A hard crash can take back the last step** (§5.6).
- **Chromium only**, with a fake camera. No Safari, no iOS WebKit, no Firefox.
- **No real phone, projector, speakers, classroom computer or school Wi-Fi.** The Phase 2 acceptance with a real iPhone is
  still open and everything that reads a card depends on it. Frame rate has only been measured with software rendering.
- **From earlier phases, still true:** the 3D models are code-built stand-ins; the sound was measured and never listened to;
  the pronunciation is the browser's own voice; the Thai captions were written by me and no Thai teacher has read them; the
  picture-quiz images are generated samples; the repository is public, so only sample questions are in it (R11).
- **CI:** the new job's first GitHub run failed before any scenario started (§5.12); whether the scenarios themselves pass on a
  GitHub runner is decided by the re-run on the pull request. A job that is red there is a finding, not noise.
- `npm audit` covers production dependencies at *high* and above only.

## 7. For the project owner

In this order — the first one blocks the most:

1. **Try the cards on a real iPhone** ([CARDS.md §8](CARDS.md), [Deployment §8](DEPLOYMENT.md)): print one card at 100 %, assemble
   it, open the Scanner Lab in **Safari** (not inside LINE or Facebook), test A, B, C and D at 1, 2 and 3 m, and send me the
   *Copy results* text.
2. **Create the Supabase project** (Singapore) and keep its **Session pooler** connection string private — never paste it in
   a chat or an issue. I will not run anything against your project unless you tell me to; Render applies the migrations
   itself before each deploy.
3. **Create the Render service from `render.yaml`** and fill the four values it asks for ([Deployment §3](DEPLOYMENT.md)).
   Then set **Auto-Deploy to Off**.
4. **Create the Vercel project** (root `apps/web`, `VITE_API_URL` = the Render address) and put its address into
   `PUBLIC_WEB_ORIGINS`.
5. **Run `smoke:remote`** — from your computer, or *Actions → Smoke test of the deployed game* — and send me the result.
6. Decide where the **real questions** live: a private repository, or the database only (R11).
7. **Listen** to the sound at `/sounds` and watch both films at `/story`; ask a Thai teacher to read the captions.
8. **Rehearse once in the classroom**: the projector computer, the iPhone, the school Wi-Fi and the speakers, with the
   [pre-lesson checklist](DEPLOYMENT.md).
9. Make `main` the repository's default branch, if it is not already (the first pull request created it).

## 8. Reproducing everything

```bash
npm ci
export TEST_DATABASE_URL=postgresql://<role that may CREATE DATABASE>@localhost:5432/postgres

npm run check                       # types, lint, 2,462 tests (add the URL above to run the database tests on PostgreSQL)
npm run build
npm run audit:prod
npm run e2e                         # needs Chromium with WebGL; 42 steps, about 2.5 minutes
npm run smoke:prod                  # 94 steps, about 90 s
npm run load                        # 5 classes; --classes 40 --rounds 4 for the big one; --quick is what CI runs

npm run smoke:remote -- --api https://<game server> --web https://<web app> --no-login
```

Reports are written to `ops/artifacts/` (git-ignored). On a plain PostgreSQL create the two Supabase API roles once —
`create role anon nologin; create role authenticated nologin;` — as the CI jobs do; without them the privilege checks of the
migration tests are skipped with a warning ([DATABASE.md §4](DATABASE.md)).
