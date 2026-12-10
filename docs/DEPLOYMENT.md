# Cloud deployment architecture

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
| `PUBLIC_WEB_ORIGINS` | yes | `https://reindeer-race.vercel.app` (comma-separated; used for CORS + Socket.IO CORS; no wildcards) |
| `JWT_SECRET` | yes | ≥ 32 random chars (`openssl rand -base64 48`) |
| `DATABASE_URL` | yes in prod | Supabase **session-mode pooler** string (port 5432) — IPv4 compatible |
| `DATABASE_SSL` | no | `require` (default for non-local hosts) or `verify` (+ `DATABASE_SSL_CA` PEM from the Supabase dashboard) or `disable` (local) |
| `BOOTSTRAP_TEACHER_USERNAME` | first boot | e.g. `teacher.ben` |
| `BOOTSTRAP_TEACHER_PASSWORD_HASH` | first boot | output of `npm run teacher:hash -w @reindeer/server` |
| `BOOTSTRAP_TEACHER_NAME` | no | display name |
| `TRUST_PROXY` | no | `1` on Render (default `1` in production) |
| `LOG_LEVEL` | no | `info` |
| `ALLOW_MEMORY_STORE` | no | `true` only for throw-away demos; the server refuses to boot in production without `DATABASE_URL` otherwise |

### Frontend (`apps/web`) — Vercel

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_API_URL` | yes | `https://<service>.onrender.com` — baked in at build time |

No Supabase variables exist in the frontend by design.

## 3. First-time setup (checklist)

1. **Supabase** — create a project in *Southeast Asia (Singapore)*. Copy the **Session pooler** connection string.
   Apply the schema: `DATABASE_URL=… npm run db:migrate -w @reindeer/server` (or paste the SQL files from
   `supabase/migrations` into the SQL editor in order, or `supabase db push`).
2. **Render** — *New → Blueprint* pointing at this repo (`render.yaml`), region Singapore, plan **Starter** for lesson days.
   Fill the `sync: false` secrets (`JWT_SECRET`, `DATABASE_URL`, `PUBLIC_WEB_ORIGINS`, teacher bootstrap variables).
   Health check path: `/api/health`.
3. **Vercel** — import the repo, *Root Directory* `apps/web` (framework: Vite). Set `VITE_API_URL`. `vercel.json`
   provides the SPA rewrite and security headers.
4. Put the final Vercel URL into Render's `PUBLIC_WEB_ORIGINS` and redeploy the server.
5. **Smoke test:** open `/api/ready` (expects `store: "postgres"`), sign in at `/teacher`, create a session, pair a
   display and the phone scanner, press *Start game*.

## 4. CI/CD

* GitHub Actions (`.github/workflows/ci.yml`) on every push/PR: install (`npm ci`) → typecheck → lint → unit+integration
  tests (incl. PostgreSQL service container) → build → `npm audit --omit=dev --audit-level=high` → Playwright e2e.
* Vercel and Render deploy automatically from `main`; Vercel also builds a preview per PR.
* Migrations are **forward-only** and applied explicitly before the code that needs them (a pre-deploy step is automated in
  Phase 6). Rollback = redeploy the previous commit (Vercel instant rollback / Render rollback).

## 5. Operational concerns specific to a classroom

| Concern | Guidance |
| --- | --- |
| **Cold starts** | Render *free* instances sleep after 15 min and take 30–60 s to wake, dropping sockets. Use *Starter* (always on) for lessons, or open the dashboard 5 min early. |
| **Supabase free-tier pausing** | Free projects pause after ~1 week of inactivity. Restore (or upgrade) before the lesson; an external uptime ping on `/api/ready` (which runs `select 1`) keeps it warm. |
| **School networks** | Some filter WebSockets: Socket.IO falls back to long-polling automatically. Ask IT to allow `*.onrender.com` and `*.vercel.app` (or use custom domains). |
| **Autoplay audio** | Browsers block sound until a click; the display has an explicit "Enable sound" gate (AudioManager). |
| **Projector PC** | Needs WebGL 2 (any 2015+ machine). A 2D fallback message is shown if WebGL is unavailable. |
| **Phone camera** | HTTPS is mandatory (Vercel provides it); Phase 2 documents tested iOS/Android browsers. |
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
5. (Phase 2+) run the card self-test with all 10 cards at the real seating distance.
