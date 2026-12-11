# Phase 4 report — the 3D race, the shared boss battle and the podium

> **Status: Phase 4 is built, tested and documented (2026-12-11). It has been verified in simulation only: no real classroom
> computer, projector, iPhone, Supabase project or hosted deployment was involved, and the frame rate has only been measured
> with software rendering.** The Phase 2 acceptance with a real iPhone is still pending
> ([PHASE2_REPORT.md](PHASE2_REPORT.md), [CARDS.md §8](CARDS.md)).
> Scope of the phase: the 3D race, the shared boss battle and the podium. **Phase 5 (final 3D assets, sound, opening and
> ending cinematics) has not been started** and will not be until the owner asks for it ([CLAUDE.md](../CLAUDE.md)).
>
> **Later update:** Phase 5 has since been built ([PHASE5_REPORT.md](PHASE5_REPORT.md)). The opening and ending films replaced the
> stack-check screen and the game now has sound; the text below describes the state at the end of Phase 4 and is kept as it was.

## 1. Summary

Before this phase the projector showed questions and a scoreboard, and the shared boss's HP was only a bar. Phase 4 turns
the results into the game the story promises: after each activity the ten reindeer **run**, the Battle of Christmas is
fought in an **arena** against one shared Grinch, and the game ends on a **podium**.

What each screen does now:

| Screen | Phase 4 behaviour |
| --- | --- |
| **Projector — the race** | after the Emoji Challenge, after the Picture Quiz and after the battle, the ten reindeer run from where the previous leg left them to where their right answers have taken them, towards the Grinch's lair. One **name plate** per lane (team badge, name, points), **medals 1 · 2 · 3** for the best three (a number as well as a colour) and a one-line caption ("Red Rockets is in front!") |
| **Projector — the battle** | the boss question sits beside the arena; when the teacher reveals, **every right answer is one hit** on the shared Grinch (−10 HP each), the strength meter follows the published HP, the caption says "4 hits this round · 60 strength left", and the Grinch goes down when the HP reaches 0 |
| **Projector — the podium** | the best three on their steps (teams on equal points share a step and a medal), the other teams around the tree, the ranking of all ten, three **awards** (Emoji Master, Picture Pro, Boss Buster) and confetti |
| **Teacher dashboard** | unchanged — it never depended on the 3D scene. *Finish the game* after the podium closes the session |
| **Scanner phone** | unchanged |

| | |
| --- | --- |
| Rules delivered | race position = right answers × 4 units on a 100-unit track · three legs, published when each race screen opens · competition ranks by points (1, 1, 3 …) · one award per activity, shared between tied bests · the boss is a **single, shared** 100 HP that every right answer lowers by 10 |
| Wire protocol | version **3**: the projector's view gains `race` (legs, running leg, each team's `from` / `to` / `rank`, the awards); no verdict, key or per-team answer is added |
| Database | **no new migration** — the race is derived from the answers already stored; the engine snapshot is unchanged |
| Code added | web +5,021 / server +156 / shared +70 / e2e +435 lines, **plus 3,217 lines of tests** (web 2,737 · server 410 · shared 70) — 105 files under `features/scene3d` alone, 32 of them tests |
| Automated tests | **1,642 tests in 124 files** (Phase 3 had 1,347 in 88): shared 69 · cards 23 · vision 78 · server 440 · web 1,032 — §3.5 |
| Browser run | `npm run e2e`: **34 steps** (28 in Phase 3), WebGL required, under the production security headers; it now plays a whole game and reads the 3D back. On the development machine it takes about two minutes and passed three times in a row; on the GitHub runner it takes about six, and its first run there **failed** until the projector was given a browser of its own (§5, finding 12). Six new screenshots in [`docs/screenshots/`](screenshots) |
| Dependencies | **no new dependency** (three and `@react-three/fiber` were already installed in Phase 1); `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities** |

**What was verified, and how.** The server rules as pure functions and through real Socket.IO clients; the scene layout,
poses, timelines and sizes as pure functions; every component with Testing Library; and the whole game in **real
Chromium with WebGL** (software-rendered), where the canvas is read back — triangle count, draw calls, frame rate — and a
screenshot of it is decoded to prove the picture is neither blank nor one flat colour.

**What was NOT verified, and it matters.** Nobody has seen this on a real classroom computer or projector, so **the frame
rate there is unknown** (the only frame rates measured are 6–19 fps from a software renderer, which is not a benchmark).
The reindeer, the Grinch, the arena, the podium and the tree are **procedural stand-in models built in code**, and the
opening and ending cinematics are still the Phase 1 stack-check screen. Only Chromium ran. See §6.

## 2. Deliverables

| Area | What | Where |
| --- | --- | --- |
| Shared contract | race constants (`RACE_TRACK_LENGTH` 100, `RACE_UNITS_PER_CORRECT` 4, the three legs), `RaceView` / `AwardView` in the projector's view, protocol version 3 | `packages/shared/src/constants.ts`, `domain/views.ts` |
| Race Manager (server) | positions per leg, competition ranks, awards — all derived from the answer list, never counted twice | `apps/server/src/game/race-manager.ts`, `views.ts` |
| Scene Manager (web) | one pure function from phase to scene (`race`, `boss`, `podium`, `stack-check`), lazy-loaded scenes, error boundary, static fallback, context-lost notice | `features/scene3d/scene-manager.ts`, `SceneHost.tsx`, `SceneErrorBoundary.tsx`, `SceneFallback.tsx` |
| 3D core | canvas wrapper, toon material (4-band gradient) with an inverted-hull outline, vertex-coloured merged geometry, camera fitting, adaptive quality, a stats probe | `features/scene3d/core/` |
| Characters | ten reindeer (team colour, scarf, badge), the Grinch, with poses (run, cheer, strike, fall) | `features/scene3d/characters/` |
| Scenery | pines, snowfall, mountain, sky, lights, Christmas tree, presents | `features/scene3d/scenery/` |
| Race scene | track with three marks and a finish, run timeline, herd poses, the lair, light string, lane **plates**, caption | `features/scene3d/race/` |
| Boss scene | arena, squad, the Grinch actor, projectiles, floating damage numbers, the **battle director** and plan, caption | `features/scene3d/boss/`, `display/BossMeter.tsx` |
| Podium scene | podium steps with numerals, the herd, confetti, the awards, the full ranking | `features/scene3d/podium/` |
| Display integration | one stage per situation (question replaces the scene; the boss question sits beside it), the strip of ten team chips returns when the scene is not showing the plates | `features/display/DisplayScreen.tsx` |
| Tests | 295 more tests than Phase 3 (server +18, shared +7, web +270) | beside the code |
| Browser run | whole game, scene budgets, picture check, six new screenshots | `e2e/run-e2e.mjs` |
| Documentation | GDD, state machine, realtime protocol, architecture, design system, risks and testing, README, CLAUDE.md, this report | `docs/` |

The scenes are **code-split**: the display's 3D library chunk (Three.js and React Three Fiber) is about 918 kB (242 kB
gzipped), each scene adds 8 – 14 kB and the shared reindeer model 20 kB, and the build output shows that none of it is
referenced from the teacher, scanner or lab chunks — only the display route downloads it.

## 3. Evidence

### 3.1 How it was checked

| Layer | What it proves | Tooling |
| --- | --- | --- |
| Rules | positions, ranks, awards, publication timing, ties, reopen, restore | Vitest on `race-manager.ts`, the views and the engine; the whole-lesson wire test |
| Layout and animation maths | lanes, camera fit, plate size and placement, the run timeline and herd poses, character poses, battle plan, podium layout, confetti | Vitest on pure functions (no GPU needed) |
| Components | plates, caption, meter, rankings, awards, scene host, display screen | Testing Library on jsdom, with the scene mocked where WebGL is not the point |
| Whole game | everything above together in a real browser with real WebGL | `npm run e2e` (Playwright, Chromium, SwiftShader) |

During development the scenes were also looked at in screenshots taken through a temporary preview page (not part of the
repository). The screenshots the e2e takes and `docs/screenshots/` keep are the repeatable evidence.

### 3.2 The race rules and where each is tested

| Rule | Test |
| --- | --- |
| A team's position is its right answers in the published legs × 4, never beyond 100 | `race-manager.test.ts` |
| A leg is published only when its race screen opens, so the track never shows how an unrevealed question went | `race-manager.test.ts` (a table over every phase, and *the race over a whole game*, including a check that the current question stays out of the track); e2e |
| The reindeer run from where the previous leg ended to where this one ends; outside a race screen they stand still | `race-manager.test.ts`; `herd-pose` and `track` tests |
| Ranks are competition ranks by **published points** (1, 1, 3), so a team with no points can still rank but gets no medal | `race-manager.test.ts`; `RacePlates` tests |
| Awards: the team(s) with most right answers in an activity, only if somebody got one right; ties share | `race-manager.test.ts`; `PodiumAwards` tests |
| A reopened answer takes its steps back (the position is derived from the list of active answers) | `race-manager.test.ts` |
| A restored session shows the same race | **by construction, not by a dedicated test**: the race has no state of its own, it is a function of the answers, which the snapshot and restart tests already restore |
| The field is called `rightAnswers`, never `correct`, so the leak check on the projector's JSON still means something | `views.test.ts`; the wire test |

### 3.3 The shared boss, and what the screen may play

The server decides the HP and every hit; the client's **battle director** turns two published states into a short plan
(one strike per right answer) and plays it **only when the reveal arrives while the screen is looking** — never on a
reconnect, never when the screen joins in the middle of a round, and never with reduced motion. In every case the meter ends
on the published HP. Tests cover each of those cases (`BattleDirector.test.ts`, `battle.test.ts`, `BossMeter.test.tsx`,
`BossCaption.test.tsx`, `DamagePops.test.tsx`).

The real browser run fights a whole battle: the meter goes **100 → 60 → 30 → 0 → 0 → 0** over the five questions with the
captions "4 hits this round · 60 strength left", "3 hits this round · 30 strength left" and, once the Grinch is down,
"The Grinch is down! Every right answer still scores points." — the questions after the boss falls are still played and
still score, as the rules say (GDD Q1).

### 3.4 Real browser, real WebGL, production policy

`npm run e2e` (WebGL required with `E2E_REQUIRE_WEBGL=1`, as in CI) drives three devices — the teacher's laptop, the
projector and the phone with a fake camera — through the whole lesson. The projector has a Chromium of its own (a real
projector is another computer), the laptop and the phone share one, and the Scanner Lab runs in a fourth. It checks, on
the projector:

* **the lobby** — ten plates in lane order;
* **after the Emoji Challenge** — Red Rockets 100 points, first place; Dasher second; medals "1, 2"; the headline "Red Rockets
  is in front!"; the award "Emoji Master: Red Rockets (10 right)";
* **after the Picture Quiz** — 200 / 140 / 30 points, medals 1, 2, 3, the reindeer continuing from where they stood; the
  award "Picture Pro: Red Rockets and Dasher (10 right)";
* **the Battle of Christmas** — the arena, then the meter and captions above;
* **the result of the battle** — "The Grinch is defeated!", the plates 250 / 190 / 30 / 30 / 10 with medals "1, 2, 3, 3", and
  "Boss Buster: Red Rockets and Dasher (5 right)";
* **the podium** — ten ranking rows ("1. Red Rockets: 250 points", "3. Dancer: 30 points", "3. Prancer: 30 points",
  "5. Vixen: 10 points", the rest "6."), three award pills;
* ***Finish the game*** — "The game is finished.", the headline "Merry Christmas!", the podium stays; and a **second game ended
  early** is closed for everybody.

For each real scene the run reads the canvas's own statistics and fails outside **2 000 – 150 000 triangles** and
**5 – 400 draw calls**, or when a screenshot of the canvas has fewer than 40 colours or one colour fills 80 % of it.
The figures of the last of three runs (software rendering, opened with `?quality=high` so the adaptive quality cannot move them; the battle varies a little with the strikes on screen):

| Scene | Triangles | Draw calls | Frame rate (software) | Colours |
| --- | --- | --- | --- | --- |
| Race (after the Emoji Challenge and after the Picture Quiz) | 106,862 | 191 | 6 fps | ≈ 1,390 |
| Arena (boss introduction) | 78,782 | 190 | 7 fps | ≈ 1,000 |
| Battle (with the strikes) | 80,438 | 200 | 19 fps | ≈ 1,120 |
| Result of the battle | 106,862 | 191 | 7 fps | ≈ 1,400 |
| Podium (and the finished game) | 84,574 | 187 | 7 – 8 fps | ≈ 1,440 |

**These frame rates are what a CPU draws in a container. They say nothing about a school PC.** The triangle and draw-call
counts are what matter here: they are device-independent, and they stay well inside the budget.

The run also still checks what earlier phases proved: no console error or uncaught exception in any browser, the
production headers, the camera path, the reconnections.

### 3.5 Automated tests

| Package | Phase 3 | Phase 4 |
| --- | --- | --- |
| shared | 62 | **69** |
| cards | 23 | 23 |
| vision | 78 | 78 |
| server | 422 | **440** |
| web | 762 | **1,032** |
| **Total** | **1,347** (88 files) | **1,642** (124 files) |

`npm run check` — typecheck, lint with `--max-warnings=0`, Prettier and all tests, the database tests on **PostgreSQL 16** —
passed with **no skipped tests**. `npm run build` and `npm run audit:prod` passed (0 vulnerabilities).

### 3.6 Layout and accessibility checks

* Plates are **HTML over the canvas**, never 3D text, so team names — Thai included — are crisp, selectable and as large as
  the room needs. A long name (up to the 24 characters a team may have) shrinks in steps and wraps onto a second line, never
  below 14 px, instead of being cut off; Thai tone marks were checked in a 2× screenshot.
* Every plate and every podium row has **one** spoken label ("Rudolph, 30 points, First place"); the printed text inside is
  hidden from the accessibility tree so nothing is read twice.
* The medals are a number as well as a colour; the new medal colours are in the contrast test.
* **Reduced motion:** the race, the battle and the podium show their final picture and play nothing.
* The screens were looked at in screenshots at 1920 × 1080 and 1600 × 900.

## 4. Phase 4 exit criteria

The full table is [RISKS_AND_TESTING §4B](RISKS_AND_TESTING.md). Summary:

| # | Criterion | State |
| --- | --- | --- |
| 1–2 | Race rules decided by the server; the projector's view carries no new secret | ✔ |
| 3 | The scenes render from the published view alone | ✔ |
| 4 | Shared boss: one hit and 10 damage per right answer, meter follows the published HP | ✔ |
| 5 | Names and scores stay readable (plates, medals as numbers, long names) | ✔ |
| 6 | Reduced motion plays nothing | ✔ |
| 7 | No blank screen if WebGL is missing, the scene crashes or the context is lost | ✔ |
| 8 | Triangle and draw-call budgets, non-blank pictures | ✔ (software rendering) |
| 9 | The whole game plays in real browsers under the production policy | ✔ |
| — | **A real projector computer: frame rate, legibility from the back row, colours** | ☐ **owner** |

## 5. Findings and decisions

1. **The race is derived, like the scores.** A team's position comes from the list of active answers (right answers in the
   published legs × 4), not from a second counter, so reopening an answer takes the steps back by itself and a restored
   session shows the same race. A leg is *published* when its race screen opens — after the activity, not while its questions
   are still being revealed one by one — so the track can never tell the class how an unrevealed question went.
2. **A team's rank is by points, its position on the track by right answers — and they agree.** Both come from the same list;
   they are separate numbers because the track is capped at 100 units and the points are not.
3. **`rightAnswers`, not `correct`.** A server test searches the projector's JSON for the word "correct" to prove no verdict
   leaks before the reveal. The race and the awards needed a count of right answers, so the field has another name rather than
   the test a hole.
4. **The screen plays only what it is shown live.** A strike animation is a consequence of seeing the reveal arrive, not of
   the state it leaves behind: a projector that reconnects mid-round or joins late shows the published state with no replay.
   This is what keeps the picture from ever disagreeing with the server.
5. **A failed scene must not take the team names with it.** On the race and the podium the names and scores are drawn by the
   scene's own plates, so a missing WebGL or a crashing scene would have left a screen with no teams on it. Found by reading
   the flow, not by a test: the scene now tells the screen when it has failed (`onFailedChange`) and the **strip of ten team
   chips returns**; tests cover five phases. A *lost* GPU context is different — the scene stays and a notice says it is
   being restored (a test for this path was missing and was added during the final lint pass).
6. **Question screens replace the race scene; the boss question sits beside the arena.** The emoji and picture questions need
   the whole screen, so the track disappears while a question is up and returns for the next race. The boss battle is the
   exception on purpose: the question is on the left 54 % and the arena on the right 46 %, so the class sees the hits land.
7. **Stand-in art, on purpose and in writing.** The brief forbids replacing real assets with unrelated placeholders without
   documenting it. Everything here is a *real* model of the right thing — a reindeer that looks like a reindeer — built from
   code so that the game could be tested end to end; each character is one component, so Phase 5 swaps in authored assets
   without touching the scenes. It is listed in [ARCHITECTURE §9](ARCHITECTURE.md), the README and R34 in the risk register.
8. **Measuring found a wrong constant.** The reindeer's `topY` said 1.6; the real antler tips are at 2.3. Nothing drew from
   it, so the picture was right — which is how it stayed wrong — but anything that came to rely on it (a badge, a camera fit)
   would have been off. Corrected, and a test now measures the real geometry against the constant.
9. **Phase 4's code had never been linted.** Running ESLint with `react-hooks` over it found 19 problems (a memo that was not
   an inline function, a hook-returned value being mutated, type-only imports); all fixed, and `npm run check` is clean with
   `--max-warnings=0`.
10. **The e2e had a test-script bug at its last step**, not a game bug: the *Finish the game* helper waited for the *Next step*
    button to come back after the last step, and it does not exist any more once the game is finished. The helper now clicks
    it directly. Two full runs after the fix passed.
11. **Decisions taken for the owner's open questions** ([GDD §12](GDD.md)): Q1 *the rules stay as they are and all five boss
    questions are always played*; Q3 *ties share a rank, a medal and a podium step*; Q9 *an original "Grinch-inspired" design*.
    Each can be changed; none of them is hidden.
12. **The first run of the e2e on GitHub failed, and it was the test rig, not the game.** Everything passed locally, three
    times, but on the GitHub runner the step "the camera reads a printed card turned to C and then to A" timed out after 30 s
    (CI had needed 4.5 s for it in Phase 3, and now took 14.3 s; the projector's pairing step had doubled too, 4.9 s → 10.1 s).
    **The cause is inferred, not proven:** the projector, which now draws about 107,000 triangles in *software* on a two-core
    machine, shared one Chromium (one graphics process) and the CPU with the phone page, and the phone's camera, vision
    worker and card reader were starved. No local attempt reproduced it (two cores, one core, a 4K projector window all
    passed), so the fix removes the sharing rather than a bug found: **the projector now has a browser of its own** — which is
    also how it is used in a classroom — and its window shrinks to 480 × 270 while the phone's camera and the Scanner Lab are
    being tried. The run also prints how long each step took, and the lobby scene's triangles, draw calls and frame rate, so
    the next slow step is visible instead of a bare timeout. The second run on GitHub passed all 34 steps in 374 s (the
    camera step took 5.5 s), and the watchdog was raised from 10 to 12 minutes, because the job's own limit is 15. Two more
    things came out of the CI log: the heavy 3D steps are 3–4× slower there than on a laptop (the lobby scene drew at 12 fps,
    the battle at about 2), and nothing in the game depends on that speed — the server decides every result, so a slow
    screen only animates more slowly. It is another reason to rehearse on the real classroom computer (§6).

## 6. Limitations and what was not verified

* **Frame rate on real hardware is unknown.** 6 – 19 fps in the e2e is a CPU renderer in a container. The scenes are inside
  a conservative budget (≈ 80 – 107 k triangles, ≈ 190 draw calls, three cheap lights, no shadow maps, a capped and adaptive pixel ratio), but only a
  rehearsal on the classroom computer can say whether it is smooth. If it is not, the first lever is the picture's own
  resolution (it already lowers itself step by step below about 22 fps, [GDD §8](GDD.md)); a lower-detail variant of the
  scenes is the next step and has not been built.
* **The 3D models are procedural stand-ins** (reindeer, Grinch, arena, podium, tree, mountain, presents). They are real shapes
  in a consistent toon style, not authored art, and they will not match what a modeller would draw. Phase 5 replaces them.
* **`intro` and `ending` still show the Phase 1 stack-check screen.** The opening and ending cinematics, the story beats and
  "Santa forgives the Grinch" are Phase 5; the podium is the last real scene.
* **There is no sound in the race or the battle yet** — no run, strike or cheer effects, no music (Phase 5). The word
  pronunciation is still the browser's voice.
* **Only Chromium ran.** Edge shares its engine; Safari and Firefox were not run (the display is specified as the latest
  Chrome or Edge, [Risks R23](RISKS_AND_TESTING.md)).
* **Ten reindeer colours on a real projector** — projectors wash colours out. Every team also has its own emoji badge, name
  and number, so no result depends on colour alone, but nobody has checked whether the ten colours are easy to tell apart
  from the back of the room.
* **Boss maths unchanged (GDD Q1):** ten right answers in total kill the boss, possibly during question 1 or 2. The caption
  says the remaining questions still score, but the class may find a boss that falls early less dramatic than a long fight.
  If you want a longer battle, the options are in the GDD; it is a one-constant change on the server.
* **A WebGL-less computer** gets the static picture and the strip of ten teams (tested), not a 2D race.
* **Nothing ran on live infrastructure** — no Supabase project, Render service or Vercel deployment.
* **The Teams table of the dashboard** still scrolls sideways on a phone-sized window (Phase 1 layout).
* Everything in [PHASE3_REPORT §6](PHASE3_REPORT.md) that is about real phones, sample pictures, the browser voice and real
  questions still applies.

## 7. For the project owner

1. **Run the game once on the real projector computer** — the one you will use in class, in its own browser. Walk through
   the lobby, the first race and the battle (the *Enter answer* button on the teacher dashboard is the quickest way to give
   teams answers without cards). Tell me: is it smooth; can the back row read the plates, the captions and the meter; are
   the ten colours easy to tell apart. Tell me the computer's model and browser if it stutters. (The picture lowers its own
   resolution when frames take too long; adding `?quality=high` to the display address turns that off, to compare.)
2. **Look at the stand-in models** in `docs/screenshots/16`–`21` (or live) and tell me what to change *before* Phase 5 spends
   its time on the finished art: the reindeer, the Grinch (and whether you want a more original villain, GDD Q9), the arena.
3. **Decide the boss maths (GDD Q1)** if the early defeat bothers you.
4. **Still open from earlier phases:** the real-iPhone card test (Scanner Lab, [CARDS §8](CARDS.md)), the OpenCV / security
   policy (Q10), the real seating distance and whether the phone is hand-held or on a stand, replacing the sample questions
   and pictures, the public-repository question (Q8), and making `main` the repository's default branch.
5. **When you want Phase 5** (final 3D assets, animation polish, sound, the opening and ending cinematics) say so — it has
   not been started.

## 8. Reproducing everything

```bash
npm run check                    # typecheck + lint + all tests (set TEST_DATABASE_URL to include native PostgreSQL)
npm run e2e                      # builds both apps, plays a whole game in real Chromium with WebGL (E2E_REQUIRE_WEBGL=1)
node e2e/run-e2e.mjs --docs      # the same, and refreshes docs/screenshots/
npm run audit:prod               # production dependencies, high and above
```
