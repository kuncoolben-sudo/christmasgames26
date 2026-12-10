# Phase 1 report — foundation

> **Status: Phase 1 is complete, tested and documented** (2026-12-10).
> Scope of the phase: architecture, frontend and backend foundation, database connection, teacher authentication,
> realtime communication. **Phase 2 (QR cards and orientation detection) has not been started** and will not be until the
> project owner asks for it ([CLAUDE.md](../CLAUDE.md)).

## 1. Summary

Phase 1 delivers a playable *skeleton* of the whole product: a teacher signs in, creates a game, pairs the projector
and the phone with single-use codes, and then steps the lesson through its whole state machine while all three screens
follow in real time — including across network drops and server restarts. Nothing in it is a mock of a later phase: the
server is authoritative, the database schema is final for Phase 1, and the realtime protocol, security model and design
system are the ones later phases extend.

What is deliberately **not** there yet is listed in §5; what could not be verified without outside infrastructure is
listed in §6. Neither list is hidden in the numbers below.

| | |
| --- | --- |
| Packages | `@reindeer/shared` (contract) · `@reindeer/server` (Node 22, Express 5, Socket.IO) · `@reindeer/web` (React 19, Vite, Tailwind 4, R3F) · `@reindeer/e2e` (Playwright) |
| Code (without tests) | shared 709 lines · server 4,332 · web 5,362 · e2e runner 821 · SQL 205 |
| Automated tests | **688 unit / integration tests in 49 files** (shared 28 · server 321 · web 339) **+ an 18-step browser run** |
| Test code | 9,223 lines (the tests are about as large as the code they protect) |
| Documentation | 10 documents under [`docs/`](.), 8 real screenshots under [`docs/screenshots/`](screenshots) |
| Dependencies | `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities** |

## 2. Deliverables against the brief

### 2.1 The seven things to define before writing code (brief §8)

| # | Required | Where | State |
| --- | --- | --- | --- |
| 1 | Final project folder structure | [ARCHITECTURE §3](ARCHITECTURE.md) | built exactly as documented |
| 2 | Database schema | [DATABASE](DATABASE.md) · [`supabase/migrations`](../supabase/migrations) | 6 tables, 2 forward-only migrations, "exactly 10 teams" and "one active answer per team per question" enforced by the database |
| 3 | Socket.IO event architecture | [REALTIME_PROTOCOL](REALTIME_PROTOCOL.md) | three namespaces, snapshot-per-change, typed on both sides |
| 4 | Game state machine | [STATE_MACHINE](STATE_MACHINE.md) | 110 `advance` steps from the lobby to the end for 10 + 10 + 5 questions |
| 5 | Security and authentication | [SECURITY](SECURITY.md) | scrypt passwords, JWT roles, single-use pairing codes, revocation, rate limits, CSP and other headers, threat register |
| 6 | Cloud deployment architecture | [DEPLOYMENT](DEPLOYMENT.md) · [`render.yaml`](../render.yaml) · [`vercel.json`](../apps/web/vercel.json) · [CI](../.github/workflows/ci.yml) | files written and checked locally; **not deployed** (§6) |
| 7 | Technical risks and testing requirements | [RISKS_AND_TESTING](RISKS_AND_TESTING.md) | 26-row risk register, test strategy, Phase 2 real-phone test plan |

### 2.2 The eleven modules of the brief (§5)

| Module | Phase 1 delivers | Still to come |
| --- | --- | --- |
| Main Game Screen | pairing gate, HUD (phase banner, ten team chips, boss meter, pause overlay, sound control), 3D scene host with WebGL fallback | race and boss scenes (P4), cinematics (P5) |
| Mobile QR Scanner | pairing, live status, latency and "last update" indicators, honest "scanning arrives in Phase 2" note | camera, OpenCV.js, orientation (P2) |
| Teacher Dashboard | login, game list, live control panel: phase stepper, next-step button, pause / resume / end (confirmed), team rename, pairing codes + QR + link, revoke all devices, event feed, connection / persistence / presence badges | answer tools, reopen (P3) |
| Game Session Manager | session registry, engine, state machine, write-behind persistence, restart recovery | — |
| Team Manager | the ten teams from content, rename | — |
| Question Manager | content loading and validation, per-session 25-question snapshot, role projections that never leak keys | answer checking (P3) |
| Score Manager | state reserved (`teams[].score`) | **P3** |
| Race Manager | — | **P4** |
| Boss Manager | state reserved and shown (`boss.hp` = 100) | **P4** |
| Audio Manager | Howler engine, autoplay unlock, persisted mute and volume, synthesized test jingle | recorded clips (P5) |
| 3D Scene Manager | scene registry, procedural stack-verification scene, error boundary and static fallback | real scenes (P4/P5) |

## 3. Verification evidence

Everything below except the last row was run locally on the final tree of this phase (Node 22.23, PostgreSQL 16).

| Check | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` (strict, `noUncheckedIndexedAccess`) | clean in all three workspaces |
| Lint and format | `npm run lint` (ESLint 10 + Prettier) | 0 problems |
| Tests | `TEST_DATABASE_URL=… npm test` | **28 + 321 + 339 = 688 passed, 0 failed, 0 skipped**; the server suite runs on PGlite *and* on native PostgreSQL |
| Build | `npm run build` | server bundle 101.7 kB (+ migrate CLI 11.9 kB, hash CLI 3.0 kB); web entry 384.9 kB (119.7 kB gzip) |
| End-to-end | `E2E_REQUIRE_WEBGL=1 npm run e2e` | **18/18 steps in 14 s**, scene reached `webgl`, no console errors, production CSP enforced |
| Audit | `npm run audit:prod` | 0 vulnerabilities (an advisory in `ws` was closed with an `overrides` pin) |
| Production boot | built server, `NODE_ENV=production`, scratch PostgreSQL 16 | 13/13 checks: refuses to start without `DATABASE_URL`, with a short `JWT_SECRET` or a wildcard origin; migrations apply; `/api/ready` reports `postgres` / `ok`; bootstrap teacher signs in, the dev account does not; CORS allows only the configured origin; security headers present. *Hand-run and not yet automated* ([RISKS_AND_TESTING §5](RISKS_AND_TESTING.md#5-test-data-and-tooling-notes)) |
| CI | the workflow's first run, on GitHub-hosted runners, for pull request 1 (commit `7a6d0a6`) | **all three jobs green on the first attempt**: typecheck + lint + tests on a PostgreSQL 16 service + build (1 m 51 s), dependency audit (18 s), browser e2e with WebGL required (1 m 10 s) |

What the end-to-end run proves (three real Chromium contexts — teacher laptop, 1080p projector, phone with touch — against
production builds; the web app is served from a *different origin* than the API with the real `vercel.json` headers, like
Vercel + Render): sign-in, game creation, pairing both devices, presence, live team rename on the projector, stepping
through the story to "Close answers", reveal, pause and resume on all screens, **a dropped projector and a dropped phone
each catching up on their own**, revoke-all and re-pairing, ending the game, sign-out and the deep-link guard.
Representative screenshots (all taken by that run):

| | |
| --- | --- |
| ![Landing](screenshots/01-landing.png) | ![Teacher panel in the lobby](screenshots/03-teacher-panel-lobby.png) |
| Landing: three role entry points and the server status | Teacher panel in the lobby, with the device pairing codes |
| ![Projector in the lobby](screenshots/05-display-lobby.png) | ![Scanner in the lobby](screenshots/07-scanner-lobby.png) |
| Projector: HUD, ten team chips, boss HP, the 3D scene | Scanner phone, paired and waiting |
| ![Projector with a question open](screenshots/09-display-question-open.png) | ![Scanner with answers open](screenshots/10-scanner-answers-open.png) |
| Projector while answers are open | Phone while answers are open |
| ![Teacher panel with answers open](screenshots/12-teacher-panel-answers-open.png) | ![Projector paused](screenshots/14-display-paused.png) |
| Teacher panel with the big "Close answers" button | Pause overlay on the projector |

### Clean-clone verification

A fresh `git clone` of the branch at commit `8e5c223` — the last commit that touches code; everything after it changes
documentation only — into an empty directory, then:

| Step | Result |
| --- | --- |
| `npm ci` | ok (6 s, warm npm cache) |
| `TEST_DATABASE_URL=… npm run check` | exit 0 — 28 + 321 + 339 = **688 tests passed** |
| `npm run build` | exit 0 |
| `E2E_REQUIRE_WEBGL=1 npm run e2e` | **18/18 steps in 14.0 s**, scene `webgl` |
| `npm run audit:prod` | 0 vulnerabilities |

So nothing the build, the tests or the browser run need is missing from version control or hiding behind `.gitignore`.

## 4. Phase 1 exit criteria

The eleven criteria were fixed in [RISKS_AND_TESTING §3](RISKS_AND_TESTING.md) before the work started.

| # | Criterion | Met | Evidence |
| --- | --- | --- | --- |
| 1 | Design set complete | ✔ | the documents in §2.1, reconciled with the code in this phase |
| 2 | Builds from a clean clone: install, typecheck, lint, test, build | ✔ | clean-clone run above |
| 3 | Teacher can log in; bad credentials rejected uniformly | ✔ | `auth.test.ts`, `http.test.ts` (same 401 for unknown user and wrong password, rate limited), e2e step 2 |
| 4 | Sessions with exactly 10 teams and a 25-question snapshot | ✔ | `session-manager.test.ts`, deferred constraint trigger tested on PGlite and PostgreSQL (`db.schema.test.ts`) |
| 5 | Display and scanner pair with single-use codes and connect over WebSocket | ✔ | `http.test.ts`, `realtime.test.ts`, e2e steps 4–7 |
| 6 | Role isolation; wrong, expired and revoked tokens rejected | ✔ | `realtime.test.ts` (handshake table, event whitelist per role, revocation by epoch) |
| 7 | Lobby → finished in exactly 110 steps; invalid transitions rejected; version rules | ✔ | `machine.test.ts`, `engine.test.ts` |
| 8 | Reconnect resyncs; a restarted server restores the lesson from the database | ✔ | `realtime.test.ts` ("a restarted server restores the lesson…"), `session-manager.test.ts`, e2e outage steps |
| 9 | Migrations apply to real PostgreSQL; constraints and RLS verified | ✔ | `db.schema.test.ts` and `db.contract.test.ts` on PGlite and native PostgreSQL; production-boot check with the built migrate CLI |
| 10 | No answer key in any non-teacher view | ✔ | `views.test.ts` (in Phase 1 not even the teacher view carries keys or question text) |
| 11 | Documentation matches the code and limitations are stated | ✔ | this report §5–§6; every doc was re-read against the code before merging |

## 5. Known limitations (on purpose, documented)

1. **The 3D scene is a stack-verification scene, not game art.** Toon-shaded primitives (snow, a gift box) prove React
   Three Fiber, the toon pipeline, the lazy loading and the WebGL fallback. Real models, rigs, the race and the boss are
   Phases 4–5. The limitation is recorded in [ARCHITECTURE §9](ARCHITECTURE.md), as the project rules require.
2. **No game audio.** The AudioManager is complete (unlock, mute, volume, clip registry) and plays a four-note test
   jingle so classroom speakers can be checked; pronunciation clips and effects arrive in Phases 3 and 5.
3. **The scanner has no camera, QR or orientation code — and no mock detector exists anywhere** in the repository
   (project rule). It pairs, shows status and says so on screen.
4. **Answer handling, scoring, race and boss logic are not built** (Phases 3–4). Phase 1 reserves the state they will own,
   so the persisted snapshot format will not change.
5. **Content is sample content.** The repository is public, so real answer keys must not be committed
   ([SECURITY §7](SECURITY.md), risk R11, owner question Q8).
6. **English UI only.** All strings come from a typed catalogue and the Thai fonts are bundled, so Thai can be added
   without touching components; `setLocale` exists but nothing calls it yet and `<html lang>` is static.
7. **Team identity on the projector is colour + emoji badge + name.** The team number is in each chip's accessible label
   and will be printed on the Phase 2 cards, but it is not drawn on the chip.
8. **One game-server instance by design.** Rate-limit and pairing stores are in memory and reset on restart
   ([DEPLOYMENT §6](DEPLOYMENT.md)).
9. **Audit events are at-least-once**; a rare duplicate row in `game_events` is possible after a lost commit
   acknowledgement ([DATABASE §6](DATABASE.md)). Nothing derives state from that table.
10. **Teacher accounts come from the bootstrap variables only** (no sign-up or password-change screen). The
    `teacher` / `reindeer` development account exists only in development with the in-memory store.
11. **Console warning:** `@react-three/fiber` 9.8 constructs `THREE.Clock`, which three 0.187 deprecates (risk R26).
12. **CSP `connect-src https: wss:` is broad** until the production API origin is known (risk R25).

## 6. Not verified yet — and why

These are *unknowns*, not failures. Each has an owner and a phase.

| Not verified | Why | Closed by |
| --- | --- | --- |
| A real **Supabase** project (pooler, SSL, advisor) | no project or connection string was available; the migrations and every repository run on PostgreSQL 16 and PGlite, and the Supabase-only roles are exercised by tests that create them. Migrations were **not** applied to any real project | owner creates a project; Phase 6 (earlier on request) |
| **Render** and **Vercel** deployments | no accounts attached; `render.yaml` and `vercel.json` parse, and the e2e run serves the web build with the real `vercel.json` headers from a different origin than the API | Phase 6 ([R24](RISKS_AND_TESTING.md)) |
| **Real phones and cameras** | Phase 2 by definition; the test matrix is in [RISKS_AND_TESTING §4](RISKS_AND_TESTING.md) | Phase 2 |
| **Other browsers.** The e2e run uses Chromium only; Safari (iOS and macOS) and Firefox were not tried | no devices available in this environment | Phase 2 (phones) and Phase 6 (matrix) |
| **Projector PC performance** on a weak school machine | the scene is a placeholder; a real benchmark needs the real scene | Phase 4 |
| **Screen-reader and keyboard-only review** by a person | automated checks only: contrast ratios are asserted, roles and labels are tested, focus rings and reduced motion are in place | Phase 6 |
| **Classroom Wi-Fi**, load and soak | needs the real network and 10–20 concurrent sessions | Phase 6 |
| **Thai wording** of any UI | none written yet | when Thai UI is commissioned (owner question Q5) |

## 7. For the project owner

Decisions and inputs that would unblock the next phases (full list: [GDD §12](GDD.md)):

1. **Phase 2 prerequisites:** which phones will the teacher use (an iPhone, an Android, both?), how far from the
   cards will they stand, and can the cards be printed in A4 matte? The detection library is chosen by benchmarking on those
   phones, not in advance (R1–R4).
2. **Boss maths (Q1):** with 100 HP and 10 damage per correct answer, ten correct answers defeat the boss — possibly
   within the first question. The confirmed rules are implemented as written; the owner may want more HP or a different
   presentation before Phase 4.
3. **Content and repository (Q6, Q8):** who writes the real questions and pictures, and should the repository become
   private (or the questions live only in the database)?
4. **Supabase:** create a project when convenient and keep the connection string private (never in a chat, an issue or a
   pull request). Migrations will not be applied to it without your say-so.
5. **GitHub default branch:** this repository had no `main`; the default branch was the development branch. `main` was
   created from the initial commit so that pull requests can target it, as `CLAUDE.md` requires. Setting `main` as the
   default branch in the repository settings is recommended.

## 8. Reproducing everything

```bash
npm ci
TEST_DATABASE_URL=postgresql://reindeer:reindeer_dev@localhost:5432/reindeer_test npm run check   # types, lint, 688 tests
npm run build                                                                                     # server + web
E2E_REQUIRE_WEBGL=1 npm run e2e                                                                   # needs Chromium
npm run audit:prod
```

`TEST_DATABASE_URL` is optional (without it the database suites run on PGlite only); see
[DATABASE §4](DATABASE.md) for the one-off role setup on a plain PostgreSQL server. `node e2e/run-e2e.mjs --docs` refreshes the
screenshots in this directory.
