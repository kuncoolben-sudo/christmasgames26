# Technical risks and testing requirements

Likelihood / impact: **H**igh · **M**edium · **L**ow. "Phase" is when the mitigation is built or verified.

## 1. Risk register

| ID | Risk | L | I | Mitigation | Phase |
| --- | --- | --- | --- | --- | --- |
| R1 | **QR detection unreliable** in a classroom (distance, glare, motion blur, 10 cards, several cards in one frame) | H | H | **Built (P2):** a 396 × 570 mm card (4 × A4) with a version-1 symbol, 10.5 mm squares, error correction H, matte paper; zxing-wasm in a Web Worker reads several cards per picture; a card counts only when steady (≥ 3 identical readings over ≥ 350 ms); card check before the lesson; plain-words hints. **Measured on synthetic frames:** clean pictures read down to 2 pixels per square, reliably from ≈ 4 px (≈ 4 m with an iPhone at 1080p, estimated); **0 wrong letters in every sweep** ([PHASE2_REPORT](PHASE2_REPORT.md)). **Not yet confirmed with a real phone** — Scanner Lab + [CARDS §8](CARDS.md). **Teacher manual-answer fallback built (P3):** *Enter answer* in the dashboard follows the same rules as a scanned answer. | P2 built · real-phone acceptance pending |
| R2 | **Orientation ambiguity** (card near 45°, tilted phone, perspective) | H | M | **Built (P2):** angle from the symbol's four corners (not a guess from the picture), snapped to a letter only within **±25°** of an axis — 40° dead zone per diagonal → "between two letters"; printed marker dots as a second opinion that can only **veto** (a card with its QR glued on turned: 24 of 24 frames refused with the dots, 24 of 24 read as a **wrong letter without** them); steady-reading vote; never a mock detector. A rolled phone adds to the card's turn degree for degree (24° still reads, 28° is refused) — the app tells the teacher to hold the phone upright; compensating with the phone's sensors is not built. | P2 built · real-phone acceptance pending |
| R3 | OpenCV.js is large (≈ 15 MB) and slow to start on mid-range phones | M | M | **Resolved by design (P2):** the primary reader is zxing-wasm (0.9 MB WebAssembly, ≈ 5 ms a picture, in a worker); OpenCV.js is an **optional lazy chunk** that is not downloaded unless the "extra clean-up" is on, and the production security policy does not allow it (needs `'unsafe-eval'`, [Security §6](SECURITY.md), GDD Q10). `BarcodeDetector` was not used (Safari has none). Service-worker caching: P6. | P2 ✔ / P6 |
| R4 | iOS Safari camera quirks (permission per load, `playsInline`, no standalone-PWA camera in some versions, in-app browsers cannot open the camera) | M | H | **Built (P2):** a normal Safari tab; the camera starts only from a tap; `playsInline` + `muted`; wake lock where available; specific messages for "denied", "no camera", "in use", "in-app browser", "needs https"; the Lab shows which camera and resolution the phone really gave. **Tested in Chromium with a fake camera only; an iPhone has not been tried.** | P2 built · iPhone acceptance pending |
| R5 | Classroom Wi-Fi blocks/throttles WebSockets, drops packets | M | H | long-polling fallback, auto-reconnect + snapshot resync, connection badges, idempotent commands (`expectedVersion`), network-drill tests | P1 ✔ / P6 |
| R6 | Render free tier cold start (30–60 s) and socket drops | H* | M | Starter plan for lessons, pre-lesson checklist, health endpoint | P6 |
| R7 | Supabase free project paused after inactivity | M | H | documented restore, uptime ping on `/api/ready`, paid tier for term time; memory store is **refused** in production | P1 ✔ |
| R8 | Server crash/redeploy mid-lesson | L | H | write-behind snapshots, graceful flush on SIGTERM, lazy rehydrate, client resync; covered by a restart test | P1 ✔ |
| R9 | Double-clicks / two teacher devices skip a step; duplicate scans | H | M | `expectedVersion` on flow commands; **one answer per team per question** — machine guard (`DUPLICATE_ANSWER`, the reply carries the letter already recorded, the first answer counts) plus the DB partial unique index; a retried database write is idempotent | P1 ✔ / P3 ✔ |
| R10 | Students cheat (read keys, see other cards) | M | M | the key is in the teacher's view only and in the projector's view from the reveal on; the projector shows no verdict before the reveal; the phone's view has no question — asserted on the wire and on the real screen (e2e); scanner/teacher-only mutation | P1 ✔ / P3 ✔ |
| R11 | **Answer keys in a public GitHub repo** | H | H | make repo private or import real questions into the DB; shipped content is sample-only | now |
| R12 | WebGL performance on school PCs / Chromebooks | M | H | **Built in Phase 4:** every scene is built from a few merged, vertex-coloured meshes (race ≈ 107 000 triangles in 190 draw calls, arena ≈ 79 000, podium ≈ 85 000 — measured, and the e2e fails above 150 000 triangles / 400 draw calls), a pixel-ratio range of 0.75 – 1.75 that steps down when the frame rate stays below about 22 fps (`core/quality.ts`, tested), three cheap lights and no shadow maps, and a still, readable screen when WebGL is missing or lost. **Not measured on real hardware:** the only frame rate recorded is software rendering (SwiftShader, 5–15 fps), which says nothing about a school PC — the owner's dress rehearsal on the real projector computer is the benchmark. **Phase 5 added the two films, whose heaviest shots are the closest to the budget** (the opening's rally 122 400 triangles / 237 draw calls, the ending's lights and last shot 139 136 / 270 — measured shot by shot on `/story`; the e2e run draws the last shot of each film on every build and asserts the 150 000 / 400 budget); the picture's own resolution step-down ([GDD §8](GDD.md)) is the first lever if it is slow, a lower-detail scene variant (not built) the next | P4 ✔ (budgets) · P5 ✔ (films) · rehearsal |
| R13 | Heavy 3D/audio assets → slow first load | M | M | **Built in Phase 5:** there are no glTF/texture assets to download (the models are code), the audio is 4.1 MB on disk (Ogg + MP3 of 30 cues, 213 s in all; the browser downloads only the format it plays: 1.5 MB of Ogg or 2.6 MB of MP3), the scenes load lazily and the sound pack loads when the teacher switches the sound on; far below the 25 MB budget. Recorded voices or modelled assets would change that (glTF + Draco/meshopt, KTX2 remain the plan then) | P5 ✔ |
| R14 | Audio blocked by autoplay policy / no speakers | M | M | explicit "Enable sound" gate, test tone, on-screen text for every audio cue (both films carry their words as captions in English and Thai, so a silent classroom still gets the story); Phase 5 adds *Mute*, *Stop music* and *Test sound* buttons; the sound state is readable on the page (`data-sound`) and the e2e run checks that the music of every phase starts and that no cue failed to load | P1 ✔ · P5 ✔ |
| R15 | Pronunciation quality/licensing (browser TTS voices differ per OS) | M | M | **Interim (P3):** the display uses the browser's speech synthesis, behind the *Enable sound* gate, with an on-screen message when sound is off or the browser has no voice, so a silent computer is never mistaken for a broken game; **still open after Phase 5** (nobody has recorded the words): pre-recorded clips (own recordings or licensed TTS output) behind the same `AudioManager.pronounce` call — never rely on `speechSynthesis` alone for the real lesson | P3 interim · open |
| R16 | Thai text rendering (fonts, line breaking) incl. inside 3D | M | M | self-hosted Thai-capable font (Mali), HTML overlays rather than 3D text; the Thai picture-quiz questions were checked in projector screenshots (1920 × 1080 and 1280 × 720); **not yet checked on a real projector or in other browsers** | P1 ✔ / P3 ✔ (screenshots) |
| R17 | Accessibility: colour-blind pupils, projector glare, motion sensitivity | M | M | every team has its own colour **and** emoji badge **and** name (the number is in the accessible label; the printed card shows number, emoji and name — P2 ✔); contrast ratios are asserted in a test; state is never shown by colour alone; `prefers-reduced-motion` honoured; skippable cinematics | P1 ✔ / P2 ✔ / P5 |
| R18 | **Boss HP maths**: 100 HP ÷ 10 dmg = defeated after 10 correct answers in total (possibly in one question) | H | M | confirmed rules kept; machine always plays all 5 questions; owner to decide presentation policy ([GDD §12](GDD.md)) | decision |
| R19 | Character IP (the Grinch is a protected character) | M | M | original designs only, never copy film likenesses; classroom, non-commercial use; take advice before any public release | P5 |
| R20 | Very new major versions (Vite 8, Vitest 5, React Router 8, TS 6/7) and transitive advisories | M | M | lockfile + CI; TS pinned to 6.0 for `typescript-eslint`; versions recorded in ARCHITECTURE §6; `npm audit --omit=dev` is a CI job (an advisory in `ws`, reached only through `socket.io-client`'s Node build, is closed by an `overrides` pin — the browser bundle uses the native `WebSocket`) | P1 ✔ |
| R21 | Lesson overruns the class period | M | L | per-phase time budget in GDD; pause/end session; activities independent; no countdown timer by design (GDD Q2), the teacher closes answers | P3 ✔ |
| R22 | Teacher error (wrong click) | M | M | confirm dialog for *End session* and for *Reopen*, `nextStep` labels, reopen answer, audit log of every answer, reopen and typed-in answer | P1 ✔ / P3 ✔ |
| R23 | Browser support drift | M | M | support matrix: display = latest Chrome/Edge; scanner = iOS Safari 16+/Android Chrome latest | P6 |
| R24 | **First real deployment differs from the local rehearsal** (Supabase pooler quirks, proxy headers, Vercel root directory / env at build time, CORS origins, Render cold start) | M | M | everything is rehearsed locally with the same artefacts: production build, `vercel.json` headers served from a *different origin than the API*, production-mode server boot against scratch PostgreSQL; the checklist and smoke sequence are in [Deployment §3](DEPLOYMENT.md); `/api/ready` reports store and persistence state | P6 |
| R25 | CSP `connect-src https: wss:` is broader than necessary until the production API origin is known; the card reader needs `'wasm-unsafe-eval'` | L | L | `script-src 'self' 'wasm-unsafe-eval'` (WebAssembly only — JavaScript `eval` stays forbidden) and `object-src 'none'` already block injected code; the e2e runs the reader under exactly this policy; narrow `connect-src` to the Render origin when it exists; OpenCV's `'unsafe-eval'` is **not** granted ([Security §6](SECURITY.md)) | P2 ✔ / P6 |
| R26 | Upstream deprecation noise: `@react-three/fiber` 9.8 constructs `THREE.Clock`, which three 0.187 (≥ r183) deprecates | L | L | a `console.warn` only (the e2e fails on console *errors*, not warnings); nothing to fix locally — upgrade R3F when it moves to `THREE.Timer`, and it was re-checked once Phase 4 added the real scenes: still only a warning | P4 |
| R27 | **Cards printed or assembled badly** (scaled print, sheets overlapping or gapped, glossy paper, curled board, QR sticker turned) | H | H | print guide with a **100 mm ruler on every sheet** and cut ticks; matte paper; rigid board; seams fall between two squares so a ≤ 3 mm gap still reads (tested); a turned QR is refused by the dot check; the **card check** before the lesson shows which of the ten cards is not in order; `npm run cards:verify` proves the PDF files themselves read ([CARDS](CARDS.md)) | P2 |
| R28 | **An iPhone needs https for its camera but nothing is deployed until Phase 6**, so the real-phone test has no home | H | M | the Scanner Lab builds as a small stand-alone page (`npm run build:lab`) and a manual GitHub Pages workflow publishes it; an https tunnel to `npm run dev` also works ([Deployment §8](DEPLOYMENT.md)). **The workflow has not run on GitHub yet.** | P2 |
| R29 | **Synthetic evidence overstates a real phone** (autofocus hunting, rolling shutter, video compression, auto-exposure, lens distortion, real reflections, hand motion beyond the modelled blur) | H | H | acceptance on a real iPhone with the Lab and the criteria of [CARDS §8](CARDS.md) (every letter at 1, 2, 3 m, ≥ 95 % right, **never** a wrong letter) before the cards are relied on; the Lab reports pixels per square, speed and hints so a failure says *why*; refusal beats guessing at every stage | P2 acceptance (owner) |
| R30 | **A wrong letter is sent because the card was still turning** — a team that pauses on B for a third of a second while turning to C is read as B, and the first answer counts | M | M | a card counts only when steady (≥ 3 identical readings over ≥ 350 ms); the tile says *Sent B* at once, so the teacher sees it; *Reopen* takes it back; teachers tell teams to turn the card **before** holding it up. Cards already steady when answers open are never sent by themselves. Not measurable without real hands and a real phone | P3 built · owner acceptance |
| R31 | **An answer is lost on the way** (Wi-Fi drops, the acknowledgement never arrives) | M | M | the tile says *Not sent* and a tap sends it again; the server's duplicate rule makes that safe (if the first copy arrived, the retry is answered with the recorded letter and changes nothing); the phone reconnects and resyncs on its own | P3 ✔ |
| R32 | **The generated sample pictures are mistaken for the finished art, or one is ambiguous** | M | L | documented in four places as generated samples; the teacher's own pictures replace them under the same file names; `apps/web/test/sample-pictures.test.ts` enforces count, size and format for any replacement | P3 ✔ · art P5 |
| R33 | **WebGL is missing, or the graphics context is lost, in the middle of a lesson** (old school PC, remote-desktop session, driver reset, too many tabs) | M | H | the Scene Host checks for WebGL before mounting, catches a crashing scene in an error boundary and shows a static picture instead; a lost context shows "restoring…" and the scene resumes when the browser restores it; the race and the podium draw the team names and scores as part of the picture, so when the scene fails the **ten-team strip returns** on the screen (`onFailedChange`, tested) and the lesson can continue from the scores alone; the teacher's controls never depend on the 3D scene | P4 ✔ |
| R34 | **The stand-in 3D art is mistaken for the finished art** — every model (the reindeer, Santa, the Grinch, the sleigh, the village, the arena, the podium, the tree …) is a procedural low-poly model built in code, including the ones in the two films | H | L | documented in [Architecture §9](ARCHITECTURE.md#9-known-limitations-documented-on-purpose), [Design system](DESIGN_SYSTEM.md), [GDD §8](GDD.md), the [Phase 4](PHASE4_REPORT.md) and [Phase 5](PHASE5_REPORT.md) reports and the README; every model sits behind one component that is asked only for its place and pose, so an artist's model can replace a stand-in one at a time without touching the scenes or the films; **the owner decides whether the look is good enough or an artist is needed** | P5 · owner |
| R35 | **The screen shows a result the server did not decide** — a reindeer that overshoots, a boss that falls early, a replay after a reconnect | M | H | the server alone decides who advances, how far, every rank, the award and the boss's HP; the client only animates between two published states. The battle is played only when the client sees the reveal arrive **live** (never on a reconnect or when joining mid-round), the HP meter always ends on the published number, reduced-motion visitors get the final picture with nothing played, and tests drive each of those cases | P4 ✔ |
| R36 | **The synthesized sound has never been heard by a person** — a cue may be harsh, too loud, too quiet or simply unpleasant; the music is a tune made by code | M | M | the files are measured (format, length, loudness, clipping, loop seams, spectrum; `npm run audio:verify`), music sits below the effects in the mix, *Mute* and *Stop music* are on the screen, `/sounds` lets the owner audition every cue, and any file can be replaced by a recording of the same name; documented as a limitation in [GDD §9](GDD.md), the sound package README and the Phase 5 report | P5 · owner |
| R37 | **A canvas the window leaves no room for is still drawn** — hidden, unthrottled, it asks a slow graphics driver for sixty frames a second, the driver's queue grows, and when the window has room again the page freezes (half a minute with the software renderer of the end-to-end run; the projector's connection to the game drops meanwhile) | L | M | found by the end-to-end run of Phase 5; `SceneCanvas` now switches React Three Fiber's loop off through the canvas's store while the canvas has no width or height and on again afterwards (`frame-loop.ts`, `SceneCanvas.test.tsx`); two e2e steps check that the draw-call counter stops moving in a window with no room and moves again when it grows back | P5 ✔ |
| R38 | **A film's words are wrong or unfit for the class** — the Thai captions were written by the developer and no Thai teacher has read them; the English wording is aimed at young learners | M | L | every caption of both films is data in one file each (`cinematics/scripts/intro.ts`, `ending.ts`), so a correction is a text change; `/story` plays both films and both endings so the owner can read them in the real layout; the captions are checked to exist in both languages by the script tests | P5 · owner |
| R39 | **A film restarts if the projector reloads in the middle of it**, and a film cannot be resumed on a second projector | L | L | the teacher can leave any film with *Next step* at any time; the film clock lives in the page by design (no film state on the server); documented | P5 |

\* High only if the free tier is used.

## 2. Test strategy

| Layer | Tooling | What it covers | Gate |
| --- | --- | --- | --- |
| Unit | Vitest | shared contract schemas, state machine (exhaustive), auth, pairing, views/projections, content validation, persistence queue, session manager, config validation | CI, required |
| Integration | Vitest + supertest + `socket.io-client` against an in-process server (in-memory store) | REST + WebSocket auth, role isolation, flows, reconnect/resync, rate limits, restart recovery | CI, required |
| Database | Vitest on PGlite always, **and** native PostgreSQL 16 when `TEST_DATABASE_URL` is set (always in CI) | migrations, constraints (10 teams, one active answer, restrict/cascade rules), RLS flags and revoked privileges, and one **store contract** that the in-memory, PGlite and native stores must all satisfy | CI, required |
| Cards and vision | Vitest (node) in `packages/cards`, `packages/vision` | card layout and artwork; decoders, pose, marker check and tracker on **synthetic camera pictures** (distance, tilt, roll, blur, noise, glare, gaps, hands, mis-assembled cards); the **real print PDFs** rasterised with poppler and read back (skipped when poppler is missing — CI installs it) | CI, required |
| Frontend unit | Vitest + Testing Library (jsdom), fake socket, fake camera and worker | socket client (versioning, reconnection state machine, fatal errors), pages and routes (teacher, display, scanner, Scanner Lab, pairing), components, AudioManager (incl. pronunciation), design-token contrast ratios; the scanner's camera controller, scan loop, worker client, tracker wiring, card check and Lab trial rules; **Phase 3:** the answer flow on the phone (auto-send, first answer counts, tap, retry, reopened), the three question screens and the reveal on the projector, the teacher's question panel (key, per-team rows, reopen with confirmation, enter answer, disabled when paused or offline, the exact commands sent), and the 40 sample pictures (present, ≤ 60 KB, 512 × 512 WebP) | CI, required |
| End-to-end | Playwright (real Chromium; teacher, projector, phone and Scanner Lab contexts) against the production builds behind a fault-injecting TCP proxy; the web build is served with the real `vercel.json` headers from a different origin than the API; the phone's camera is Chromium's fake camera playing a video of a real printed card turned to C and then to A | teacher login → create game → pair display + scanner → **phone camera reads C then A and the server recognises the card (`scan:check`)** → **Scanner Lab trial is recorded as right** → step through the first phases → pause/resume → cut and restore each device's connection → revoke → re-pair → **a whole question: the camera's card becomes team 7's answer, the projector shows "answered" but no verdict, the teacher sees letter and verdict, the first answer stays when the card turns, the teacher types in team 1's answer and reopens team 7, closing and revealing show the right answer, results and scores on every screen, and the pictures load under the production policy** → end game → sign out; fails on any unexpected console error or CSP violation | CI, required |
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

## 4A. Phase 3 exit criteria (quizzes, answers and scoring)

| # | Criterion | Evidence |
| --- | --- | --- |
| 1 | The server judges every answer against its own key; the phone only says which letter it saw and never learns whether it was right | answer-rule and machine tests; `scan:submit` socket tests |
| 2 | One answer per team per question: a second try — another letter, even after the window closed — is `DUPLICATE_ANSWER` and changes nothing; the first answer counts | machine + socket tests; DB partial unique index in the store-contract suite (PGlite and native PostgreSQL) |
| 3 | Correct = +10, wrong or none = 0; in the boss battle each correct answer deals 10 damage to the **shared** boss (100 HP, never below 0); scores are per team | score-manager and machine tests |
| 4 | *Reopen* voids an answer (points and boss damage disappear with it) and lets that team answer once more, even after closing or the reveal; nobody else can | machine, socket and store-contract tests; restart test (a reopened team is still reopened after a server restart) |
| 5 | Visibility: the projector gets no key and no verdict before the reveal, and its scores and boss HP do not move before it; the phone never gets question text; the teacher gets the key | `views.test.ts`, the wire test through a whole lesson, and the real-screen e2e step |
| 6 | Answers, scores and reopen state survive a server restart; a stored session whose totals disagree with its answers is refused | restart integration test; snapshot tests; store contract |
| 7 | Teacher fallback: *Enter answer* follows the same rules; the dashboard offers it only when the server would accept it | machine tests; question-panel and control-panel tests; e2e |
| 8 | The three question screens, the reveal and the scoreboard render from data (no quiz text in any component) | display tests; screenshots at 1920 × 1080 and 1280 × 720 in `docs/screenshots/` |
| 9 | Content: 10 + 10 + 5 questions validate; 40 sample pictures exist at the sizes the content file names | content tests; `sample-pictures.test.ts` |
| 10 | The whole path runs in real Chromium under the production policy: a fake camera's card becomes an answer, nothing leaks early, the reveal shows the right result everywhere | `npm run e2e` |

**What only the owner can check (Phase 3 acceptance):** a dress rehearsal with the real iPhone, the ten printed cards and the
real projector — can the back row read the question and the letters; do the teams' turns register the letter they meant
(R30); is the browser voice acceptable (R15); are the sample questions and pictures what the lesson needs (GDD Q6).

## 4B. Phase 4 exit criteria (3D race, shared boss battle, podium)

| # | Criterion | Evidence |
| --- | --- | --- |
| 1 | The server decides the race: three legs of `RACE_UNITS_PER_CORRECT` = 4 units per right answer on a 100-unit track, published only when each race screen opens; ranks are competition ranks by published points (ties share the medal); the three awards name every tied winner | `race-manager.test.ts` (every rule above: ties, no points, a reopened answer, the whole game); `views.test.ts` |
| 2 | The projector's view carries the race **without** new secrets: no verdict, key or per-team answer is added, and the field is called `rightAnswers` so a leak check on the word "correct" still means something | wire test through a whole lesson; `views.test.ts`; protocol version 3 asserted on both sides |
| 3 | The 3D scenes render from the published view alone: ten reindeer in ten lanes at the right distance for the leg, the Grinch's lair at the finish, the arena with the shared boss, the podium with ties on one step | scene tests (layout, lanes, poses, timeline, track, podium layout) and the real-browser run below |
| 4 | Boss battle: every right answer is one hit and 10 damage on the **shared** boss; the meter and the strike count follow the published HP; the defeat plays once; each remaining question still scores for the teams | `BattleDirector` / plan tests, `BossMeter` tests, e2e (100 → 60 → 30 → 0 → 0 → 0 with the captions) |
| 5 | Names and scores stay readable: HTML plates over the canvas, medals as numbers as well as colours, long names wrap and shrink (never below 14 px) instead of being cut off; every plate and podium row carries one spoken label | `RacePlates`, `RaceCaption`, `PodiumRanking`, `PodiumAwards` tests; `plate-size` tests; contrast test for the medal tokens |
| 6 | Reduced motion: the race, the battle and the podium show their final picture and play nothing | race / battle / podium tests; the `still` paths |
| 7 | No blank screen: no WebGL, a crashing scene or a lost context ends in the fallback, and the team strip returns | `SceneHost` and `DisplayScreen` tests; the e2e checks both the canvas and the fallback paths |
| 8 | Budgets: each real scene stays within 2 000 – 150 000 triangles and 5 – 400 draw calls and paints a non-blank, varied picture (read back from a screenshot of the canvas) | e2e `checkScene` on the race, the arena, the boss result, the podium and the finished game |
| 9 | The whole game plays in real browsers under the production policy: lobby → three legs with captions, plates and medals → the five-question battle → the podium and its ten rows → *Finish the game* → a second game ended early | `npm run e2e` (WebGL required in CI) |

**What only the owner can check (Phase 4 acceptance):** run the game on the **real projector computer** — is the frame rate
smooth (R12), can the back row read the plates, the captions and the HP meter, do ten different reindeer colours stay
distinguishable on that projector (R17), and do the stand-in models look the way you want the story told before Phase 5
spends its time on the finished art (R34).

## 4C. Phase 5 exit criteria (films, sound, 3D models)

| # | Criterion | Evidence |
| --- | --- | --- |
| 1 | Both films are data and a clock: seven shots each (61 s and 67 s), every caption in English and Thai, every sound on its beat; a film can be paused, scrubbed, shown as stills and played without a GPU | `cinematics/` tests (tracks, clock, director, scripts), `choreography/` tests (every beat on its cue; every position finite and inside the world; no jump inside a shot; the subjects inside the safe box for 16:9 and 4:3) |
| 2 | The ending's two variants: *beaten* when the boss HP is 0, *worn out* otherwise — only the first shot's words change | `endingVariantFor` and script tests; the `/story` preview; the e2e plays the *beaten* ending |
| 3 | The soundtrack follows the published game and nothing else: the music of every phase, a sound for each thing that happens on screen, nothing before *Enable sound*, never two musics at once, music ducks under effects, mute and music-off work | `music-plan`, `moments`, `moment-scheduler`, `audio-manager`, `audio-music`, `music-channel`, `use-soundtrack` tests; the e2e checks `data-music` at every phase |
| 4 | The sound pack is consistent and sane: the registry, the compositions and the files agree, every file has the right format and length, no clipping, loops close at the seam | `packages/sound` tests (renders every cue again and compares with `manifest.json`) and `npm run audio:verify` on the committed files |
| 5 | Reduced motion: each film shows one still picture per shot, the words and sounds go on | `use-story` / `still` tests, the `/story?still=1` pictures |
| 6 | No blank screen and no stuck film: no WebGL or a crashing film scene ends in the fallback and the film's words and sounds go on; the teacher can always leave with *Next step* | `SceneHost`, `DisplayScreen`, `StoryPreviewPage` tests |
| 7 | Budgets: every shot of each film stays within 150 000 triangles and 400 draw calls and the picture is not blank | measured by hand for every shot on `/story` (122 400 / 237 and 139 136 / 270 at most); the e2e run draws the last shot of each film (the heaviest of the opening, as heavy as any in the ending) and asserts the budget and a varied picture |
| 8 | A canvas with no room draws nothing and draws again when the window grows back | `frame-loop`, `use-element-size` and `SceneCanvas` tests; two e2e steps with the draw-call counter |
| 9 | The whole game plays in real browsers with the films and the sound: opening film → lesson → ending film → podium, the music of every phase starting, no cue failing to load | `npm run e2e` (WebGL required in CI) |

**What only the owner can check (Phase 5 acceptance):** listen to every cue at `/sounds` on the classroom speakers (R36);
watch both films at `/story` on the real projector — is the story clear, is the pacing right, are the Thai captions
correct (R38), is it smooth (R12), and are the stand-in models good enough or does this need an artist (R34); decide who
records the pronunciation words (R15, GDD Q7).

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
  `--use-fake-device-for-media-stream` and `--use-file-for-fake-video-capture`. Since Phase 4 the same run also **plays a
  whole game** on the display and reads the 3D back: the canvas publishes its triangle count, draw calls, frame rate and
  quality tier as `data-*` attributes every two seconds (`core/SceneProbe.tsx`), the run fails when a scene leaves the
  budget in criterion 8 above, and a screenshot of the canvas is decoded in a separate blank page to prove it is neither
  empty nor one flat colour. The display opens with `?quality=high` so the adaptive quality cannot lower the picture on a
  slow software renderer and make the numbers drift between runs. A step that has to *react* to a card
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
  * **Give each device of the e2e its own browser when one of them is heavy.** In Phase 4 the projector began to draw
    about 107,000 triangles in software, and on the two-core GitHub runner the phone's camera step, which shared that
    Chromium and CPU, timed out (14 s instead of 4.5 s, then the 30 s limit) even though the whole run passed three times on
    a laptop. A real projector is another computer, so the projector now has a browser of its own and its window is made
    small while the camera is tried; the run prints each step's duration and the lobby scene's figures. The cause was
    inferred from the timings and could not be reproduced locally (two cores, one core and a 4K window all passed), which is
    why the evidence that it is fixed is the next run on GitHub (34/34, camera step 5.5 s). The watchdog is 12 minutes
    against the job's 15; CI needs about six. If a step is slow on CI, read the printed durations before touching a timeout.
* **Verified by hand, not yet automated:** booting the *built* server in production mode against a scratch PostgreSQL
  (refuses a missing database / short secret / wildcard origin, applies the migrations, reports `ready`, CORS allows
  only the configured origin, bootstrap teacher can sign in). It passed 13/13 checks in Phase 1; turning it into
  `npm run smoke:prod` is a Phase 6 task.
