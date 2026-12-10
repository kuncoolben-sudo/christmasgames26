# Technical risks and testing requirements

Likelihood / impact: **H**igh · **M**edium · **L**ow. "Phase" is when the mitigation is built or verified.

## 1. Risk register

| ID | Risk | L | I | Mitigation | Phase |
| --- | --- | --- | --- | --- | --- |
| R1 | **QR detection unreliable** in a classroom (distance, glare, motion blur, 10 cards, several cards in one frame; jsQR decodes one code per frame) | H | H | Large A4 cards, matte paper, version-1/2 QR (tiny payload `T07`-style), ECC M; decode in a Web Worker; multi-frame voting; per-scan confirmation on the phone ("Team 4 · C ✓"); teacher **manual-answer fallback**; real-phone test matrix (§4) | P2 |
| R2 | **Orientation ambiguity** (card near 45°, tilted phone, perspective) | H | M | angle from the QR's own corner/finder-pattern order, cross-checked with an asymmetric marker on the card; ±15° dead-zone → "rotate straighter"; require N consistent frames; never a mock detector | P2 |
| R3 | OpenCV.js is large (≈ 8–10 MB incl. WASM) and slow to start on mid-range phones | M | M | lazy-load on the scanner route only; benchmark against `BarcodeDetector` (Android Chrome) and zxing-wasm before committing; cache with a service worker | P2/P6 |
| R4 | iOS Safari camera quirks (permission per load, `playsInline`, no standalone-PWA camera in some versions) | M | H | keep the scanner a normal Safari tab; explicit "Start camera" gesture; tested on iOS + Android | P2 |
| R5 | Classroom Wi-Fi blocks/throttles WebSockets, drops packets | M | H | long-polling fallback, auto-reconnect + snapshot resync, connection badges, idempotent commands (`expectedVersion`), network-drill tests | P1 ✔ / P6 |
| R6 | Render free tier cold start (30–60 s) and socket drops | H* | M | Starter plan for lessons, pre-lesson checklist, health endpoint | P6 |
| R7 | Supabase free project paused after inactivity | M | H | documented restore, uptime ping on `/api/ready`, paid tier for term time; memory store is **refused** in production | P1 ✔ |
| R8 | Server crash/redeploy mid-lesson | L | H | write-behind snapshots, graceful flush on SIGTERM, lazy rehydrate, client resync; covered by a restart test | P1 ✔ |
| R9 | Double-clicks / two teacher devices skip a step; duplicate scans | H | M | `expectedVersion` on flow commands; DB partial unique index; server guards | P1 ✔ / P3 |
| R10 | Students cheat (read keys, see other cards) | M | M | keys never in any view before reveal (tested); scanner/teacher-only mutation | P1 ✔ / P3 |
| R11 | **Answer keys in a public GitHub repo** | H | H | make repo private or import real questions into the DB; shipped content is sample-only | now |
| R12 | WebGL performance on school PCs / Chromebooks | M | H | low-poly budget, 30 fps floor, DPR cap, quality tiers, 2D fallback; benchmark on the weakest target machine | P4 |
| R13 | Heavy 3D/audio assets → slow first load | M | M | glTF + Draco/meshopt, KTX2, preload during lobby/intro, CDN cache, 25 MB budget | P5 |
| R14 | Audio blocked by autoplay policy / no speakers | M | M | explicit "Enable sound" gate, test tone, on-screen text for every audio cue | P1 ✔ |
| R15 | Pronunciation quality/licensing (browser TTS voices differ per OS) | M | M | pre-recorded clips (own recordings or licensed TTS output); never rely on `speechSynthesis` alone | P5 |
| R16 | Thai text rendering (fonts, line breaking) incl. inside 3D | M | M | self-hosted Thai-capable font (Mali), HTML overlays rather than 3D text, test all Thai content on target browsers | P1 ✔ / P3 |
| R17 | Accessibility: colour-blind pupils, projector glare, motion sensitivity | M | M | every team has number + emoji + colour; high-contrast palette; `prefers-reduced-motion`; skippable cinematics | P1 ✔ / P5 |
| R18 | **Boss HP maths**: 100 HP ÷ 10 dmg = defeated after 10 correct answers in total (possibly in one question) | H | M | confirmed rules kept; machine always plays all 5 questions; owner to decide presentation policy ([GDD §12](GDD.md)) | decision |
| R19 | Character IP (the Grinch is a protected character) | M | M | original designs only, never copy film likenesses; classroom, non-commercial use; take advice before any public release | P5 |
| R20 | Very new major versions (Vite 8, Vitest 5, React Router 8, TS 6/7) | M | M | lockfile + CI; TS pinned to 6.0 for `typescript-eslint`; versions recorded in ARCHITECTURE §6 | P1 ✔ |
| R21 | Lesson overruns the class period | M | L | per-phase time budget in GDD; pause/end session; activities independent | P3 |
| R22 | Teacher error (wrong click) | M | M | confirm dialog for *End session*, `nextStep` labels, reopen answer (P3), audit log | P1 ✔ / P3 |
| R23 | Browser support drift | M | M | support matrix: display = latest Chrome/Edge; scanner = iOS Safari 16+/Android Chrome latest | P6 |

\* High only if the free tier is used.

## 2. Test strategy

| Layer | Tooling | What it covers | Gate |
| --- | --- | --- | --- |
| Unit | Vitest | state machine (exhaustive), auth, pairing, views/projections, content validation, persistence queue, session manager | CI, required |
| Integration | Vitest + supertest + `socket.io-client` against an in-process server | REST + WebSocket auth, role isolation, flows, reconnect/resync, rate limits, restart recovery | CI, required |
| Database | Vitest on PGlite **and** native PostgreSQL 16 | migrations, constraints (10 teams, one active answer), RLS flags, repositories | CI, required |
| Frontend unit | Vitest + Testing Library (jsdom) | socket store/versioning, connection state, components, AudioManager | CI, required |
| End-to-end | Playwright (real Chromium, 3 contexts) against production builds | teacher login → pair display + scanner → advance → offline/online reconnect | CI, required |
| Device lab (manual) | real phones, projector PC | QR/orientation (P2), audio, 3D frame rate (P4), network drills | phase gate |
| Load / soak | node script, 10–20 concurrent sessions × 13 sockets | latency, memory, reconnect storms | P6 |
| Security | `npm audit`, header checks, abuse tests | dependency and config hygiene | CI + P6 review |

### Coverage expectations

* State machine and auth/pairing modules: **every branch** covered (they are small and pure).
* No snapshot/golden tests of volatile UI; assert behaviour (text, roles, connection state) instead.
* A bug fix always lands with a regression test.

## 3. Phase 1 exit criteria

| # | Criterion | Evidence |
| --- | --- | --- |
| 1 | Design set complete (structure, schema, events, state machine, security, deployment, risks) | `docs/` |
| 2 | Monorepo builds from a clean clone: install, typecheck, lint, test, build | CI + report |
| 3 | Teacher can log in; bad credentials are rejected uniformly | auth tests |
| 4 | Sessions can be created with exactly 10 teams and a 25-question snapshot | session-manager + DB tests |
| 5 | Display and scanner pair with single-use codes and connect over WebSocket | integration + e2e |
| 6 | Role isolation: scanner/display cannot run teacher commands; wrong/expired/revoked tokens rejected | integration |
| 7 | State machine walks lobby → finished in exactly 110 steps; invalid transitions rejected; version rules hold | unit |
| 8 | Reconnect: client resyncs after drop; server restart rehydrates from the database | integration + e2e |
| 9 | Migrations apply to real PostgreSQL; constraints/RLS verified | DB tests |
| 10 | No answer key present in any non-teacher view | unit |
| 11 | Documentation matches the code and limitations are stated | PHASE1_REPORT |

## 4. Phase 2 real-smartphone test plan (so Phase 1 can be sign-off ready for it)

| Dimension | Values to cover |
| --- | --- |
| Phones | at least one iPhone (Safari) and two Android phones (Chrome), one low-end |
| Distance (card → phone) | 1 m, 2 m, 3 m, 4 m (teacher walking the rows) |
| Lighting | bright classroom, projector-dimmed, window glare |
| Card angles | 0°, 90°, 180°, 270° exact; ±10°, ±20°, 45° (must be rejected); tilted 20° out of plane |
| Cards | all 10; printed matte vs glossy; held by hand (motion), one card per frame vs several |
| Metrics | decode success rate ≥ 98 %, wrong-letter rate 0 % (reject rather than guess), time-to-confirm < 1 s/card, 10 cards in < 30 s |
| Camera permissions | first run, denied, revoked, tab switch, screen lock/unlock, reconnect during scanning |

## 5. Test data and tooling notes

* All tests run without cloud services: in-memory repositories by default, PGlite for SQL, native Postgres when
  `TEST_DATABASE_URL` is set (CI uses a service container).
* Time and ids are injected so tests never sleep for real time except in the two reconnection tests, which use short
  Socket.IO timers.
* Playwright uses the pre-installed Chromium with SwiftShader WebGL, so the 3D canvas is exercised headlessly.
