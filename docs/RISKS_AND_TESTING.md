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
| R17 | Accessibility: colour-blind pupils, projector glare, motion sensitivity | M | M | every team has its own colour **and** emoji badge **and** name (the number is in the accessible label; Phase 2 should print name + emoji on the card too); contrast ratios are asserted in a test; state is never shown by colour alone; `prefers-reduced-motion` honoured; skippable cinematics | P1 ✔ / P5 |
| R18 | **Boss HP maths**: 100 HP ÷ 10 dmg = defeated after 10 correct answers in total (possibly in one question) | H | M | confirmed rules kept; machine always plays all 5 questions; owner to decide presentation policy ([GDD §12](GDD.md)) | decision |
| R19 | Character IP (the Grinch is a protected character) | M | M | original designs only, never copy film likenesses; classroom, non-commercial use; take advice before any public release | P5 |
| R20 | Very new major versions (Vite 8, Vitest 5, React Router 8, TS 6/7) and transitive advisories | M | M | lockfile + CI; TS pinned to 6.0 for `typescript-eslint`; versions recorded in ARCHITECTURE §6; `npm audit --omit=dev` is a CI job (an advisory in `ws`, reached only through `socket.io-client`'s Node build, is closed by an `overrides` pin — the browser bundle uses the native `WebSocket`) | P1 ✔ |
| R21 | Lesson overruns the class period | M | L | per-phase time budget in GDD; pause/end session; activities independent | P3 |
| R22 | Teacher error (wrong click) | M | M | confirm dialog for *End session*, `nextStep` labels, reopen answer (P3), audit log | P1 ✔ / P3 |
| R23 | Browser support drift | M | M | support matrix: display = latest Chrome/Edge; scanner = iOS Safari 16+/Android Chrome latest | P6 |
| R24 | **First real deployment differs from the local rehearsal** (Supabase pooler quirks, proxy headers, Vercel root directory / env at build time, CORS origins, Render cold start) | M | M | everything is rehearsed locally with the same artefacts: production build, `vercel.json` headers served from a *different origin than the API*, production-mode server boot against scratch PostgreSQL; the checklist and smoke sequence are in [Deployment §3](DEPLOYMENT.md); `/api/ready` reports store and persistence state | P6 |
| R25 | CSP `connect-src https: wss:` is broader than necessary until the production API origin is known | L | L | `script-src 'self'` and `object-src 'none'` already block injected code; narrow `connect-src` to the Render origin when it exists; add `'wasm-unsafe-eval'` only if the OpenCV.js build needs it ([Security §6](SECURITY.md)) | P2/P6 |
| R26 | Upstream deprecation noise: `@react-three/fiber` 9.8 constructs `THREE.Clock`, which three 0.187 (≥ r183) deprecates | L | L | a `console.warn` only (the e2e fails on console *errors*, not warnings); nothing to fix locally — upgrade R3F when it moves to `THREE.Timer`, and re-check before Phase 4 adds real scenes | P4 |

\* High only if the free tier is used.

## 2. Test strategy

| Layer | Tooling | What it covers | Gate |
| --- | --- | --- | --- |
| Unit | Vitest | shared contract schemas, state machine (exhaustive), auth, pairing, views/projections, content validation, persistence queue, session manager, config validation | CI, required |
| Integration | Vitest + supertest + `socket.io-client` against an in-process server (in-memory store) | REST + WebSocket auth, role isolation, flows, reconnect/resync, rate limits, restart recovery | CI, required |
| Database | Vitest on PGlite always, **and** native PostgreSQL 16 when `TEST_DATABASE_URL` is set (always in CI) | migrations, constraints (10 teams, one active answer, restrict/cascade rules), RLS flags and revoked privileges, and one **store contract** that the in-memory, PGlite and native stores must all satisfy | CI, required |
| Frontend unit | Vitest + Testing Library (jsdom), fake socket | socket client (versioning, reconnection state machine, fatal errors), pages and routes (teacher, display, scanner, pairing), components, AudioManager, design-token contrast ratios | CI, required |
| End-to-end | Playwright (real Chromium, 3 contexts) against the production builds behind a fault-injecting TCP proxy; the web build is served with the real `vercel.json` headers from a different origin than the API | teacher login → create game → pair display + scanner → step through the first phases → pause/resume → cut and restore each device's connection → revoke → re-pair → end game → sign out; fails on any unexpected console error or CSP violation | CI, required |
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
| 1 | Design set complete (structure, schema, events, state machine, security, deployment, risks) | `docs/` (all documents reconciled with the code) |
| 2 | Monorepo builds from a clean clone: install, typecheck, lint, test, build | clean-clone run in [PHASE1_REPORT §3](PHASE1_REPORT.md); CI job `check` |
| 3 | Teacher can log in; bad credentials are rejected uniformly | auth tests |
| 4 | Sessions can be created with exactly 10 teams and a 25-question snapshot | session-manager + DB tests |
| 5 | Display and scanner pair with single-use codes and connect over WebSocket | integration + e2e |
| 6 | Role isolation: scanner/display cannot run teacher commands; wrong/expired/revoked tokens rejected | integration |
| 7 | State machine walks lobby → finished in exactly 110 steps; invalid transitions rejected; version rules hold | unit |
| 8 | Reconnect: client resyncs after drop; server restart rehydrates from the database | integration + e2e |
| 9 | Migrations apply to real PostgreSQL; constraints/RLS verified | DB tests |
| 10 | No answer key present in any non-teacher view | unit |
| 11 | Documentation matches the code and limitations are stated | [PHASE1_REPORT](PHASE1_REPORT.md) §5–§6 |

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

* All tests run without cloud services: in-memory repositories for the engine/realtime tests, PGlite for SQL, native
  Postgres when `TEST_DATABASE_URL` is set (CI uses a service container; see [Database §4](DATABASE.md#4-migrations) for
  the one-off `create role anon / authenticated` step on a plain server).
* Time and ids are injected so tests never sleep for real time except in the reconnection tests, which use short
  Socket.IO timers.
* `npm run e2e` builds both apps itself, then needs only Chromium. Headless WebGL uses SwiftShader (launch flags are in
  `e2e/run-e2e.mjs`), so the 3D canvas is exercised without a GPU. Ports can be moved with `E2E_API_PORT`,
  `E2E_PROXY_PORT`, `E2E_WEB_PORT`; `E2E_SKIP_BUILD=1` reuses the previous build; `E2E_REQUIRE_WEBGL=1` (set in CI) turns
  the non-3D fallback into a failure; `--docs` refreshes `docs/screenshots/`. It is a separate command, not part of
  `npm test`, because it needs a browser.
* Lessons worth keeping:
  * A UI test that asserts relative time ("Last update 4 s ago") must freeze **only** `Date`
    (`vi.useFakeTimers({ toFake: ['Date'] })`): freezing every timer starves React's async work, and an unfrozen clock
    makes the assertion depend on which millisecond of the second the test started in. One such flake was found and
    fixed in Phase 1.
  * `await act(async () => { … })` rather than `await act(() => value)`: the second form trips `await-thenable` and
    hides promises that are never awaited.
  * Realtime-dependent UI tests use the `FakeSocket` / `fakeIo` kit in `apps/web/test/`, which implements the small
    surface of `socket.io-client` the app really uses. The app's real client talks to the real server only in the e2e
    run (the server integration tests drive the server with the raw `socket.io-client`).
* **Verified by hand, not yet automated:** booting the *built* server in production mode against a scratch PostgreSQL
  (refuses a missing database / short secret / wildcard origin, applies the migrations, reports `ready`, CORS allows
  only the configured origin, bootstrap teacher can sign in). It passed 13/13 checks in Phase 1; turning it into
  `npm run smoke:prod` is a Phase 6 task.
