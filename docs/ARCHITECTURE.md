# Architecture

> Status: **Phase 1 design — implemented and tested** (see [PHASE1_REPORT.md](PHASE1_REPORT.md)).
> Companion documents: [GDD](GDD.md) · [Database](DATABASE.md) · [Realtime protocol](REALTIME_PROTOCOL.md) ·
> [State machine](STATE_MACHINE.md) · [Security](SECURITY.md) · [Deployment](DEPLOYMENT.md) ·
> [Risks & testing](RISKS_AND_TESTING.md)

## 1. Confirmed project decisions (frozen)

These come from the project brief and must not be changed without an explicit decision from the project owner.

| Area | Decision |
| --- | --- |
| Visual style | Full 3D cartoon |
| Scanner | **One** mobile phone, operated by the teacher |
| QR cards | **10** unique team cards (exactly 1 per team) |
| Answering | Rotate the QR card to select **A / B / C / D** |
| Boss battle | **Shared** Boss HP (100). All 10 teams hit the same boss; every team keeps its own score |
| Network | Cloud-based web application |
| Main screen | Computer / projector (`/display`) |
| Mobile screen | Teacher's QR scanner (`/scanner`) |
| Teacher dashboard | Separate control interface (`/teacher`) |
| Teams | Exactly 10. One answer per team per question. Server validates every answer |
| Scoring | Correct = 10 pts, incorrect = 0, no answer = 0. Boss: +10 damage per correct team answer |
| Reopen | The teacher can reopen an answer if necessary |

## 2. System context

```mermaid
flowchart LR
  subgraph Classroom
    P["Projector PC<br/>/display<br/>(React + R3F + Howler)"]
    T["Teacher laptop<br/>/teacher<br/>(dashboard)"]
    S["Teacher phone<br/>/scanner<br/>(camera + QR)"]
  end
  subgraph Cloud
    V["Vercel<br/>static SPA + CDN"]
    R["Render (Singapore)<br/>Node 22 · Express 5 · Socket.IO<br/>authoritative game server"]
    D[("Supabase PostgreSQL<br/>(Singapore)")]
  end
  P & T & S -- "HTTPS (load app)" --> V
  P & T & S -- "WSS + HTTPS (game traffic)" --> R
  R -- "TLS, pooled connection" --> D
```

* The **server is the only authority** for game state. Clients are views plus command senders.
* The browser never talks to Supabase directly. The database is reachable only from the game server
  (service-side connection string); Row Level Security is enabled with no public policies as defence in depth.
* There is exactly **one live game-server instance** (state lives in memory and is persisted to Postgres).
  This is a deliberate trade-off for a 10-team classroom; see [Deployment §6](DEPLOYMENT.md) for the scale-out path.

## 3. Final project folder structure

```text
christmasgames26/
├─ CLAUDE.md                     # frozen decisions, working rules, PR/merge workflow (read first)
├─ README.md                     # quick start
├─ package.json                  # npm workspaces + root scripts
├─ tsconfig.base.json            # strict TypeScript settings shared by all packages
├─ eslint.config.js · .prettierrc.json · .nvmrc · .editorconfig
├─ render.yaml                   # Render blueprint (game server)
├─ .github/workflows/ci.yml      # typecheck · lint · unit/integration · build (+ e2e job)
│
├─ docs/                         # GDD + technical documentation (maintained with the code)
│
├─ content/                      # structured game data (NEVER hard-coded in components)
│  ├─ teams.json                 # the 10 teams: name, colour, badge, QR card code
│  └─ questions/
│     ├─ emoji-challenge.json    # Activity 1 — 10 questions
│     ├─ picture-quiz.json       # Activity 2 — 10 Thai questions, 4 image choices
│     └─ boss-battle.json        # Activity 3 — 5 questions
│
├─ supabase/
│  └─ migrations/                # ordered SQL migrations (Supabase-CLI compatible)
│
├─ packages/
│  └─ shared/                    # @reindeer/shared — the contract between client and server
│     └─ src/
│        ├─ constants.ts         # TEAM_COUNT, points, boss HP, option keys …
│        ├─ errors.ts            # ErrorCode + Ack<T> result types
│        ├─ domain/              # Phase, QuestionStatus, Team, session views (what clients receive)
│        ├─ content/             # zod schemas for teams + questions files
│        └─ protocol/            # socket event maps, teacher commands, REST payload schemas
│
├─ apps/
│  ├─ server/                    # @reindeer/server — authoritative backend (Node 22, ESM)
│  │  └─ src/
│  │     ├─ index.ts             # bootstrap + graceful shutdown
│  │     ├─ app.ts               # Express app factory (helmet, CORS, rate limits, routes)
│  │     ├─ config/              # zod-validated environment
│  │     ├─ logging/             # pino logger (redacts secrets)
│  │     ├─ auth/                # password hashing (scrypt), JWT, pairing codes, middleware
│  │     ├─ db/                  # Db interface, pg adapter, migration runner,
│  │     │                       #   repositories/ (postgres + in-memory implementations)
│  │     ├─ content/             # content loader + validation (files → typed objects)
│  │     ├─ game/                # ── domain modules ──
│  │     │   ├─ machine.ts       #    pure state machine (transitions + guards)
│  │     │   ├─ engine.ts        #    GameEngine: one live session, dispatch(command)
│  │     │   ├─ session-manager.ts  # Game Session Manager (registry, rehydrate, persistence wiring)
│  │     │   ├─ team-manager.ts  #    Team Manager
│  │     │   ├─ question-manager.ts # Question Manager (server-only answer keys)
│  │     │   ├─ views.ts         #    role-specific projections (no secret leakage)
│  │     │   └─ persistence-queue.ts # coalescing write-behind queue with retry
│  │     ├─ realtime/            # Socket.IO: namespaces, auth middleware, rate limit, presence
│  │     └─ routes/              # REST: health, auth, sessions, pairing
│  │
│  └─ web/                       # @reindeer/web — one SPA, three role entry points
│     └─ src/
│        ├─ main.tsx · App.tsx · index.css
│        ├─ lib/                 # api client, token storage, typed socket client + store
│        ├─ components/          # shared UI atoms (ConnectionBadge, CodeInput, TeamChip …)
│        └─ features/
│           ├─ landing/          # role chooser
│           ├─ teacher/          # login, sessions list, control panel          (Teacher Dashboard)
│           ├─ display/          # pairing gate, HUD, pause overlay             (Main Game Screen)
│           ├─ scanner/          # pairing, status shell (camera: Phase 2)      (Mobile QR Scanner)
│           ├─ audio/            # AudioManager (Howler.js)
│           └─ scene3d/          # SceneManager (React Three Fiber)
│
└─ e2e/                          # Playwright smoke tests (3 real browser contexts)
```

### Where each required module lives

| Required module | Location | Delivered in |
| --- | --- | --- |
| Main Game Screen | `apps/web/src/features/display` | shell P1 · 3D race/boss P4 · cinematics P5 |
| Mobile QR Scanner | `apps/web/src/features/scanner` | pairing/status shell **P1** · camera + OpenCV.js **P2** |
| Teacher Dashboard | `apps/web/src/features/teacher` | **P1** (flow control); answer tools P3 |
| Game Session Manager | `apps/server/src/game/session-manager.ts` (+ `engine.ts`, `machine.ts`) | **P1** |
| Team Manager | `apps/server/src/game/team-manager.ts` | **P1** |
| Question Manager | `apps/server/src/game/question-manager.ts` (+ `content/`) | content loading/validation/projections **P1** · answer checking **P3** |
| Score Manager | `apps/server/src/game/score-manager.ts` | **P3** |
| Race Manager | `apps/server/src/game/race-manager.ts` | **P4** |
| Boss Manager | `apps/server/src/game/boss-manager.ts` | **P4** |
| Audio Manager | `apps/web/src/features/audio` | engine + unlock + test tone **P1** · assets **P5** |
| 3D Scene Manager | `apps/web/src/features/scene3d` | scene registry + stack-verification scene **P1** · real scenes **P4/P5** |

Score/Race/Boss managers are **not** created in Phase 1: their logic depends on answer processing (Phase 3) and the
race/boss presentation (Phase 4). Phase 1 only reserves the state they will own (`teams[].score`, `boss.hp`) so that the
persisted snapshot format does not change later.

## 4. Layering rules

1. **`packages/shared` is a contract, not a library of behaviour.** It contains types, zod schemas and constants.
   It has no I/O and no game logic.
2. **Game logic exists only on the server** (`apps/server/src/game`). The web app never decides whether a transition,
   answer or score is valid. The teacher dashboard receives `allowedCommands` and `nextStep` *from the server* and renders
   them; it does not re-implement the state machine.
3. **Frontend and backend never import each other.** They share only `@reindeer/shared`.
4. **Layer direction on the server:** `routes/realtime` → `game` (managers/engine) → `db/repositories` (interfaces).
   Postgres vs in-memory is selected once at start-up; the game layer cannot tell the difference.
5. **Content is data.** Questions and teams are validated JSON (see `content/`), loaded by `content/loader.ts`, and
   snapshotted into the database per session. Components never contain quiz text.
6. **Projections protect secrets.** Every outbound payload is produced by `game/views.ts`. Answer keys are only ever
   included in a view after the server has revealed them.

## 5. Runtime data flow

### 5.1 Teacher advances the game (implemented in Phase 1)

```mermaid
sequenceDiagram
  autonumber
  participant T as Teacher UI
  participant N as /teacher namespace
  participant E as GameEngine
  participant Q as PersistenceQueue
  participant DB as Postgres
  participant D as Display + Scanner
  T->>N: teacher:command {type:"advance", expectedVersion:7}
  N->>N: rate-limit · zod validate · role check
  N->>E: dispatch(command, actor)
  E->>E: machine.reduce() — guards, version 7→8
  E-->>N: {ok, events[]}
  N-->>T: ack {ok:true, version:8}
  N-->>D: state:sync {version:8, view} (role-specific projection)
  N-->>T: state:sync {version:8, view}
  E->>Q: enqueue snapshot (coalesced)
  Q->>DB: UPDATE game_sessions … ; INSERT game_events …
  Note over Q,DB: failures are retried with backoff;<br/>the dashboard shows "persistence degraded"
```

### 5.2 Scanner submits an answer (designed now, built in Phases 2–3)

`scan:submit` → server resolves the card code to a team → checks phase/question/team guards → rejects duplicates →
compares with the **server-held** key → updates score (and boss HP in the boss battle) → acknowledges the scanner and
broadcasts a *spoiler-free* view (the display learns "team 3 answered", not whether it was right, until reveal).

### 5.3 Reconnection

Every (re)connect is followed by a full `state:sync` snapshot. Snapshots are small (10 teams + flow state), so the
protocol is *snapshot-per-change* rather than patch-based; there is nothing to replay and no way to drift.
Details in [REALTIME_PROTOCOL §6](REALTIME_PROTOCOL.md).

## 6. Technology baseline (versions resolved on 2026-12-10)

| Layer | Package | Version line | Notes |
| --- | --- | --- | --- |
| Runtime | Node.js | 22 LTS (≥ 22.22) | required by React Router 8 / Vite 8 |
| Language | TypeScript | **6.0.x** | TS 7 (native) is `latest` but `typescript-eslint` supports `<6.1`; revisit when it catches up |
| Frontend | React / Vite / Tailwind CSS | 19.3 / 8.4 / 4.3 | `@tailwindcss/vite` plugin, no PostCSS config |
| 3D & audio & motion | three / @react-three/fiber / gsap / howler | 0.187 / 9.8 / 3.15 / 2.2 | |
| Routing | react-router | 8.5 | SPA mode (Vercel rewrites) |
| Backend | Express / Socket.IO | 5.3 / 4.8 | typed namespaces |
| Validation | zod | 4.6 | same schemas on both sides |
| Auth | jose (JWT, HS256) · `node:crypto` scrypt | 6.3 | no native add-ons |
| DB access | pg | 8.23 | PGlite (WASM Postgres) used in tests as well |
| Logging | pino | 10 | redacts `authorization`, `password`, `token` |
| Tests | vitest 5 · supertest · Testing Library · Playwright 1.63 | | |
| Bundling (server) | esbuild | 0.28 | single-file ESM output, `@reindeer/shared` inlined |

QR detection libraries (OpenCV.js, jsQR/zxing) are deliberately **not** installed in Phase 1.

## 7. Conventions

* **Strict TypeScript** everywhere (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`); no `any` in
  application code (enforced by ESLint).
* **Errors:** server functions return typed results for *expected* failures (`{ok:false, error:{code,message}}`);
  exceptions are reserved for programmer errors. Every socket command has an acknowledgement.
* **Time and ids are injected** (`Clock`, `IdGenerator`) so that managers are deterministic under test.
* **Logging:** structured JSON (pino) with `sessionId`, `role`, `socketId`; never log tokens, passwords or card payloads.
* **Config:** all environment access goes through `config/env.ts`; the process exits at start-up on invalid config.
* **Commits:** small, scoped, conventional-style messages; docs are updated in the same PR as the behaviour they describe.

## 8. Commands

```bash
npm install                 # install all workspaces
npm run dev                 # server (8787) + web (5173) with hot reload
npm run typecheck           # tsc --noEmit in every workspace
npm run lint                # ESLint + Prettier check
npm test                    # unit + integration tests (all workspaces)
npm run build               # shared → server (esbuild) → web (vite)
npm run db:migrate -w @reindeer/server   # apply supabase/migrations to DATABASE_URL
npm run e2e                 # Playwright smoke test against a production build
```

## 9. Known Phase 1 limitations (documented on purpose)

* **3D**: the display renders a *procedural stack-verification scene* (toon-shaded primitives: snow, gift box). It exists
  only to prove React Three Fiber, the toon pipeline and the WebGL fallback. **It is not the game's art.** Real modelled
  assets, rigs and cinematics are Phase 5; the race/boss scenes are Phase 4.
* **Audio**: no game audio exists yet. The AudioManager ships a synthesized test tone so classroom speakers can be
  checked; recorded pronunciation clips arrive in Phase 5.
* **Scanner**: the page pairs, connects and shows live status, but has **no camera / QR / orientation code**. There is
  no mock orientation detector anywhere in the codebase (project rule).
* **Questions**: the files in `content/questions/` are *sample content* with the correct structure and counts so the
  pipeline can be validated. They must be reviewed/replaced by the teacher before real use (and see
  [SECURITY §7](SECURITY.md) about answer keys in a public repository).
