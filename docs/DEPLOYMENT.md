# Cloud deployment architecture

> **Status (end of Phase 6).** Everything about the deployment that can be proved *without* accounts at Supabase, Render and
> Vercel has been proved, on this repository's CI as well as locally; the rest is listed in §9.3 and in
> [PHASE6_REPORT](PHASE6_REPORT.md).
>
> * [`render.yaml`](../render.yaml) and [`apps/web/vercel.json`](../apps/web/vercel.json) are checked against the code they
>   deploy (`apps/server/test/render-blueprint.test.ts`, the e2e run, the deployed-site scenario below).
> * `npm run smoke:prod` runs the **built** server the way Render does — against a real PostgreSQL 16 — and drives it with
>   real HTTP and Socket.IO clients: refusal of unsafe settings, the pre-deploy migration, sign-in and rate limits, a whole
>   110-step lesson reconciled with the database, a deploy and a crash in the middle of a question, a database that refuses
>   and then goes silent, two server instances overlapping on one database, networks that block WebSockets, the database
>   connection's TLS modes through a strict-pooler stand-in, and the deployed-site checks (§9) against a production web build
>   served with `vercel.json`'s headers.
> * `npm run load` plays up to 40 classes at once and a reconnect storm (§6.4).
> * **No Supabase project, Render service or Vercel project has been created.** The first real deploy is the step that can
>   still surprise us, which is why §3 is a checklist and §9 a script that tells you in a minute whether it worked.

## 1. Topology

```mermaid
flowchart TB
  subgraph Browser["Classroom devices"]
    D["/display — projector PC"]
    T["/teacher — laptop"]
    S["/scanner — teacher phone"]
  end
  GH[("GitHub<br/>main branch")] -- "push → build" --> V
  GH -- "manual deploy → build + migrate" --> R
  subgraph Vercel["Vercel (global CDN)"]
    V["apps/web static build<br/>SPA rewrites + security headers"]
  end
  subgraph Render["Render — Singapore"]
    R["Web Service: apps/server<br/>Node 22 · Express 5 · Socket.IO<br/>single instance · /api/health"]
  end
  subgraph Supabase["Supabase — Singapore"]
    P["Supavisor pooler (IPv4)"] --> DB[("PostgreSQL 16<br/>RLS on, no policies")]
  end
  D & T & S -- "GET assets (HTTPS)" --> V
  D & T & S -- "HTTPS + WSS (or long-polling)" --> R
  R -- "TLS, pg Pool (max 5)" --> P
```

| Component | Host | Why |
| --- | --- | --- |
| Frontend (static SPA) | **Vercel** | free CDN, per-PR preview URLs, instant rollback |
| Game server (HTTP + WebSocket) | **Render** web service (alternatives: Fly.io, Railway) | long-lived WebSockets and in-memory game state need a persistent process — Vercel functions cannot hold sockets |
| Database | **Supabase** PostgreSQL | managed Postgres, backups, SQL editor/advisors; used purely as Postgres |

**Region:** use **Singapore** for Render and Supabase (closest to Thailand; typical RTT 30–70 ms from a Thai school).
The latency budget for a button press → all screens updated is < 300 ms end to end. On one machine, with no network, the
server's share of that is a few milliseconds (§6.4); the rest is the school's Wi-Fi and the distance, which no script here can
measure.

## 2. Environment variables

### Game server (`apps/server`) — Render

| Variable | Required | Example / notes |
| --- | --- | --- |
| `NODE_ENV` | yes | `production` |
| `PORT` | auto | Render injects it (default `10000`); local default `8787` |
| `PUBLIC_WEB_ORIGINS` | yes | `https://reindeer-race.vercel.app` — comma-separated *bare origins* (scheme + host, no path; used for CORS and Socket.IO CORS). Wildcards are refused at boot, so a Vercel **preview** URL works only if it is listed |
| `JWT_SECRET` | yes | ≥ 32 characters. `render.yaml` uses `generateValue: true`, so Render creates and keeps one; to make your own: `openssl rand -base64 48`. Changing it signs everyone out and invalidates every device token |
| `DATABASE_URL` | yes in prod | Supabase **session-mode pooler** string (port **5432**) — IPv4 compatible. **Not the transaction pooler (port 6543):** the server sets `statement_timeout` once per connection, which a transaction-mode pooler does not keep |
| `DATABASE_SSL` | no | `require` (default for non-local hosts) or `verify` (+ `DATABASE_SSL_CA`, the PEM from the Supabase dashboard) or `disable` (default for localhost) |
| `BOOTSTRAP_TEACHER_USERNAME` | first boot | e.g. `teacher.ben`; lower-cased. Must be set together with the hash, otherwise the server refuses to boot |
| `BOOTSTRAP_TEACHER_PASSWORD_HASH` | first boot | output of `npm run teacher:hash -w @reindeer/server` (hidden prompt, 10+ character password, prints `scrypt$…`); the account is created only if the username does not exist yet |
| `BOOTSTRAP_TEACHER_NAME` | no | display name |

The bootstrap account is the **admin**. Add the other teachers on the web, at `/teacher/accounts` (sign in as the admin,
then *Teacher accounts* on the games list): no hash and no Render change is needed for them.
| `TRUST_PROXY` | no | number of proxy hops; `1` on Render (this is also the default in production) so rate limits see the real client IP |
| `LOG_LEVEL` | no | `info` (`fatal`…`trace`, `silent`) |
| `ALLOW_MEMORY_STORE` | no | `true` only for throw-away demos; otherwise the server refuses to boot in production without `DATABASE_URL` |
| `DATABASE_POOL_MAX` | no | default `5` (1–20); keep it below the pooler's client limit |
| `TEACHER_TOKEN_TTL_SECONDS` · `DEVICE_TOKEN_TTL_SECONDS` | no | default 12 h each (60 s – 7 d) |
| `PAIRING_CODE_TTL_SECONDS` | no | default 300 (30 – 3600) |
| `CONTENT_DIR` · `MIGRATIONS_DIR` | no | found automatically by walking up from the working directory; set them only for unusual layouts |

An invalid or unsafe value (short secret, wildcard origin, missing `DATABASE_URL` in production, half a bootstrap
account…) makes the process exit at start-up with a list of every problem — it never starts half-configured. The blueprint
is kept in step with this table by a test: if the server gains a new required setting, `render-blueprint.test.ts` fails until
`render.yaml` declares it.

### Frontend (`apps/web`) — Vercel

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_API_URL` | **yes, and the build fails without it** | `https://<service>.onrender.com` — baked in at build time. On Vercel the build refuses to run when it is missing or does not start with `https://`, and says what to set (`apps/web/build-tools/deployment.ts`); without the guard the page would look for its game server on Vercel itself and every call would hit the SPA rewrite |

The same variable does a second job. The Content-Security-Policy that Vercel sends (`vercel.json`) cannot name the game
server — a static header knows no environment variables — so its `connect-src` allows `https:` and `wss:` as a whole. The
build therefore adds a second policy as a `<meta>` tag, first in `<head>`, that allows exactly the one game server
(`connect-src 'self' https://<service>.onrender.com wss://<service>.onrender.com`). A browser enforces every policy it is
given, so the effective rule is the intersection: the page, the game server, nothing else. Script that an attacker managed to
inject then has nowhere to send what it reads ([SECURITY §6](SECURITY.md)). If `VITE_API_URL` is changed, redeploy the web app
so the tag changes with it; `smoke:remote` (§9) tells you when the tag and the server do not match.

No Supabase variables exist in the frontend by design.

## 3. First-time setup (checklist)

1. **Supabase** — create a project in *Southeast Asia (Singapore)*. Copy the **Session pooler** connection string (port 5432).
   You do not have to apply the schema yourself: Render does it before the first deploy (step 2). To do it by hand anyway:
   `DATABASE_URL=… npm run db:migrate` (or paste the SQL files from `supabase/migrations` into the SQL editor in order). The
   runner is idempotent, runs in one transaction under an advisory lock, and records what it applied in
   `supabase_migrations.schema_migrations`.
2. **Render** — *New → Blueprint* pointing at this repo (`render.yaml`: region Singapore, plan **Starter** so the service
   never sleeps during a lesson). `JWT_SECRET` is generated for you. Fill the `sync: false` values: `DATABASE_URL`,
   `PUBLIC_WEB_ORIGINS` (use the Vercel URL once you have it; a placeholder works for the first deploy) and the three
   `BOOTSTRAP_TEACHER_*` values. The blueprint sets the health check (`/api/health`), the **pre-deploy command**
   (`node apps/server/dist/migrate.js`: the new version is not started until the migrations have been applied, and a failing
   migration stops the deploy with the old version still serving) and a **build filter** (only changes under `apps/server`,
   `packages/shared`, `content`, `supabase/migrations` and the lock files redeploy the service). Then, in the service's
   *Settings → Build & Deploy*, set **Auto-Deploy to *Off***: see §6.1.
3. **Vercel** — import the repo with *Root Directory* `apps/web`. Make sure *Include source files outside of the Root
   Directory in the Build Step* is enabled in the project settings: the build needs `packages/shared`. `vercel.json` supplies the
   install/build commands, the SPA rewrite and the security headers (CSP, HSTS, `Permissions-Policy: camera=(self)` for
   the scanner …). Set `VITE_API_URL` to the Render URL (**before the first build**: it fails without it, by design).
4. Put the final Vercel URL into Render's `PUBLIC_WEB_ORIGINS` and redeploy the server.
5. **Smoke test:** run the **Smoke test of the deployed game** (§9): *Actions → Smoke test of the deployed game → Run
   workflow* with the two addresses, or `npm run smoke:remote` from your computer. By hand, the same sequence is: `/api/health`
   answers `{"status":"ok",…}`; `/api/ready` answers 200 with `"store":"postgres"` and `"persistence":"ok"` (503 means the
   database is unreachable); sign in at `/teacher`, create a session, pair a display and the phone scanner, press *Start game*.
6. **Not part of any script, and the point of the deployment:** open the projector page on the real classroom computer, the
   scanner on the real iPhone, and play a few questions on the school's Wi-Fi (§9.3).

> **Keys that could not be checked from here.** `preDeployCommand` and `buildFilter` are Render Blueprint keys; the author's
> build environment could not reach Render's documentation, so they follow the Blueprint specification as remembered. If Render
> rejects the file when you create the Blueprint, it names the key: delete it from `render.yaml` and set the same thing in the
> dashboard (*Settings → Build & Deploy*: *Pre-Deploy Command* `node apps/server/dist/migrate.js`; *Build Filters*). Nothing else
> depends on them — the migration can also be run by hand (step 1).

## 4. CI/CD

* GitHub Actions (`.github/workflows/ci.yml`, read-only token, superseded runs cancelled) on every push to `main`,
  every pull request and on demand, as four independent jobs:
  1. **check** — `npm ci` → poppler → typecheck → lint → tests against a **PostgreSQL 16 service container**
     (`TEST_DATABASE_URL`; the `anon`/`authenticated` roles are created first so the Supabase privilege test really
     runs; poppler lets the suite read the real print PDFs back) → build;
  2. **integration** — builds the server and runs `npm run smoke:prod` (the scenarios listed in the status box, including a
     production web build checked with the deployed-site script) and a small `npm run load -- --quick`, against another
     PostgreSQL 16 container; the JSON reports are uploaded as an artifact;
  3. **audit** — `npm run audit:prod` (production dependencies, high and above);
  4. **e2e** — installs poppler and Chromium and runs `npm run e2e` with `E2E_REQUIRE_WEBGL=1` (the 3D scene must reach
     the real WebGL state, not the fallback); the phone's camera is a video of a printed card; the screenshots are
     uploaded as an artifact.
* Two **manual** workflows (`workflow_dispatch`), neither part of CI, and the game does not depend on either:
  `scanner-lab-pages.yml` publishes the stand-alone Scanner Lab to GitHub Pages (§8); `smoke-remote.yml` runs the
  deployed-site smoke test against addresses you give it (§9).
* **Vercel** deploys the web app from `main`, and builds a preview per pull request (add a preview's URL to
  `PUBLIC_WEB_ORIGINS` if you want to test it against the live API). **Render** deploys the server when *you* ask (§6.1).
* **Migrations are forward-only and run before the new server version starts** (the pre-deploy command, §3). Because the old
  version keeps serving until the new one is healthy — and because "roll back" means redeploying the old version against the
  already-migrated database — **every migration must work with both the version before it and the version after it**: add a
  column, table or index in one release; stop using something in the next; drop it in a later one. A migration that cannot be
  written that way is a reason to schedule the deploy outside lesson hours and say so in the pull request.
* **Rollback:** Vercel — *Instant Rollback* to the previous deployment. Render — redeploy the previous commit (*Manual
  Deploy → Deploy a specific commit*, or the *Rollback* button on the Deploys tab). The database is not rolled back (see the
  rule above); a lesson in progress has to survive the restart like any other (§6.2).

## 5. Operational concerns specific to a classroom

| Concern | Guidance |
| --- | --- |
| **Cold starts** | Render *free* instances sleep after 15 min and take 30–60 s to wake, dropping sockets. Use *Starter* (always on) for lessons, or open the dashboard 5 min early. `smoke:remote` waits up to 90 s for the first answer, so it can also be the thing that wakes it. |
| **Supabase free-tier pausing** | Free projects pause after ~1 week of inactivity. Restore (or upgrade) before the lesson; an external uptime ping on `/api/ready` (which runs `select 1`) keeps it warm. |
| **School networks** | Some filter WebSockets. Every device now **starts on long-polling and upgrades to WebSocket when it can** (`SOCKET_TUNING.transports`), so a network that refuses the upgrade — or silently drops it — costs a little latency, not the game. This is exercised, not assumed: `npm run e2e` makes a proxy answer every WebSocket upgrade with 403 and checks that the projector and the phone still follow the game, and `smoke:remote` connects a projector that is only allowed long-polling (§6.3). Ask IT to allow `*.onrender.com` and `*.vercel.app` (or use custom domains). |
| **Autoplay audio** | Browsers block sound until a click; the display has an explicit "Enable sound" gate (AudioManager). |
| **Projector PC** | Needs WebGL 2 (any 2015+ machine). If WebGL is unavailable or the scene crashes, the display shows an explanatory fallback panel and the HUD (phase, teams, boss HP) keeps working. |
| **Phone camera** | HTTPS is mandatory (Vercel provides it) and the page's `Permissions-Policy` allows `camera=(self)`. Use **Safari** (or Chrome) itself: an in-app browser (a chat or social app's built-in viewer) cannot open the camera. The static host must serve `.wasm` as `application/wasm` (Vercel and GitHub Pages do; `smoke:remote` checks it on the deployed site). The tested browsers are listed in [PHASE2_REPORT](PHASE2_REPORT.md); an iPhone has **not** been tested yet. |
| **Clock/DST** | No client-side time logic; the server provides `serverTime`. |
| **Backups** | Supabase daily backups (paid tiers) or `pg_dump` before term; sessions are small (a few hundred rows). |

## 6. One game-server instance, and what a deploy does to a lesson

Game state is held in memory and broadcast to ≈ 13 sockets per class. One instance removes the need for sticky sessions, a
shared pub/sub and distributed locking, and keeps behaviour deterministic. The cost is that a deploy or crash disconnects
everyone for a moment; recovery is automatic (every device reconnects, rehydrates and resyncs). If concurrency ever demands
more instances the path is: Socket.IO Redis adapter + sticky sessions + moving the engine's session map behind a
per-session lock/lease in Redis or Postgres advisory locks. That is explicitly **out of scope** for the classroom product.

### 6.1 Rules (the short version)

1. **Do not deploy the server during a lesson.** Turn Auto-Deploy **off** in Render and deploy by hand, between lessons.
   (The build filter in `render.yaml` stops web-only and documentation commits from redeploying the server, but a server
   change that reaches `main` mid-lesson would still restart it.)
2. **Never run another game server against the production database** — a laptop with the production `DATABASE_URL` in its
   `.env`, a second Render service, a "staging" copy. Two servers each keep the lessons they load in memory and know nothing
   of each other (§6.2).
3. **Migrations must work with the old and the new server version** (§4).
4. After every deploy, run the smoke test (§9) before you tell anyone it is fine.

### 6.2 What a deploy does, step by step (and what was measured)

Render builds the new version, runs the pre-deploy migration, starts the new instance, waits for its health check, and then
stops the old one with SIGTERM (Render's documented behaviour; it cannot be observed from here, but `npm run smoke:prod` —
scenario *overlap* — reproduces the same sequence with two real processes on one database):

1. **The old instance stops cleanly.** On SIGTERM it first writes everything the database has not seen yet (a bounded wait of
   3 s), *then* tells the devices and closes. That order matters: a device that reconnects to the new instance must read the
   final state of the lesson, not one a few steps behind it. (The first version of the shutdown closed the sockets first;
   the overlap scenario caught the devices coming back to a lesson 3 versions old, and `realtime.test.ts` now fails if the
   order is reversed.) If the database is down, the flush gives up after 3 s and the process still exits in about 4 s.
2. **Devices reconnect by themselves** to the new instance (the web client's reconnection and snapshot resync). Measured with
   the real processes on one machine, with a slow database link: the old instance exited 1.7 s after SIGTERM and all three
   devices were back, at the lesson's final version, 279 ms later.
3. **The overlap is the dangerous second.** For the seconds when both instances are up, a device can be talking to either.
   What the system guarantees about it, tested with two real servers: the answers table has a unique index per team and
   question, so one team cannot get two answers recorded; an instance whose write is refused by that index (or any other
   *permanent* data error) logs the refusal at error level, **drops only that write**, keeps writing everything else and stays
   healthy — it used to retry the refused write for ever and report the whole database as unwritable
   (`persistence-queue-refusals.test.ts`, 27 tests; transient errors — a dropped connection, a timeout, a missing table — are
   still waited out, never dropped).
4. **What is *not* guaranteed, and so rule 1 and rule 2:** an instance that loaded a lesson while the other was still
   running holds a copy that goes stale when the other one exits — there is no lease or lock between instances. In a
   deploy the old instance exits within seconds and the devices follow it to the new one, which loaded the lesson *after* the old
   one flushed, so this is harmless in practice; it is dangerous only if someone keeps two servers alive on purpose.

### 6.3 Networks without WebSockets

Before this phase the web client asked for a WebSocket first and never fell back (it was a configuration mistake: Socket.IO's
documented fallback only happens when polling is allowed first). Every device now starts on long-polling and upgrades.
`smoke:prod` (*transport*) and `npm run e2e` both put a filter in front of the server that refuses upgrades, and the
projector, the phone and the teacher's page carry on; `smoke:remote` repeats it against the real deployment.

### 6.4 Load: what was measured, and what it does not mean

`npm run load` plays whole classes through the **built** server and a real PostgreSQL on **one machine** (4 CPUs, 15.7 GiB,
shared by the server, the database and the load generator): each class is a teacher, a projector and a phone playing
110 steps with ten teams answering every question, at about nine teacher commands a second per class — far faster than a
person presses "Next step", so one scripted class stands for many real ones. Results (the server, from `/proc`):

| Classes at once | Sockets | Answers | Press → every screen (p50 / p95 / p99) | Server CPU (average / peak, of one core) | Server memory (start → peak) | Reconnect storm: all devices back in |
| ---: | ---: | ---: | --- | --- | --- | --- |
| 5 | 15 | 1,125 | 0.7 / 2.0 / 53 ms | 8 % / 20 % | 96 → 122 MiB | 758 ms (15 devices) |
| 20 | 60 | 4,500 | 0.6 / 2.4 / 47 ms | 23 % / 48 % | 114 → 142 MiB | 763 ms (60 devices) |
| 40 | 120 | 9,000 | 0.7 / 4.5 / 43 ms, max 79 ms | 36 % / 56 % | 125 → 164 MiB | 789 ms (120 devices) |

Every class's final scores and boss HP were identical on the three screens, in the database and in the script's own
arithmetic. The database write queue was 7–10 ms behind the screens (p95 11 ms at 40 classes). **What this does not show:** Wi-Fi, a phone's
radio, a projector PC, the distance to Singapore, Render's *Starter* instance (about half a CPU and 512 MB, shared) or
Supabase's pooler. It shows that the server's own work for a classroom is small enough that none of those should be limited
by it, and that a single instance would be far from its limits with every class in a school playing at once. The memory
column found one real problem: a lesson kept in memory costs about 0.6 MB (590 KiB measured: 30 short lessons kept, RSS 123 → 140 MiB; a run that follows a bigger one shows less, because the process has already grown) and a session nobody used was never freed. The server
now frees an **active** session that no device is connected to after 2 hours without a change (a finished or aborted one after
30 minutes), never while the database lacks anything of it and never while persistence is failing; it is loaded again,
unchanged, the next time a device connects (`session-manager.test.ts`).

## 7. Pre-lesson checklist (teacher)

1. Open `/teacher` 10 minutes early (wakes the server) and sign in.
2. Create a session; open *Pair display* on the projector PC and *Pair scanner* on the phone.
3. Press **Test sound** on the display and check that the scanner badge is green.
4. Confirm both device badges are connected, then press **Start game**.
5. Run the **card check** on the scanner phone with all 10 cards at the real seating distance ([CARDS §6](CARDS.md)); anything not green is fixed before the class starts.

Whoever looks after the deployment, the day before: run the smoke test (§9) and check that nothing is scheduled to deploy
during lesson hours (§6.1).

## 8. Trying the cards on an iPhone before the game is deployed

An iPhone opens its camera **only on an https page**, and the game is not deployed until you deploy it. The **Scanner Lab** (the
card scanner with a distance test, no server, no sign-in) exists for exactly this, and can be reached three ways:

| Way | How | Notes |
| --- | --- | --- |
| **GitHub Pages** (easiest, free for a public repository) | 1. In the repository: *Settings → Pages → Build and deployment → Source: **GitHub Actions***. 2. *Actions → Scanner Lab (GitHub Pages) → Run workflow* (branch `main`). 3. Open the address the run shows (`https://<owner>.github.io/<repository>/`) on the iPhone, in **Safari**. | The page is public and contains no game data or secrets — it is the scanner only. **The workflow has been written and its output tried in Chromium from a sub-path, but it has not run on GitHub yet**; if the run fails, send the log. |
| **The deployed site** | open `/lab` on the Vercel address | the same page inside the game's web app |
| **An https tunnel to your computer** | run `npm run dev`, tunnel port 5173 with any https tunnel tool, open `/lab` on the phone | handy for development; the tunnel address changes each time |

Locally, `npm run build:lab -w @reindeer/web` writes the stand-alone page to `apps/web/dist-lab/lab.html` (every asset
path is relative, so it works from any folder; the workflow copies it to `index.html` for Pages). GitHub Pages sends no
Content-Security-Policy, so the optional OpenCV clean-up works there; on the production site it does not
([Security §6](SECURITY.md)). That difference is useful: the Lab can show what the clean-up would add on a real phone before
anyone decides whether to allow it.

## 9. Verifying a deployment

### 9.1 `npm run smoke:remote`

One script, run from anywhere that can reach the two sites — your computer, or *Actions → Smoke test of the deployed game*:

```bash
SMOKE_TEACHER_USERNAME=teacher.ben SMOKE_TEACHER_PASSWORD='…' \
  npm run smoke:remote -- --api https://reindeer-race-api.onrender.com --web https://reindeer-race.vercel.app
```

(`--no-login` runs only the checks that need no account. In GitHub, put the two values in *Settings → Secrets and variables →
Actions* as `SMOKE_TEACHER_USERNAME` and `SMOKE_TEACHER_PASSWORD`; the password is read from the environment, never from the
command line, and is never printed.) Use the account of the person who will teach: what the run proves is that *that*
password works from the web app's origin. It leaves one finished session titled `[smoke test] …` in that teacher's list.

| It checks | …and so catches |
| --- | --- |
| the server answers (up to 90 s: a sleeping free-plan service), speaks this checkout's protocol version, runs on **PostgreSQL** with the write queue `ok`, hides `X-Powered-By`, sends HSTS | the wrong server or release, a server that fell back to the in-memory store, a database that is down |
| CORS: the web app's origin is allowed (REST and Socket.IO), a stranger's is not | `PUBLIC_WEB_ORIGINS` not set to the Vercel address, or set too wide |
| the page's headers (CSP without `unsafe-*`, `frame-ancestors 'none'`, `nosniff`, `X-Frame-Options`, camera allowed for the page itself, HSTS) | a header lost in a Vercel setting; a scanner that cannot open the camera |
| the page was **built for this server**: its policy tag names exactly this game server | a Vercel build made before `VITE_API_URL` was right ("cannot connect" in front of a class) |
| `/teacher`, `/display`, `/scanner`, `/lab` give the app, not a 404 | a missing rewrite, a refresh on a deep link |
| scripts are cached as immutable; the QR reader's `.wasm` is served as `application/wasm` and really is WebAssembly | a card scanner that cannot start on the deployed site |
| a wrong password is refused with 401; then sign in from the web origin, create a session, pair and connect a projector, a phone and the teacher; every device upgrades to **WebSocket** | a login that does not work from the deployed origin; a host that blocks the upgrade |
| three teams answer (10 / 0 / 10 points), a duplicate answer is refused, the three screens agree; a **fourth projector that may only use long-polling** follows the lesson | the whole realtime path, and the school-firewall fallback |
| the teacher ends the session; the list shows it closed | the lesson is saved and the account can do its job |

Timings it prints are measured **from where the script runs**, not from a classroom. Exit code 0 means every step passed; the
JSON report is `ops/artifacts/smoke-remote.json` (an artifact of the workflow run).

The script itself is tested without any deployment: `ops/src/lib/remote-checks.test.ts` runs every check against deliberately
wrong sites and servers (a missing rewrite, a `.wasm` served as a download, a policy tag for another server, a database that is
the in-memory store, a CORS policy open to everyone, …), and `smoke:prod`'s *remote* scenario builds the web app for a
production-mode server and serves it with `vercel.json`'s own headers and rewrite
(`ops/src/lib/static-site.ts` reads the file, so a change to it changes what the test sees).

### 9.2 What each tool proves

| Tool | Runs | Proves |
| --- | --- | --- |
| `npm run check` | everywhere, no browser | types, lint, 2,462 unit/component/database tests in 165 files (on PGlite, and on PostgreSQL 16 in CI) |
| `npm run smoke:prod` | the built server + PostgreSQL | the deployment behaviours of §6, the pre-deploy migration, TLS/pooler modes, whole-lesson correctness against the database, the deployed-site checks against a production web build |
| `npm run e2e` | real Chromium (WebGL, fake camera) | the web app under the production headers: all three screens, the card scanner, the whole lesson, the 3D scenes, the films, the sound, reconnection, WebSocket-blocking networks, the CSP lock-down |
| `npm run load` | the built server + PostgreSQL | capacity, latency, memory and the reconnect storm on one machine |
| `npm run smoke:remote` | **the real deployment** | that the pieces are connected the way this document says |

### 9.3 What no script here can prove (the owner's list)

* **A real iPhone reading a printed card** ([CARDS §8](CARDS.md); the Scanner Lab on GitHub Pages is the way to start).
* **The real projector computer**: its browser, its graphics, its frame rate with the 3D scenes; whether the sound is audible
  and sounds right ([PHASE5_REPORT](PHASE5_REPORT.md): nobody has listened to it).
* **The school's Wi-Fi and firewall**, and the latency from that room to Singapore.
* **Supabase, Render and Vercel themselves**: the Supavisor pooler's behaviour with this server's connection settings (the
  `statement_timeout` is set per connection after connecting, which a strict PgBouncer-style stand-in accepted, but Supavisor
  itself has not been tried), Render's pre-deploy command and rolling deploy, Vercel's build with `VITE_API_URL`.
* **Real quiz content**: the repository is public and holds only samples ([SECURITY §7](SECURITY.md), risk R11).
* **Thai wording** of the cinematic captions, which the author wrote and no Thai teacher has read.

## 10. When something goes wrong (runbook)

| What you see | Most likely | Do |
| --- | --- | --- |
| The landing page says the game server is offline / `smoke:remote` cannot reach it | the Render service is asleep (free plan), deploying, or crashed | wait up to a minute; Render → *Logs*: a refused configuration prints every problem and exits — fix the variable it names |
| `/api/ready` is 503, or the dashboard says **persistence: degraded** | the database is unreachable (Supabase paused, a wrong `DATABASE_URL`, the pooler down) | the lesson **keeps running in memory** and everything is written when the database returns (the queue keeps trying with backoff); do not restart the server while degraded — the memory may hold the only copy. Restore the database; the badge turns green by itself |
| Everyone is signed out | `JWT_SECRET` changed, or the teacher token (12 h) expired | sign in again; re-pair the projector and the phone (each pairing code lasts 5 minutes) |
| A page loads but says it cannot connect | `VITE_API_URL` pointed at the wrong server when the web app was built, or `PUBLIC_WEB_ORIGINS` lacks the page's origin | `smoke:remote` names which; fix the variable and redeploy the one that changed |
| Camera does not start on the phone | not Safari/Chrome itself (an in-app browser), permission denied, or the `.wasm` is not served as `application/wasm` | open the link in Safari; `smoke:remote` checks the `.wasm` |
| After a deploy the lesson looks a step behind | someone deployed mid-lesson, or a second server shares the database (§6.1) | stop the extra server; reconnect every device (*Disconnect all devices* on the dashboard, then pair again) so they load the lesson fresh |
| A `dropped an answer change` line at level `error` in the logs | two instances overlapped on a deploy and one answer was written by both | harmless by itself (the unique index protected the data); it is the signature of rule 1 or 2 of §6.1 being broken — look for what else was running |
| You need to go back | a bad deploy | Vercel *Instant Rollback* / Render *Rollback* (§4); a migration is never rolled back, which is why it must work with the old version |

## 11. A natural voice for the vocabulary (Azure Speech)

By default the display reads the English words of the emoji questions, and the question and answers of the boss questions (of both games), with **the browser's own voice**: it
differs from computer to computer, can be quiet, and does not sound natural. The game can instead play **recorded neural-voice
MP3 files** — the same voice, at the same loudness, on every computer — and it does so automatically once the files exist.

How it works ([`recorded-speech.ts`](../apps/web/src/features/audio/recorded-speech.ts)): for each word the page looks it up in
`/speech/manifest.json`; a word with a file is played from the file at the volume the teacher set; a word without one (or a file
that cannot be played) is read by the browser's voice, exactly as before. With no `speech/` folder at all nothing changes.

**Make the files once** (and again whenever the words of an emoji or boss question file change, of either game:
`content/questions/` and `content/new-year/questions/`; existing files are reused, so only new words are paid for):

1. Create a free **Speech** resource in the Azure portal (region `southeastasia`; the free tier gives 0.5 million characters a
   month — the 94 texts of both games are about 990 characters). Copy one of its two **Keys**. Never paste the key into a chat or commit it.
2. GitHub → *Settings → Secrets and variables → Actions → New repository secret*: `AZURE_SPEECH_KEY` (the key) and
   `AZURE_SPEECH_REGION` (`southeastasia`).
3. *Actions → "Build the vocabulary voice (Azure Speech)" → Run workflow.* It makes the MP3 files, brings them to the same
   loudness with `ffmpeg`, and commits them to `main` under `apps/web/public/speech/`; Vercel then publishes them.
   (Or on your own computer: `AZURE_SPEECH_KEY=… AZURE_SPEECH_REGION=… npm run speech:build`; `-- --dry` lists the words,
   `-- --voices` lists the voices your key can use.)

The files are brought to a loud level (−12 LUFS) and the page plays the voice louder than the master volume says (the voice is at full volume at the default setting, and the music is turned well down under it), because a spoken word is thin in a classroom next to music and effects. A recorded word is also amplified 2x (+6 dB) through Web Audio behind a limiter (`RECORDED_VOICE_GAIN` in `recorded-speech.ts`), since an audio element cannot go past full volume; the browser's own voice cannot be amplified and stays at full volume. The voice is `en-GB-MaisieNeural` (a British child's voice) at −25 % speed; change it with the environment variables
`AZURE_VOICE`, `AZURE_RATE` and `AZURE_PITCH`. **Not verified:** this pipeline has never been run against Azure (no key was
available when it was written), and nobody has listened to the result; listen to it on the projector computer's speakers.
The workflow pushes straight to `main`; if `main` is protected, run the script locally and open a pull request instead.
