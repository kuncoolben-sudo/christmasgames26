# Technical risks and testing requirements

Likelihood / impact: **H**igh · **M**edium · **L**ow. "Phase" is when the mitigation is built or verified.

## 1. Risk register

| ID | Risk | L | I | Mitigation | Phase |
| --- | --- | --- | --- | --- | --- |
| R1 | **QR detection unreliable** in a classroom (distance, glare, motion blur, 10 cards, several cards in one frame) | H | H | **Built (P2):** a 396 × 570 mm card (4 × A4) with a version-1 symbol, 10.5 mm squares, error correction H, matte paper; zxing-wasm in a Web Worker reads several cards per picture; a card counts only when steady (≥ 3 identical readings over ≥ 350 ms); card check before the lesson; plain-words hints. **Measured on synthetic frames:** clean pictures read down to 2 pixels per square, reliably from ≈ 4 px (≈ 4 m with an iPhone at 1080p, estimated); **0 wrong letters in every sweep** ([PHASE2_REPORT](PHASE2_REPORT.md)). **Not yet confirmed with a real phone** — Scanner Lab + [CARDS §8](CARDS.md). Teacher manual-answer fallback: P3. | P2 built · real-phone acceptance pending |
| R2 | **Orientation ambiguity** (card near 45°, tilted phone, perspective) | H | M | **Built (P2):** angle from the symbol's four corners (not a guess from the picture), snapped to a letter only within **±25°** of an axis — 40° dead zone per diagonal → "between two letters"; printed marker dots as a second opinion that can only **veto** (a card with its QR glued on turned: 24 of 24 frames refused with the dots, 24 of 24 read as a **wrong letter without** them); steady-reading vote; never a mock detector. A rolled phone adds to the card's turn degree for degree (24° still reads, 28° is refused) — the app tells the teacher to hold the phone upright; compensating with the phone's sensors is not built. | P2 built · real-phone acceptance pending |
| R3 | OpenCV.js is large (≈ 15 MB) and slow to start on mid-range phones | M | M | **Resolved by design (P2):** the primary reader is zxing-wasm (0.9 MB WebAssembly, ≈ 5 ms a picture, in a worker); OpenCV.js is an **optional lazy chunk** that is not downloaded unless the "extra clean-up" is on, and the production security policy does not allow it (needs `'unsafe-eval'`, [Security §6](SECURITY.md), GDD Q10). `BarcodeDetector` was not used (Safari has none). Service-worker caching: P6. | P2 ✔ / P6 |
| R4 | iOS Safari camera quirks (permission per load, `playsInline`, no standalone-PWA camera in some versions, in-app browsers cannot open the camera) | M | H | **Built (P2):** a normal Safari tab; the camera starts only from a tap; `playsInline` + `muted`; wake lock where available; specific messages for "denied", "no camera", "in use", "in-app browser", "needs https"; the Lab shows which camera and resolution the phone really gave. **Tested in Chromium with a fake camera only; an iPhone has not been tried.** | P2 built · iPhone acceptance pending |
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
| R17 | Accessibility: colour-blind pupils, projector glare, motion sensitivity | M | M | every team has its own colour **and** emoji badge **and** name (the number is in the accessible label; the printed card shows number, emoji and name — P2 ✔); contrast ratios are asserted in a test; state is never shown by colour alone; `prefers-reduced-motion` honoured; skippable cinematics | P1 ✔ / P2 ✔ / P5 |
| R18 | **Boss HP maths**: 100 HP ÷ 10 dmg = defeated after 10 correct answers in total (possibly in one question) | H | M | confirmed rules kept; machine always plays all 5 questions; owner to decide presentation policy ([GDD §12](GDD.md)) | decision |
| R19 | Character IP (the Grinch is a protected character) | M | M | original designs only, never copy film likenesses; classroom, non-commercial use; take advice before any public release | P5 |
| R20 | Very new major versions (Vite 8, Vitest 5, React Router 8, TS 6/7) and transitive advisories | M | M | lockfile + CI; TS pinned to 6.0 for `typescript-eslint`; versions recorded in ARCHITECTURE §6; `npm audit --omit=dev` is a CI job (an advisory in `ws`, reached only through `socket.io-client`'s Node build, is closed by an `overrides` pin — the browser bundle uses the native `WebSocket`) | P1 ✔ |
| R21 | Lesson overruns the class period | M | L | per-phase time budget in GDD; pause/end session; activities independent | P3 |
| R22 | Teacher error (wrong click) | M | M | confirm dialog for *End session*, `nextStep` labels, reopen answer (P3), audit log | P1 ✔ / P3 |
| R23 | Browser support drift | M | M | support matrix: display = latest Chrome/Edge; scanner = iOS Safari 16+/Android Chrome latest | P6 |
| R24 | **First real deployment differs from the local rehearsal** (Supabase pooler quirks, proxy headers, Vercel root directory / env at build time, CORS origins, Render cold start) | M | M | everything is rehearsed locally with the same artefacts: production build, `vercel.json` headers served from a *different origin than the API*, production-mode server boot against scratch PostgreSQL; the checklist and smoke sequence are in [Deployment §3](DEPLOYMENT.md); `/api/ready` reports store and persistence state | P6 |
| R25 | CSP `connect-src https: wss:` is broader than necessary until the production API origin is known; the card reader needs `'wasm-unsafe-eval'` | L | L | `script-src 'self' 'wasm-unsafe-eval'` (WebAssembly only — JavaScript `eval` stays forbidden) and `object-src 'none'` already block injected code; the e2e runs the reader under exactly this policy; narrow `connect-src` to the Render origin when it exists; OpenCV's `'unsafe-eval'` is **not** granted ([Security §6](SECURITY.md)) | P2 ✔ / P6 |
| R26 | Upstream deprecation noise: `@react-three/fiber` 9.8 constructs `THREE.Clock`, which three 0.187 (≥ r183) deprecates | L | L | a `console.warn` only (the e2e fails on console *errors*, not warnings); nothing to fix locally — upgrade R3F when it moves to `THREE.Timer`, and re-check before Phase 4 adds real scenes | P4 |
| R27 | **Cards printed or assembled badly** (scaled print, sheets overlapping or gapped, glossy paper, curled board, QR sticker turned) | H | H | print guide with a **100 mm ruler on every sheet** and cut ticks; matte paper; rigid board; seams fall between two squares so a ≤ 3 mm gap still reads (tested); a turned QR is refused by the dot check; the **card check** before the lesson shows which of the ten cards is not in order; `npm run cards:verify` proves the PDF files themselves read ([CARDS](CARDS.md)) | P2 |
| R28 | **An iPhone needs https for its camera but nothing is deployed until Phase 6**, so the real-phone test has no home | H | M | the Scanner Lab builds as a small stand-alone page (`npm run build:lab`) and a manual GitHub Pages workflow publishes it; an https tunnel to `npm run dev` also works ([Deployment §8](DEPLOYMENT.md)). **The workflow has not run on GitHub yet.** | P2 |
| R29 | **Synthetic evidence overstates a real phone** (autofocus hunting, rolling shutter, video compression, auto-exposure, lens distortion, real reflections, hand motion beyond the modelled blur) | H | H | acceptance on a real iPhone with the Lab and the criteria of [CARDS §8](CARDS.md) (every letter at 1, 2, 3 m, ≥ 95 % right, **never** a wrong letter) before the cards are relied on; the Lab reports pixels per square, speed and hints so a failure says *why*; refusal beats guessing at every stage | P2 acceptance (owner) |

\* High only if the free tier is used.

## 2. Test strategy

| Layer | Tooling | What it covers | Gate |
| --- | --- | --- | --- |
| Unit | Vitest | shared contract schemas, state machine (exhaustive), auth, pairing, views/projections, content validation, persistence queue, session manager, config validation | CI, required |
| Integration | Vitest + supertest + `socket.io-client` against an in-process server (in-memory store) | REST + WebSocket auth, role isolation, flows, reconnect/resync, rate limits, restart recovery | CI, required |
| Database | Vitest on PGlite always, **and** native PostgreSQL 16 when `TEST_DATABASE_URL` is set (always in CI) | migrations, constraints (10 teams, one active answer, restrict/cascade rules), RLS flags and revoked privileges, and one **store contract** that the in-memory, PGlite and native stores must all satisfy | CI, required |
| Cards and vision | Vitest (node) in `packages/cards`, `packages/vision` | card layout and artwork; decoders, pose, marker check and tracker on **synthetic camera pictures** (distance, tilt, roll, blur, noise, glare, gaps, hands, mis-assembled cards); the **real print PDFs** rasterised with poppler and read back (skipped when poppler is missing — CI installs it) | CI, required |
| Frontend unit | Vitest + Testing Library (jsdom), fake socket, fake camera and worker | socket client (versioning, reconnection state machine, fatal errors), pages and routes (teacher, display, scanner, Scanner Lab, pairing), components, AudioManager, design-token contrast ratios; the scanner's camera controller, scan loop, worker client, tracker wiring, card check and Lab trial rules | CI, required |
| End-to-end | Playwright (real Chromium; teacher, projector, phone and Scanner Lab contexts) against the production builds behind a fault-injecting TCP proxy; the web build is served with the real `vercel.json` headers from a different origin than the API; the phone's camera is Chromium's fake camera playing a video of a real printed card turned to C and then to A | teacher login → create game → pair display + scanner → **phone camera reads C then A and the server recognises the card (`scan:check`)** → **Scanner Lab trial is recorded as right** → step through the first phases → pause/resume → cut and restore each device's connection → revoke → re-pair → end game → sign out; fails on any unexpected console error or CSP violation | CI, required |
| Device lab (manual) | real phones, projector PC | QR/orientation with the **Scanner Lab** (P2, [CARDS §8](CARDS.md)), audio, 3D frame rate (P4), network drills | phase gate |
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

## 4. Phase 2 exit criteria and the real-smartphone test

### 4.1 What Phase 2 proves without a phone

| # | Criterion | Evidence |
| --- | --- | --- |
| 1 | Ten unique print-ready cards, four A4 sheets each, with team number, emoji, name, letters, marker dots, scale ruler and cut ticks | `print/cards/*.pdf`; artwork and layout tests |
| 2 | The printed files themselves read back correctly, all ten teams, all four letters, at several sizes, with the dots confirmed | `npm run cards:verify` (real PDFs rasterised): 8 of 8 per size, 0 wrong |
| 3 | The reader never reports a wrong letter, across distance, tilt, roll, blur, noise, contrast, glare, seam gaps, hands, mis-assembled cards | benchmark sweeps ([PHASE2_REPORT §3](PHASE2_REPORT.md)): **0 wrong in every row** |
| 4 | A card turned between two letters is refused, not guessed | roll sweep: ≤ 24° off a letter reads, ≥ 28° is "ambiguous" |
| 5 | A mis-assembled card (QR turned) is refused | 24 of 24 vetoed with the dots; 24 of 24 **wrong** without them |
| 6 | The camera, worker and loop behave: nothing starts before a tap, a refused/taken camera and a crashing worker are reported and recovered, stop releases everything | scanner unit tests (hook, loop, client, view) |
| 7 | The server resolves cards against the live roster and refuses the rest, changing nothing | `scan:check` integration tests; card-resolver tests |
| 8 | The whole path runs in a real browser under the production security policy, with a printed card on a fake camera: worker, WebAssembly, `scan:check`, team tile ticked, Lab trial right, no console error | `npm run e2e` (20 steps) |
| 9 | The Scanner Lab builds stand-alone, works from a sub-path with no server, and reads the card | `npm run build:lab`; run in Chromium from a `/christmasgames26/` path |

### 4.2 What only a real phone can prove (owner acceptance)

| Dimension | Values to cover |
| --- | --- |
| Phones | at least one iPhone (Safari); an Android phone (Chrome) is a useful second opinion |
| Distance (card → phone) | 1 m, 2 m, 3 m, 4 m (teacher walking the rows); the Lab's table covers them |
| Lighting | bright classroom, projector-dimmed, window glare |
| Card angles | A, B, C, D exact; between letters (must be refused); tilted about 30° out of plane |
| Cards | all 10 (the card check); matte vs glossy; held by hand (motion) |
| Criteria | every letter at 1–3 m read correctly in ≥ 95 % of tries **and not once a wrong letter**; typical read time ≤ 2 s (the Lab shows the median) |
| Camera permissions | first run, denied, revoked (Settings → Safari → Camera), tab switch, screen lock/unlock |

The Lab gives a verdict (pass / not finished / too many misses / **FAIL: wrong letter**) and a *Copy results* report with the
phone model, camera, resolution and speed, so a result can be pasted into a message.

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
  `npm test`, because it needs a browser. Since Phase 2 it also makes the **fake-camera videos** first (`npm run fake-camera -w
  @reindeer/vision`, about 2 s each, from the real print PDF when poppler is installed and from the artwork's ink model
  otherwise): a card turned to C then A (4 s each) for the scanner phone, and a card held still at A for the Scanner Lab,
  which runs in its own Chromium because a browser has one fake camera. Chromium starts with
  `--use-fake-device-for-media-stream` and `--use-file-for-fake-video-capture`. A step that has to *react* to a card
  turning is a timing test and fails on a slow runner (this happened once, on `main` after Phase 2 merged); give a step
  that needs a card to keep still a card that is still. Its static server must send `.wasm` as `application/wasm` — without it the browser
  logs a console error and the run fails, exactly as a misconfigured host would show.
* Lessons worth keeping:
  * A UI test that asserts relative time ("Last update 4 s ago") must freeze **only** `Date`
    (`vi.useFakeTimers({ toFake: ['Date'] })`): freezing every timer starves React's async work, and an unfrozen clock
    makes the assertion depend on which millisecond of the second the test started in. One such flake was found and
    fixed in Phase 1.
  * Never compare an **injected** clock with the wall clock. The server tests run on a `TestClock` that starts at
    2026-12-10 09:00 UTC; a login test that checked the token's expiry against `Date.now()` passed until 21:00 UTC that
    day and then failed for good. Assert against the same clock the code under test uses.
  * `await act(async () => { … })` rather than `await act(() => value)`: the second form trips `await-thenable` and
    hides promises that are never awaited.
  * Realtime-dependent UI tests use the `FakeSocket` / `fakeIo` kit in `apps/web/test/`, which implements the small
    surface of `socket.io-client` the app really uses. The app's real client talks to the real server only in the e2e
    run (the server integration tests drive the server with the raw `socket.io-client`).
* **Verified by hand, not yet automated:** booting the *built* server in production mode against a scratch PostgreSQL
  (refuses a missing database / short secret / wildcard origin, applies the migrations, reports `ready`, CORS allows
  only the configured origin, bootstrap teacher can sign in). It passed 13/13 checks in Phase 1; turning it into
  `npm run smoke:prod` is a Phase 6 task.
