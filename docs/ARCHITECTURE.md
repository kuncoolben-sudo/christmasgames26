# Architecture

> Status: **Phase 1 (foundation) and Phase 2 (QR cards and the card reader) are implemented and tested** — Phase 2's
> real-iPhone acceptance is still to be done by the owner. See [PHASE1_REPORT.md](PHASE1_REPORT.md) and
> [PHASE2_REPORT.md](PHASE2_REPORT.md).
> Companion documents: [GDD](GDD.md) · [Database](DATABASE.md) · [Realtime protocol](REALTIME_PROTOCOL.md) ·
> [State machine](STATE_MACHINE.md) · [Security](SECURITY.md) · [Deployment](DEPLOYMENT.md) ·
> [Risks & testing](RISKS_AND_TESTING.md) · [Design system](DESIGN_SYSTEM.md) · [Answer cards](CARDS.md)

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
├─ .github/workflows/
│  ├─ ci.yml                     #   jobs: check (typecheck · lint · tests on PostgreSQL · build) · audit · e2e
│  └─ scanner-lab-pages.yml      #   manual: publishes the stand-alone Scanner Lab to GitHub Pages (https for an iPhone)
│
├─ docs/                         # GDD + technical documentation (maintained with the code)
│  ├─ PHASE1_REPORT.md           #   what was built, the evidence, the limitations
│  ├─ CARDS.md · PHASE2_REPORT.md #   the answer cards (print, assemble, use, test) · Phase 2 evidence
│  ├─ PHASE3_REPORT.md           #   the quizzes, answers and scoring: what was built, the evidence, the limitations
│  ├─ PHASE4_REPORT.md           #   the 3D race, the boss battle and the podium: what was built, the evidence, the limitations
│  ├─ PHASE5_REPORT.md           #   the opening and ending films, the sound pack, the upgraded models: what was built, the evidence, the limitations
│  ├─ DESIGN_SYSTEM.md           #   "Christmas clay" tokens, components, motion, accessibility
│  └─ screenshots/               #   real screenshots taken by the e2e run
│
├─ content/                      # structured game data (NEVER hard-coded in components)
│  ├─ teams.json                 # game 1 (Christmas): the 10 teams: name, colour, badge, QR card code
│  ├─ questions/
│  │  ├─ emoji-challenge.json    # Activity 1 — 10 questions
│  │  ├─ picture-quiz.json       # Activity 2 — 10 Thai questions, 4 image choices
│  │  └─ boss-battle.json        # Activity 3 — 5 questions
│  └─ new-year/                  # game 2 (New Year, docs/GDD_NEW_YEAR.md): the same files, 12 / 12 / 8 questions,
│     ├─ teams.json              #   the same cards and colours under New Year team names
│     └─ questions/…
│
├─ supabase/
│  └─ migrations/                # ordered SQL migrations (Supabase-CLI compatible)
│
├─ print/                        # the ten team cards as print-ready PDFs (4 × A4 each) + previews (generated, committed)
│
├─ scripts/
│  └─ make-sample-images.mjs     # `npm run images:samples` — draws the 40 sample picture-quiz images (emoji font + SVG)
│
├─ packages/
│  └─ shared/                    # @reindeer/shared — the contract between client and server
│     └─ src/
│        ├─ constants.ts         # TEAM_COUNT, points, boss HP, option keys …
│        ├─ errors.ts            # ErrorCode + Ack<T> result types
│        ├─ domain/              # Phase, QuestionStatus, Team, session views (what clients receive)
│        ├─ content/             # zod schemas for teams + questions files
│        └─ protocol/            # socket event maps, teacher commands, REST payload schemas, `scan:check` / `scan:submit`
│                                # (domain/cards.ts: card payload, A/B/C/D ↔ angle, ±25° tolerance)
│  ├─ cards/                     # @reindeer/cards — card artwork: layout (all millimetres), SVG renderer, QR, PDF build
│  ├─ sound/                     # @reindeer/sound — the 30 synthesized cues: registry (data only, the web app imports it),
│  │                             #   synthesis library, compositions; renders apps/web/public/audio/*.ogg|mp3 (committed) and verifies them
│  └─ vision/                    # @reindeer/vision — finds the cards in a camera picture and reads the letter
│     └─ src/                    #   (pure TypeScript; runs in a worker, in Node and in tests)
│        ├─ decoders/            #   zxing-wasm (primary), jsQR (fallback), OpenCV.js clean-up (optional rescue)
│        ├─ pose.ts · markers.ts #   corners → angle → letter · printed-dot check (can only veto)
│        ├─ tracker.ts · hints.ts #  steady-reading vote · plain-words advice
│        └─ testing/             #   synthetic camera, print rasteriser, the benchmark's building blocks
│
├─ apps/
│  ├─ server/                    # @reindeer/server — authoritative backend (Node 22, ESM)
│  │  └─ src/
│  │     ├─ index.ts             # bootstrap + graceful shutdown
│  │     ├─ app.ts               # Express app factory (helmet, CORS, rate limits, routes)
│  │     ├─ config/              # zod-validated environment
│  │     ├─ logging/             # pino logger (redacts secrets)
│  │     ├─ util/                # injected Clock + id generators, repo-path discovery
│  │     ├─ auth/                # password hashing (scrypt), JWT, pairing codes, bootstrap teacher
│  │     ├─ db/                  # Db interface, pg adapter, migration runner,
│  │     │                       #   repositories/ (postgres + in-memory implementations)
│  │     ├─ content/             # content loader + validation (files → typed objects)
│  │     ├─ game/                # ── domain modules ──
│  │     │   ├─ machine.ts       #    pure state machine (transitions + guards; routes the answer commands)
│  │     │   ├─ transition.ts · state.ts # result/rejection helpers · the engine state (teams, answers, boss, reopened)
│  │     │   ├─ answer-manager.ts #   the answer rules: submit, duplicate, window, reopen (pure)
│  │     │   ├─ score-manager.ts #    scores, correct counts, boss HP and the *published* totals — all derived from answers
│  │     │   ├─ card-resolver.ts #    card text → team of the live roster (scan:check and scan:submit)
│  │     │   ├─ engine.ts        #    GameEngine: one live session, dispatch(command), submitAnswer()
│  │     │   ├─ session-manager.ts  # Game Session Manager (registry, rehydrate, persistence wiring)
│  │     │   ├─ snapshot.ts      #    engine state ↔ stored rows; refuses an inconsistent session
│  │     │   ├─ team-manager.ts  #    Team Manager
│  │     │   ├─ question-manager.ts # Question Manager (server-only answer keys, `isCorrect`)
│  │     │   ├─ views.ts         #    role-specific projections (no secret leakage)
│  │     │   └─ persistence-queue.ts # coalescing write-behind queue with retry (snapshot + answer writes + events)
│  │     ├─ realtime/            # Socket.IO: namespaces, handshake auth, packet gate, rate limit, presence
│  │     └─ routes/              # REST: health/ready, auth, sessions, pairing (+ per-route rate limits)
│  │
│  └─ web/                       # @reindeer/web — one SPA, three role entry points
│     ├─ vercel.json             # SPA rewrite + security headers (CSP, HSTS …) — also applied by the e2e server
│     ├─ .env.example            # VITE_API_URL (the only build-time setting)
│     ├─ test/                   # shared test kit: fake socket, fixtures, render helper, jest-dom setup
│     ├─ lab.html · vite.lab.config.ts   # the Scanner Lab as a small stand-alone page (`npm run build:lab`)
│     └─ src/
│        ├─ main.tsx · lab-main.tsx · App.tsx · index.css · fonts.ts
│        ├─ i18n/                # typed message catalogue (`t()`); English now, Thai-ready keys
│        ├─ lib/                 # api client, token storage, config, time/colour/error helpers
│        │  └─ realtime/         #   typed Socket.IO client, reconnection state machine, React hooks
│        ├─ components/          # shared UI atoms (Button, Card, Badge, ConnectionBadge, CodeInput,
│        │                       #   ConfirmDialog, Notice, QrImage, PageShell, AppErrorBoundary …)
│        └─ features/
│           ├─ landing/          # role chooser, 404
│           ├─ teacher/          # login, sessions list, control panel + panel/    (Teacher Dashboard)
│           │                    #   panel/: devices, roster, event feed, and the question panel
│           │                    #   (QuestionPanel · QuestionSummary · AnswerRow · EnterAnswerDialog)
│           ├─ pairing/          # one-time code gate shared by display and scanner
│           ├─ display/          # HUD: phase banner, TeamStrip (10 chips; hidden while a 3D scene carries the
│           │                    #   names), BossMeter, pause overlay, sound control      (Main Game Screen)
│           │                    #   question/: the question on the projector — QuestionStage → Emoji/Picture/Boss
│           │                    #   stage, OptionGrid + tiles, voice buttons, the reveal footer
│           │                    #   soundtrack/: music-plan (phase → music) · moments (what happens on screen → a cue) ·
│           │                    #   moment-scheduler · use-soundtrack (the hook the display calls)
│           ├─ scanner/          # status shell + the camera:                       (Mobile QR Scanner)
│           │                  #   camera/ (getUserMedia, wake lock) · pipeline/ (frame grabber, scan loop) ·
│           │                  #   vision/ (worker + client, OpenCV loader) · overlay, team tiles, card check, hints ·
│           │                  #   use-answer-submission (a steady card → scan:submit) · answer-state · tile-status
│           ├─ lab/              # Scanner Lab: distance test for trying the printed cards on a phone (/lab)
│           ├─ audio/            # AudioManager (Howler.js): unlock on a click, cue-bank (loads all 30 cues when the sound
│           │                    #   is switched on, so no cue waits for a download), music-channel (one music at a time, fades,
│           │                    #   ducking), pronounce (Web Speech)
│           ├─ sounds/           # /sounds — the sound check page: every cue with a play button
│           ├─ cinematics/       # the opening and the ending as DATA and a clock — track (keyframes, easings) · clock (pausable) ·
│           │                    #   script + scripts/ (the two films: shots, captions in English and Thai, sounds) · director
│           │                    #   (fires captions and sounds on time, re-applies the music after a seek) · story-runner ·
│           │                    #   use-story · still (reduced motion) · veil (the dip to black) · StoryCaptions
│           ├─ story/            # /story — the film preview page (play, pause, scrubber, a button per shot, still pictures)
│           └─ scene3d/          # 3D Scene Manager (React Three Fiber) — the projector's pictures:
│                                #   scene-manager.ts (phase → scene, lazy-loaded) · SceneHost (loading / ready / failed,
│                                #   WebGL fallback, error boundary)
│                                #   core/       SceneCanvas (demand frames, adaptive resolution, context loss, no drawing while the
│                                #               canvas has no room — frame-loop.ts) · toon kit (4-band ramp, outlines) · mergeParts
│                                #               (one draw call per model) · SceneProbe (the figures the e2e run checks) · camera
│                                #               fitting · quality policy
│                                #   characters/ reindeer + Grinch (procedural geometry, pure pose maths, team badges)
│                                #   scenery/    mountain & cave, pines, snowfall, lights, the presents, the Christmas tree
│                                #   race/       lanes, track, the herd and its run timeline, the lair, plates, caption
│                                #   boss/       arena, squad, projectiles, damage pops, BattleDirector (plays the published
│                                #               round: the plan is a pure function of the reveal) · battle.ts (the plan)
│                                #   podium/     layout (steps, ties, fans), steps, herd, confetti, ranking + awards (HTML)
│                                #   story/      the two films on their own stage (P5): IntroScene/EndingScene → IntroFilm/EndingFilm →
│                                #               stage/ (StoryStage: ONE film clock for the camera, the light, the veil and every actor;
│                                #               a resting canvas is redrawn when the clock moves) · choreography/ (every actor's
│                                #               position per shot as a pure function of film time, with tests that keep every beat on
│                                #               its sound and every position finite and inside the world) · props/ (pure geometry:
│                                #               sleigh, sack, village, heart, catapult, aurora, sparks) · parts/ (their components)
│
└─ e2e/                          # run-e2e.mjs: builds, boots API + fault-injecting proxy + static web,
                                 #   drives real Chromium contexts (teacher, projector, phone, Scanner Lab); the phone's
                                 #   camera is a video of a printed card, the Lab's a still one (packages/vision/scripts/make-fake-camera.ts)
│
└─ ops/                          # Phase 6: `@reindeer/ops` — drives the BUILT server and the deployed sites; never shipped
   ├─ src/smoke-prod.ts          #   `npm run smoke:prod`: scenarios (refusal · migrate · boot · tls · lesson · restart · db-outage ·
   │                             #   overlap · transport · remote) against the built server and a real PostgreSQL
   ├─ src/smoke-remote.ts        #   `npm run smoke:remote`: the same checks against the real Vercel + Render (also a manual workflow)
   ├─ src/load.ts                #   `npm run load`: whole classes at once, a reconnect storm, memory rounds, reconciled with the database
   └─ src/lib/                   #   classroom clients (REST + Socket.IO devices), process control, a PostgreSQL proxy (latency, silence,
                                 #   a strict pooler), a stand-in for Vercel that reads vercel.json, the remote checks and their tests
```

### Where each required module lives

| Required module | Location | Delivered in |
| --- | --- | --- |
| Main Game Screen | `apps/web/src/features/display` | shell P1 · question screens, answered ticks and reveal **P3** · the 3D race, boss battle and podium around the HUD **P4** · cinematics P5 |
| Mobile QR Scanner | `apps/web/src/features/scanner` (+ `packages/vision`, `packages/cards`, `features/lab`) | pairing/status shell **P1** · camera, card reader, card check, Scanner Lab **P2** (real-iPhone acceptance pending) · sending answers **P3** |
| Teacher Dashboard | `apps/web/src/features/teacher` | flow control **P1** · question panel (key, answers, reopen, manual answer) **P3** |
| Game Session Manager | `apps/server/src/game/session-manager.ts` (+ `engine.ts`, `machine.ts`) | **P1** |
| Team Manager | `apps/server/src/game/team-manager.ts` | **P1** |
| Question Manager | `apps/server/src/game/question-manager.ts` (+ `content/`) | content loading/validation/projections **P1** · answer checking **P3** |
| Answer rules | `apps/server/src/game/answer-manager.ts` | **P3** — submit, duplicate, window, reopen; split out of the Game Session Manager so it can be tested on its own |
| Score Manager | `apps/server/src/game/score-manager.ts` | scores, correct counts, boss HP accounting and the *published* totals **P3** |
| Race Manager | `apps/server/src/game/race-manager.ts` | **P4** — positions per leg (4 units per right answer, track of 100), published only when a race screen opens; competition ranks by published points; the awards. A pure function of the answers: nothing extra is stored |
| Boss Manager | server: HP accounting in `score-manager.ts` (**P3**) · projector: `apps/web/src/features/scene3d/boss` (**P4**) | there is no separate server file on purpose: the shared HP is derived from the same answers as the scores. What Phase 4 added is the *battle*: `BattleDirector` plays the published round (baubles, the meter stepping down, the knock-out) and always arrives at the server's number |
| Audio Manager | `apps/web/src/features/audio` (+ `display/soundtrack`, `packages/sound`) | engine + autoplay unlock + synthesized test jingle **P1** · interim pronunciation with the browser's voice **P3** · the cue bank, one-music-at-a-time channel with fades and ducking, the soundtrack that follows the game and the 30-cue sound pack **P5** (34 cues since game 2's four pieces of music). **Recorded pronunciation clips were not made** |
| 3D Scene Manager | `apps/web/src/features/scene3d` (+ `features/cinematics`) | scene registry + stack-verification scene **P1** · the race, arena and podium scenes **P4** · the opening and ending films (a film clock, two scripts, a stage and its choreography) and the upgraded code-built models **P5** |

The Score and Race managers need nothing but the list of answers: each team's `score` and `correctCount`, the shared
`boss.hp`, the race positions and ranks are all **derived** from it (and rebuilt when a game is restored), so Phase 4 added
screens and one more view field (`race`) without changing the rules or the stored data. Only the *rendering* of a published
result lives on the projector.

## 4. Layering rules

1. **`packages/shared` is a contract, not a library of behaviour.** It contains types, zod schemas and constants.
   It has no I/O and no game logic.
2. **Game logic exists only on the server** (`apps/server/src/game`). The web app never decides whether a transition,
   answer or score is valid. The teacher dashboard receives `allowedCommands` and `nextStep` *from the server* and renders
   them; it does not re-implement the state machine.
3. **Frontend and backend never import each other.** They share only `@reindeer/shared`.
4. **Layer direction on the server:** `routes/realtime` → `game` (managers/engine) → `db/repositories` (interfaces).
   Postgres vs in-memory is selected once at start-up; the game layer cannot tell the difference.
5. **Content is data.** Questions and teams are validated JSON (see `content/`), loaded by `content/loader.ts` — every
   game at start-up, each against its own question counts (`GAME_QUESTION_COUNTS`) — and snapshotted into the database per
   session, with the session's `game`. Components never contain quiz text.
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
  N->>N: event whitelist · rate limit · zod validate (role is fixed by the namespace)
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

### 5.2 The phone reads a card (built in Phase 2)

```text
 camera (back camera, getUserMedia, started by a tap)
   └─► <video playsInline muted>
         └─► frame grabber: the current picture → RGBA pixels (down-scaled when the phone is slow)
               └─► Vision Worker (a Web Worker; one picture in flight at a time, ≈ 10–15 pictures / s)
                     1. zxing-wasm reads the QR symbols (jsQR if WebAssembly is unavailable)
                     2. pose: the symbol's four corners → how far the card is turned (polar decomposition)
                     3. printed-dot check: if the dots disagree with the symbol, veto the card
                     4. (optional, off in production) OpenCV.js clean-up and a second attempt for marginal pictures
               ◄─── detections + refusals + timings
         └─► CardTracker: a card counts once it shows the same letter in ≥ 3 pictures over ≥ 350 ms ("steady")
               ├─► UI: outline and letter badge on the picture, ten team tiles, plain-words hints, card check
               └─► steady card, first time ─► scan:check ─► server resolves the card code against the live roster
                                                          ◄─ team (name, emoji) or UNKNOWN_CARD / INVALID_PAYLOAD
```

Design rules that came out of the measurements ([PHASE2_REPORT.md](PHASE2_REPORT.md)):

* **A refusal is better than a wrong letter.** Every stage can only *remove* a reading (dead zone around the diagonals, dot
  veto, steadiness vote), never invent one. Across all benchmark sweeps the reader never reported a wrong letter.
* **Heavy work is off the main thread.** Decoding runs in a worker so the page stays responsive; if the worker breaks it is
  replaced (twice at most) before the screen says "the card reader stopped".
* **Nothing starts without a tap** and **nothing leaves the phone** but the decoded card text (iOS Safari needs the tap for the
  camera; the privacy statement is shown before it).
* The **server** decides which team a card belongs to; the phone only reports what it saw.

### 5.2b A reading becomes an answer (built in Phase 3)

```mermaid
sequenceDiagram
  autonumber
  participant P as Scanner phone
  participant G as /scanner namespace
  participant E as GameEngine
  participant Q as PersistenceQueue
  participant DB as Postgres
  participant V as Teacher · projector · phone
  P->>P: card holds steady on a letter while answers are open
  P->>G: scan:submit {payload "RR1-T07-Q", option "C", meta}
  G->>G: whitelist · rate limit · zod · card text → team of the live roster
  G->>E: submitAnswer(team, option, meta)
  E->>E: machine: paused? · window open? · duplicate? · judge against the SERVER-held key
  E->>E: store the answer; scores and boss HP are derived from it
  E-->>V: state:sync — one view per role (the projector learns "answered", not "right")
  E->>Q: snapshot + answer insert + audit event (one transaction)
  Q->>DB: UPDATE game_sessions · INSERT answers · INSERT game_events
  G-->>P: ack {ok:true, team, option} — or {ok:false, error, team?, recordedOption?}
```

The same pipeline serves the teacher's *Enter answer*: `manual_answer` reaches the machine through the teacher namespace and
differs only in the answer's `source` (`teacher`).

Design rules behind it ([STATE_MACHINE §2](STATE_MACHINE.md), [REALTIME_PROTOCOL §5](REALTIME_PROTOCOL.md)):

* **The phone reports, the server decides.** The phone sends the card text and a letter. It never sends a team id, and it
  never learns whether the letter was right — a modified phone cannot answer for a card it has not read, and cannot score.
* **One list of answers is the single source of truth.** Scores, correct counts and the boss's HP are *derived* from the active
  answers (`score-manager.ts`). Reopening an answer reverses its points and boss damage simply by removing it, and a stored
  session whose totals disagree with its answers is refused when it is loaded (`snapshot.ts`).
* **The projector sees the published state.** Its scoreboard and boss HP leave out the current question's answers until the
  reveal, and its view of the question has no key until then (`views.ts`); the phone's view has no question at all.
* **Order of effects:** the state broadcast goes out *before* the acknowledgement, so by the time the phone hears "accepted"
  its own `answeredTeamIds` already contains the team.
* **Database writes are idempotent facts** (insert an answer id once, void it once): a retried batch cannot double-count.

On the phone, a card that *becomes* steady while answers are open is sent automatically (`use-answer-submission.ts`); a card
that was already steady when the window opened is not (it may be left over from the last question) and waits for a tap on its
tile. The first answer counts — the tile then reads *Answered*, whatever the card does next.

### 5.3 Reconnection

Every device starts on **long-polling and upgrades to WebSocket** when the network allows it
(`SOCKET_TUNING.transports` in `@reindeer/shared`, used by the web client and the server alike), so a network that refuses or
silently drops the upgrade costs latency, not the game ([REALTIME_PROTOCOL §6](REALTIME_PROTOCOL.md)).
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
| DB access | pg | 8.23 | `@electric-sql/pglite` (WASM Postgres) is a dev-only test backend; the same tests also run on native PostgreSQL 16 when `TEST_DATABASE_URL` is set (always in CI) |
| Logging | pino | 10 | redacts `authorization`, `password`, `token` |
| Fonts | `@fontsource-variable/fredoka` · `@fontsource/mali` | 5.3 | self-hosted (no third-party font CDN, so the CSP stays `font-src 'self'`); Mali carries the Thai glyphs |
| Tests | vitest 5 · supertest · Testing Library · Playwright 1.63 | | the SQL layer runs on real PostgreSQL engines, the realtime layer on real Socket.IO clients, the e2e layer in real Chromium; the in-memory store is a test double kept honest by the shared store-contract suite |
| Bundling (server) | esbuild | 0.28 | single-file ESM output, `@reindeer/shared` inlined |
| Card reading | zxing-wasm · jsQR · `@techstark/opencv-js` | 3.1 · 1.4 · 5.0 | zxing is the primary reader (≈ 5 ms a picture; jsQR ≈ 90 ms and weaker at small sizes and tilt, kept as the fallback). OpenCV.js is a 15 MB lazy chunk, loaded only when the optional clean-up is on, which the production policy does not allow ([Security §6](SECURITY.md)). All three are bundled and served from our own origin. |
| Card artwork | `qrcode` · Playwright (PDF) · poppler (`pdftoppm`, verification only) | 1.5 · 1.63 | dev-time only: `npm run cards:build`, `npm run cards:verify` |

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
npm test                    # unit + integration tests in every workspace (no browser)
npm run check               # typecheck + lint + test — run before every push
npm run build               # server (esbuild) → web (vite)
npm run db:migrate          # apply supabase/migrations to DATABASE_URL
npm run e2e                 # builds both apps, boots them and drives 3 real Chromium contexts
npm run audit:prod          # npm audit for production dependencies (high and above)
npm run smoke:prod          # Phase 6: the BUILT server in production mode + a real PostgreSQL (TEST_DATABASE_URL); ≈ 1.5 min
npm run smoke:remote -- --api <url> --web <url>   # Phase 6: checks a DEPLOYED site (SMOKE_TEACHER_USERNAME/_PASSWORD, or --no-login)
npm run load -- --classes 20      # Phase 6: whole classes at once, reconnect storm, memory (needs TEST_DATABASE_URL)
npm run cards:build         # regenerate print/cards (PDF) and print/previews from content/teams.json (needs Chromium)
npm run cards:verify        # read the real PDFs back like a camera would (needs poppler-utils)
npm run build:lab -w @reindeer/web   # the stand-alone Scanner Lab → apps/web/dist-lab/ (lab.html)
npm run bench -w @reindeer/vision    # the synthetic-camera benchmark behind PHASE2_REPORT (several minutes)
```

`npm test` and `npm run check` need no browser and no database server: the database tests use PGlite. Export
`TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/db` (a role that may `CREATE DATABASE`; every run creates and
drops its own throw-away database) to run the same suites on native PostgreSQL as well, which is what CI does.
`npm run e2e` additionally needs Chromium (`PLAYWRIGHT_BROWSERS_PATH`, or `npx playwright install chromium`) and is
deliberately **not** part of `check`; see [Risks & testing](RISKS_AND_TESTING.md#5-test-data-and-tooling-notes).

## 9. Known limitations (documented on purpose)

* **Game 2 (New Year Countdown Race) is built with stand-ins, samples and game 1's sound.** It is complete and played
  through in the end-to-end run ([GDD_NEW_YEAR.md](GDD_NEW_YEAR.md)): the teacher picks it on the *New game* form, and
  the projector's words, the 3D world and both films follow the `game` of the session (`GameProvider`, `textFor(game)`,
  the scene manager's worlds per game). Its characters (the ten block teams with party hats, Grandpa Tock, Gloomy and his
  rainbow paint) and its world (the block town, the clock tower, the rainbow, the party hat) are code-built stand-ins like
  game 1's: boxes merged into one toon-shaded mesh per model with an outline (`BlockTown`, `BlockFigure`), original blocky
  designs that copy no existing game, made by no artist. Its two films are told by
  AI-made videos in the game (`storyVideoFor` returns them; the 3D films `NEW_YEAR_INTRO_SCRIPT` and `newYearEndingScript`
  are the fallback and the story preview). The videos (`/story/new-year-intro.mp4`, ≈ 19 MB, and `/story/new-year-ending.mp4`, ≈ 23 MB; 1344×768, 24 fps, 57.6 s, sound set to -25 LUFS like the other films) also play on `/story-test?film=new-year-intro` and `?film=new-year-ending`, with shot starts measured on each file (`new-year-intro-video.ts`, `new-year-ending-video.ts`); the opening video's dark-town shot (36.1–43.4 s) came out shrunk inside black borders and is replaced by its first frame, cropped to fill the frame, slowly pushed in and darkened (the video's sound is kept); in the ending video the model put a cross on top of the clock tower (≈ 33.5–42.9, 45.2–48.1 and 52.5–57.6 s), painted out frame by frame by filling it from the sky beside it, so a soft patch shows where fireworks burst behind it. Its music is its own (owner decision N2): four synthesized New Year pieces
  (`music-ny-lobby`, `-quiz`, `-race`, and `-victory`, which is "Auld Lang Syne", public domain) with no bells, music box
  or carols, chosen by `musicForPhase(phase, status, game)`; the battle music and the effects are game 1's. Like all the
  synthesized sound they have not been listened to by a person yet. The 12 / 12 / 8 questions and 48 pictures are samples
  (owner decision N1). Game 2 has not been seen
  on a projector or played in a classroom.

* **The opening film is an AI-made video (`/story/intro.mp4`, 1080p, ≈ 24 MB, 57.6 s, re-encoded from the 80 MB original at CRF 24, SSIM 0.988) with a 3D fallback.** The story director stays the master clock, so the captions, the teacher's pause and *Replay story* work as before. `StoryVideoFilm` keeps the `<video>` in step with the director every 100 ms (play, pause, seek, and a re-sync when it drifts more than 0.5 s). The video has its own sound track, so the film only stops the music that was playing (the lobby's, or the race's before the ending) at its start; the video's sound is muted until the projector's *Enable sound* and then follows the master volume and mute. With reduced motion it shows one still frame per shot. If the video fails to load, the projector plays the 3D opening (`INTRO_SCRIPT`). The shot starts (0, 7.7, 16.2, 21.2, 30, 37.4, 43.4 s) were measured on that file (`features/cinematics/scripts/intro-video.ts`). **The ending film is an AI-made video too** (`/story/ending.mp4`, 1344×768, 24 fps, ≈ 20 MB, 57.6 s, its sound raised 6.8 dB to the opening's loudness), told the same way by `StoryVideoFilm` (one component for both films; `STORY_VIDEOS` in `features/cinematics/scripts`) with the 3D ending (`endingScript`) as its fallback. Its shots start at 0, 10, 15.1, 23.2, 31.6, 36.5 and 50.1 s (`ending-video.ts`): the cuts measured on the file, except that the heart and the lights start a little after their cut, where the picture really changes. The video's shots are shorter than the 3D ones, so `retimeForVideo` also takes, per shot, the caption times and the still frame of the video, and every caption keeps the reading time the script rules ask for. The picture is the same for the *beaten* and the *worn-out* endings; only the first caption differs. It has not been seen on a projector or heard on a classroom speaker. The video's villain is an original troll, while the captions and the game still call him the Grinch; the video was made by an AI tool and has not been heard on a classroom speaker. `/story-test` (and `/story-test?film=ending`) is a test page that plays each file with its captions and shot buttons. The original 1080p file (≈ 80 MB) was committed once and stays in the git history.

* **Phase 6 — nothing has been deployed.** There is no Supabase project, Render service or Vercel project; every deployment
  behaviour was proved on this repository's CI and on one machine with the same artefacts (the built server, a PostgreSQL 16, a
  stand-in host that reads `vercel.json`). What that leaves untested is listed in [Deployment §9.3](DEPLOYMENT.md), the
  first of which is **the real pooler, the real hosts and the real iPhone**.
* **Phase 6 — one instance, and no lease between instances.** An instance that loaded a lesson while another was still
  running holds a copy that goes stale when the other exits. A deploy is safe (the old instance writes the final state before
  it disconnects anyone, and a refused write is dropped, not retried for ever); a *second server kept alive on purpose* on the
  same database is not, which is why [Deployment §6.1](DEPLOYMENT.md) makes it a rule (no deploy during a lesson, no other
  server on the production `DATABASE_URL`).
* **Phase 6 — the load figures are one machine's** (4 CPUs shared by the server, the database and the load generator; no
  network). They say the server's own work for a class is small; they do not say what a school's Wi-Fi, Render's *Starter*
  instance or Supabase's pooler will do ([Deployment §6.4](DEPLOYMENT.md)).

* **3D (Phases 4 and 5): everything is procedural stand-in art.** The reindeer, Santa, the Grinch (four moods), the sleigh,
  the sack, the village, the heart, the fireworks, the arena, the Grinch's lair, the podium, the Christmas tree, the
  presents and the pines are built in code from primitives (spheres, cylinders, cones, rounded boxes, merged into one
  geometry per model, toon-shaded with vertex colours and an inverted-hull outline). They prove the pipeline, the staging,
  the animation logic and the performance budget with the real game flow, but **they are not the final art**: no modelled,
  rigged or textured assets, no skeletal animation (the poses are a handful of angles, and the films move the actors along
  keyframed paths), no bloom, no shadows beyond a blob under each reindeer. Phase 5 gave the models faces, moods and poses
  and put them to work in the two films, but **an artist has made none of them**. The Grinch is an *original*
  "Grinch-inspired" design (a lanky green grump in Santa's stolen hat), deliberately not a film model. The scenes ask each
  model only for its place and pose, so an artist's model can replace a stand-in one at a time.
* **3D performance is measured with a software renderer only.** The end-to-end run reads the scene's own figures
  (≈ 107k triangles for the race, ≈ 80k for the arena, ≈ 85k for the podium, ≈ 190–200 draw calls; the heaviest film shots —
  the opening's rally and the ending's lights, measured by hand on `/story` — reach ≈ 122k / 237 and ≈ 139k / 270; all inside
  the 150k / 400 budget) and
  checks that the canvas is not blank, but headless Chromium's SwiftShader runs it at 5–19 fps, so **the frame rate on a
  real school PC and projector is untested**. The scene lowers its own resolution (down to 0.75× pixels) when it measures
  under ≈ 22 fps; `?quality=high` turns that off. The heaviest shots sit close to the triangle budget (139k of 150k): a model
  that an artist makes heavier will need to be paid for elsewhere.
* **A canvas with no room draws nothing.** A window squeezed so small that the 3D scene has no height at all (the sound
  buttons made the header of a 480 × 270 window as tall as the window) is not drawn: `SceneCanvas` switches React Three
  Fiber's loop off through the canvas's store and on again when the window has room (`frame-loop.ts`, and a step of the
  end-to-end run). Left alone, the hidden canvas kept drawing at full speed with nothing to hold it back, the software
  graphics driver fell minutes behind and the page froze for half a minute when the window grew back. Real graphics
  hardware is much faster, so a classroom would hardly meet it, but the rule is the same everywhere.
* **No WebGL, no scene:** the screen shows the static winter picture and brings the ten-team strip back (the race plates and
  the podium ranking are part of the 3D scenes). The podium's awards and the race captions are then not shown.
* **Audio (Phase 5): the sound is synthesized and has never been listened to.** The 30 cues (22 effects and ambience, 8 music
  loops; `packages/sound`) are **original sounds made by code**, rendered to Ogg and MP3 (4.1 MB) and committed. They have been
  checked by **measuring** the files (format, length, loudness, clipping, loop seams, spectrum), **not by a person
  listening**: whether they sound good, are balanced against each other and are loud enough on classroom speakers is for the
  owner to judge at `/sounds`. Any file can be replaced by a recording of the same name. The MP3 copies of the loops are not
  gapless (the Ogg is tried first, the MP3 is the fallback). Nothing sounds before the teacher presses *Enable sound*.
* **Pronunciation (Activity 1) is still the interim voice**: since Phase 3 the display reads the four English words aloud with
  the browser's own speech synthesis (`AudioManager.pronounce`, Web Speech). It needs no files, but the voice differs from
  computer to computer, a computer with no English voice stays silent (the screen then says so), and it follows the
  *Enable sound* gate like everything else. **Recorded clips were not made in Phase 5** (nobody has recorded them): they
  replace it behind the same call ([GDD Q7](GDD.md)). Since then the page plays pre-generated neural-voice MP3 files
  (`apps/web/public/speech`, `recorded-speech.ts`) for every word that has one and keeps the browser's voice for the rest;
  **the files do not exist until the owner runs the Azure build** ([DEPLOYMENT §11](DEPLOYMENT.md)), so today the browser
  voice is still what is heard.
* **The films restart if the display reloads in the middle of one** (the film clock lives in the page, not on the server),
  and **their Thai captions have not been read by a Thai teacher**.
* **Picture quiz images**: the 40 pictures in `apps/web/public/images/picture-quiz/` (512 × 512 WebP, ≈ 260 KB in total) are
  **generated sample art**: emoji drawn from the Noto Color Emoji font (SIL Open Font License) plus a few hand-drawn SVGs
  (wreath, candy cane, beanie, stocking, glass of water, four colour swatches), produced by `npm run images:samples`
  (`scripts/make-sample-images.mjs`, which checks that every picture the content file names has a drawing and the other way
  round). They let the whole Thai quiz be played and tested; they are **not the final artwork**, and a few Thai answers
  (for example the colour swatches) are only as good as a flat drawing can be. The teacher's own pictures replace them under the
  same file names (≤ 60 KB, 512 × 512; `apps/web/test/sample-pictures.test.ts` enforces it).
* **Questions on the projector replace the 3D scene** in the two quiz activities (a classroom reads the question, not the
  scenery); in the boss battle the arena stays beside the question (54 / 46 split), so the fight is visible while it is asked.
* **Boss battle**: the shared boss HP is accounted by the server (−10 per right answer, clamped at 0, reversed by a reopen);
  the projector plays the published round (baubles, the strength stepping down, the knock-out) from the reveal. A projector
  that opens or reconnects in the middle of a round shows the published state without replaying it; with reduced motion
  nothing is played. The open design question that 10 right answers kill the boss ([GDD Q1](GDD.md)) is unchanged: all five
  questions are always played, and a defeated Grinch still lets every right answer score.
* **Scanner (Phase 2)**: the camera, the card reader, the team tiles and the card check are real code — there is **no mock
  orientation detector** anywhere (project rule). What is *not* done: (1) **a real iPhone has not been tried** — the
  reader is verified on synthetic frames, on the real print files and on a Chromium fake camera playing the printed card
  (the owner's acceptance is [CARDS.md §8](CARDS.md)); (2) **since Phase 3 a steady reading becomes an answer**
  (`scan:submit`), but that path, too, has only run against the fake camera, never a real phone; (3) the phone's own roll is not
  compensated (hold it upright);
  (4) the optional OpenCV clean-up is off in production because it needs `'unsafe-eval'` ([Security §6](SECURITY.md),
  GDD Q10); (5) the Scanner Lab's GitHub Pages workflow has not run on GitHub yet.
* **Questions**: the files in `content/questions/` and `content/new-year/questions/` are *sample content* with the correct
  structure and counts so the pipeline can be validated. The 48 New Year pictures (`apps/web/public/images/new-year/`) are
  sample drawings like game 1's, made by `npm run images:samples`. They must be reviewed/replaced by the teacher before real use (and see
  [SECURITY §7](SECURITY.md) about answer keys in a public repository).
* **Language**: every UI string comes from a typed catalogue (`apps/web/src/i18n`), so Thai can be added without
  touching components, but only English is shipped; the Thai-language quiz in Activity 2 is content data, not UI.
* **Not yet verified against live infrastructure**: `render.yaml` and `vercel.json` were validated locally (the built
  server was smoke-tested in production mode against a scratch PostgreSQL, and the e2e run uses the real `vercel.json`
  headers), but no Supabase project, Render service or Vercel project was involved. That is Phase 6 work; see
  [PHASE1_REPORT §6](PHASE1_REPORT.md). The CI workflow *has* run on GitHub, green (pull request 1).
