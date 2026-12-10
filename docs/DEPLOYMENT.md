# Cloud deployment architecture

> **Status (end of Phase 1):** the deployment files exist and were checked — [`render.yaml`](../render.yaml) and
> [`apps/web/vercel.json`](../apps/web/vercel.json) parse, the built server was booted in production mode against a
> scratch PostgreSQL 16 (refuses unsafe config, applies the migrations, passes `/api/ready`), and the end-to-end run serves
> the web build with the real `vercel.json` headers from a *different origin than the API*, exactly like Vercel + Render.
> The CI workflow ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) has run on GitHub and passed all three jobs.
> **No Supabase project, Render service or Vercel project was involved yet** — that is Phase 6
> ([PHASE1_REPORT §6](PHASE1_REPORT.md)).

## 1. Topology

```mermaid
flowchart TB
  subgraph Browser["Classroom devices"]
    D["/display — projector PC"]
    T["/teacher — laptop"]
    S["/scanner — teacher phone"]
  end
  GH[("GitHub<br/>main branch")] -- "push → build" --> V
  GH -- "push → build" --> R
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
  D & T & S -- "HTTPS + WSS" --> R
  R -- "TLS, pg Pool (max 5)" --> P
```

| Component | Host | Why |
| --- | --- | --- |
| Frontend (static SPA) | **Vercel** | free CDN, per-PR preview URLs, instant rollback |
| Game server (HTTP + WebSocket) | **Render** web service (alternatives: Fly.io, Railway) | long-lived WebSockets and in-memory game state need a persistent process — Vercel functions cannot hold sockets |
| Database | **Supabase** PostgreSQL | managed Postgres, backups, SQL editor/advisors; used purely as Postgres |

**Region:** use **Singapore** for Render and Supabase (closest to Thailand; typical RTT 30–70 ms from a Thai school).
The latency budget for a button press → all screens updated is < 300 ms end to end.

## 2. Environment variables

### Game server (`apps/server`) — Render

| Variable | Required | Example / notes |
| --- | --- | --- |
| `NODE_ENV` | yes | `production` |
| `PORT` | auto | Render injects it (default `10000`); local default `8787` |
| `PUBLIC_WEB_ORIGINS` | yes | `https://reindeer-race.vercel.app` — comma-separated *bare origins* (scheme + host, no path; used for CORS and Socket.IO CORS). Wildcards are refused at boot, so a Vercel **preview** URL works only if it is listed |
| `JWT_SECRET` | yes | ≥ 32 characters. `render.yaml` uses `generateValue: true`, so Render creates and keeps one; to make your own: `openssl rand -base64 48`. Changing it signs everyone out and invalidates every device token |
| `DATABASE_URL` | yes in prod | Supabase **session-mode pooler** string (port 5432) — IPv4 compatible |
| `DATABASE_SSL` | no | `require` (default for non-local hosts) or `verify` (+ `DATABASE_SSL_CA`, the PEM from the Supabase dashboard) or `disable` (default for localhost) |
| `BOOTSTRAP_TEACHER_USERNAME` | first boot | e.g. `teacher.ben`; lower-cased. Must be set together with the hash, otherwise the server refuses to boot |
| `BOOTSTRAP_TEACHER_PASSWORD_HASH` | first boot | output of `npm run teacher:hash -w @reindeer/server` (hidden prompt, 10+ character password, prints `scrypt$…`); the account is created only if the username does not exist yet |
| `BOOTSTRAP_TEACHER_NAME` | no | display name |
| `TRUST_PROXY` | no | number of proxy hops; `1` on Render (this is also the default in production) so rate limits see the real client IP |
| `LOG_LEVEL` | no | `info` (`fatal`…`trace`, `silent`) |
| `ALLOW_MEMORY_STORE` | no | `true` only for throw-away demos; otherwise the server refuses to boot in production without `DATABASE_URL` |
| `DATABASE_POOL_MAX` | no | default `5` (1–20); keep it below the pooler's client limit |
| `TEACHER_TOKEN_TTL_SECONDS` · `DEVICE_TOKEN_TTL_SECONDS` | no | default 12 h each (60 s – 7 d) |
| `PAIRING_CODE_TTL_SECONDS` | no | default 300 (30 – 3600) |
| `CONTENT_DIR` · `MIGRATIONS_DIR` | no | found automatically by walking up from the working directory; set them only for unusual layouts |

An invalid or unsafe value (short secret, wildcard origin, missing `DATABASE_URL` in production, half a bootstrap
account…) makes the process exit at start-up with a list of every problem — it never starts half-configured.

### Frontend (`apps/web`) — Vercel

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_API_URL` | yes | `https://<service>.onrender.com` — baked in at build time. If it is missing in a production build the page assumes the API lives on its *own* origin; on Vercel every API call then hits the SPA rewrite and the app reports a "bad response" error instead of loading |

No Supabase variables exist in the frontend by design.

## 3. First-time setup (checklist)

1. **Supabase** — create a project in *Southeast Asia (Singapore)*. Copy the **Session pooler** connection string.
   Apply the schema from your own computer: `DATABASE_URL=… npm run db:migrate` (or paste the two SQL files from
   `supabase/migrations` into the SQL editor in order, or `supabase db push`). The runner is idempotent and records
   what it applied in `supabase_migrations.schema_migrations`.
2. **Render** — *New → Blueprint* pointing at this repo (`render.yaml`: region Singapore, plan **Starter** so the service
   never sleeps during a lesson). `JWT_SECRET` is generated for you. Fill the `sync: false` values: `DATABASE_URL`,
   `PUBLIC_WEB_ORIGINS` (use the Vercel URL once you have it; a placeholder works for the first deploy) and the three
   `BOOTSTRAP_TEACHER_*` values. Health check path: `/api/health`.
3. **Vercel** — import the repo with *Root Directory* `apps/web`. Make sure *Include source files outside of the Root
   Directory in the Build Step* is enabled in the project settings: the build needs `packages/shared`. `vercel.json` supplies the
   install/build commands, the SPA rewrite and the security headers (CSP, HSTS, `Permissions-Policy: camera=(self)` for
   the Phase 2 scanner …). Set `VITE_API_URL` to the Render URL.
4. Put the final Vercel URL into Render's `PUBLIC_WEB_ORIGINS` and redeploy the server.
5. **Smoke test:** `/api/health` answers `{"status":"ok",…}`; `/api/ready` answers 200 with `"store":"postgres"` and
   `"persistence":"ok"` (503 means the database is unreachable); sign in at `/teacher`, create a session, pair a display
   and the phone scanner, press *Start game*. The same sequence is what `npm run e2e` automates locally.

## 4. CI/CD

* GitHub Actions (`.github/workflows/ci.yml`, read-only token, superseded runs cancelled) on every push to `main`,
  every pull request and on demand, as three independent jobs:
  1. **check** — `npm ci` → poppler → typecheck → lint → tests against a **PostgreSQL 16 service container**
     (`TEST_DATABASE_URL`; the `anon`/`authenticated` roles are created first so the Supabase privilege test really
     runs; poppler lets the suite read the real print PDFs back) → build;
  2. **audit** — `npm run audit:prod` (production dependencies, high and above);
  3. **e2e** — installs poppler and Chromium and runs `npm run e2e` with `E2E_REQUIRE_WEBGL=1` (the 3D scene must reach
     the real WebGL state, not the fallback); the phone's camera is a video of a printed card; the screenshots are
     uploaded as an artifact.
* A fourth workflow, `scanner-lab-pages.yml`, is **manual** (`workflow_dispatch`): it publishes the stand-alone Scanner Lab
  to GitHub Pages (§8). It is not part of CI and the game does not depend on it.
* Vercel and Render deploy automatically from `main`; Vercel also builds a preview per PR (add its URL to
  `PUBLIC_WEB_ORIGINS` if you want to test a preview against the live API).
* Migrations are **forward-only** and applied explicitly before the code that needs them. In Phase 1 that is the manual
  step above; `render.yaml` carries a commented `preDeployCommand: node apps/server/dist/migrate.js` that Phase 6
  switches on. Rollback = redeploy the previous commit (Vercel instant rollback / Render rollback).

## 5. Operational concerns specific to a classroom

| Concern | Guidance |
| --- | --- |
| **Cold starts** | Render *free* instances sleep after 15 min and take 30–60 s to wake, dropping sockets. Use *Starter* (always on) for lessons, or open the dashboard 5 min early. |
| **Supabase free-tier pausing** | Free projects pause after ~1 week of inactivity. Restore (or upgrade) before the lesson; an external uptime ping on `/api/ready` (which runs `select 1`) keeps it warm. |
| **School networks** | Some filter WebSockets: Socket.IO falls back to long-polling automatically. Ask IT to allow `*.onrender.com` and `*.vercel.app` (or use custom domains). |
| **Autoplay audio** | Browsers block sound until a click; the display has an explicit "Enable sound" gate (AudioManager). |
| **Projector PC** | Needs WebGL 2 (any 2015+ machine). If WebGL is unavailable or the scene crashes, the display shows an explanatory fallback panel and the HUD (phase, teams, boss HP) keeps working. |
| **Phone camera** | HTTPS is mandatory (Vercel provides it) and the page's `Permissions-Policy` allows `camera=(self)`. Use **Safari** (or Chrome) itself: an in-app browser (a chat or social app's built-in viewer) cannot open the camera. The static host must serve `.wasm` as `application/wasm` (Vercel and GitHub Pages do). The tested browsers are listed in [PHASE2_REPORT](PHASE2_REPORT.md); an iPhone has **not** been tested yet. |
| **Clock/DST** | No client-side time logic; the server provides `serverTime`. |
| **Backups** | Supabase daily backups (paid tiers) or `pg_dump` before term; sessions are small (a few hundred rows). |

## 6. Why a single game-server instance

Game state is held in memory and broadcast to ≈ 13 sockets per class. One instance removes the need for sticky sessions, a
shared pub/sub and distributed locking, and keeps behaviour deterministic. The cost is that a deploy or crash disconnects
everyone for a few seconds; recovery is automatic (rehydrate + resync). If concurrency ever demands more instances the path
is: Socket.IO Redis adapter + sticky sessions + moving the engine's session map behind a per-session lock/lease in Redis
or Postgres advisory locks. That is explicitly **out of scope** for the classroom product.

## 7. Pre-lesson checklist (teacher)

1. Open `/teacher` 10 minutes early (wakes the server) and sign in.
2. Create a session; open *Pair display* on the projector PC and *Pair scanner* on the phone.
3. Press **Test sound** on the display and check that the scanner badge is green.
4. Confirm both device badges are connected, then press **Start game**.
5. Run the **card check** on the scanner phone with all 10 cards at the real seating distance ([CARDS §6](CARDS.md)); anything not green is fixed before the class starts.

## 8. Trying the cards on an iPhone before the game is deployed

An iPhone opens its camera **only on an https page**, and the game is not deployed until Phase 6. The **Scanner Lab** (the
card scanner with a distance test, no server, no sign-in) exists for exactly this, and can be reached three ways:

| Way | How | Notes |
| --- | --- | --- |
| **GitHub Pages** (easiest, free for a public repository) | 1. In the repository: *Settings → Pages → Build and deployment → Source: **GitHub Actions***. 2. *Actions → Scanner Lab (GitHub Pages) → Run workflow* (branch `main`). 3. Open the address the run shows (`https://<owner>.github.io/<repository>/`) on the iPhone, in **Safari**. | The page is public and contains no game data or secrets — it is the scanner only. **The workflow has been written and its output tried in Chromium from a sub-path, but it has not run on GitHub yet**; if the run fails, send the log. |
| **The deployed site** (from Phase 6) | open `/lab` on the Vercel address | the same page inside the game's web app |
| **An https tunnel to your computer** | run `npm run dev`, tunnel port 5173 with any https tunnel tool, open `/lab` on the phone | handy for development; the tunnel address changes each time |

Locally, `npm run build:lab -w @reindeer/web` writes the stand-alone page to `apps/web/dist-lab/lab.html` (every asset
path is relative, so it works from any folder; the workflow copies it to `index.html` for Pages). GitHub Pages sends no
Content-Security-Policy, so the optional OpenCV clean-up works there; on the production site it does not
([Security §6](SECURITY.md)). That difference is useful: the Lab can show what the clean-up would add on a real phone before
anyone decides whether to allow it.
