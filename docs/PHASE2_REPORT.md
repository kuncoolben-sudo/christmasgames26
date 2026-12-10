# Phase 2 report — the QR cards and the A/B/C/D card reader

> **Status: Phase 2 is built, tested and documented (2026-12-10). Acceptance with a real iPhone has NOT been done — it is
> the project owner's step, and the Scanner Lab exists to make it quick** ([CARDS.md §8](CARDS.md)).
> Scope of the phase: the QR card system and the orientation detection for A/B/C/D, tested with phones.
> **Phase 3 (the two quizzes and scoring) has not been started** and will not be until the owner asks for it
> ([CLAUDE.md](../CLAUDE.md)).

## 1. Summary

The owner's inputs: *the scanner is an iPhone; each card is four A4 sheets printed and joined into one QR card.* Phase 2
delivers exactly that: ten print-ready team cards, a card reader that runs on the phone, the scanner screen the teacher
uses, a server check that a card belongs to a team of the game, and a stand-alone **Scanner Lab** for trying the printed
cards on a real phone before the game is deployed.

**What was verified, and how.** The reader was measured on thousands of *simulated* camera pictures (distance, turn,
tilt, blur, noise, glare, gaps, hands, mis-assembled cards); the ten **real print files** were rasterised and read back;
and the whole path — camera, worker, WebAssembly reader, `scan:check` on the real server, the production security
policy — ran in **real Chromium with a fake camera playing a video of the printed card**. In all of it the reader
**never reported a wrong letter**; when it was unsure it said "between two letters" or nothing.

**What was NOT verified, and it matters.** No real iPhone has looked at a real printed card. A simulated picture has no
autofocus hunting, rolling shutter, video compression or real reflections. So Phase 2 is *built and verified in
simulation*, not *accepted*. The procedure, the pass/fail criteria and a tool that produces a copy-and-paste report are
ready ([CARDS.md §8](CARDS.md)); the result is the owner's to obtain. §6 lists every limit.

| | |
| --- | --- |
| New packages | `@reindeer/cards` (card layout, artwork, print build) · `@reindeer/vision` (the card reader) |
| Code (without tests) | cards 1,296 lines · vision 2,554 (of which the synthetic-camera test kit 1,138) + scripts 802 · web scanner 2,671 · Scanner Lab 830 · shared contract 202 · server resolver 26 |
| Automated tests | **983 tests in 73 files** (Phase 1 had 688): shared 47 · cards 23 · vision 78 · server 331 · web 504 — §3.6 |
| Browser run | `npm run e2e`: **20 steps** (18 in Phase 1 + the camera step + the Lab step), under the production security headers, no console errors |
| Print files | 10 cards × 4 A4 pages as PDFs + `all-teams.pdf` (40 pages) + previews, 1.5 MB in [`print/`](../print) |
| Benchmark | **188 rows × 24 = 4,512 simulated pictures**: 93 conditions with the main reader, 59 with the fallback, 30 rescue-stage rows, 6 with the dot check switched off on purpose — [PHASE2_BENCHMARK.md](PHASE2_BENCHMARK.md) |
| Dependencies | `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities** (new runtime dependencies: zxing-wasm, jsQR, OpenCV.js) |

## 2. Deliverables

| # | Required by the brief | Where | State |
| --- | --- | --- | --- |
| 1 | 10 unique QR cards, one per team | [`print/cards`](../print/cards) · [`packages/cards`](../packages/cards) | built; PDFs read back correctly (§3.5) |
| 2 | A card the owner can make from 4 A4 sheets | layout in millimetres, scale ruler and cut ticks on every sheet | built; **printing/assembling not yet tried on the owner's printer** |
| 3 | Answer by rotating the card to A/B/C/D | [`@reindeer/shared`](../packages/shared/src/domain/cards.ts) (contract) · [`@reindeer/vision`](../packages/vision) (reader) | built; ±25° tolerance, refusal band around the diagonals |
| 4 | Orientation from the QR corners **plus asymmetric markers** | `pose.ts`, `markers.ts` (printed dots A 1 … D 4) | built; markers can only veto |
| 5 | OpenCV.js + a QR decoding library | zxing-wasm (primary), jsQR (fallback), OpenCV.js (optional clean-up) | built; **OpenCV is off in production** (§5.5, GDD Q10) |
| 6 | No mock detector as the final implementation | no mock anywhere; tests use synthetic *pictures*, not a synthetic detector | held |
| 7 | Test with real smartphone cameras | Scanner Lab + the procedure | **tooling ready, test not done** |
| 8 | Mobile scanner screen | camera, outline + letter badge, ten team tiles, hints, card check, details | built |
| 9 | Server validation | `scan:check` (a dry run, changes nothing); `scan:submit` is Phase 3 | built |
| 10 | Documentation | [CARDS](CARDS.md) · [PHASE2_BENCHMARK](PHASE2_BENCHMARK.md) · this report · GDD §6–7, protocol, security, architecture, risks, deployment updated | done |

### 2.1 The physical card

Four A4 sheets (portrait, 2 × 2) make a card **396 × 570 mm**: each sheet keeps a 12 mm white margin on its two outer
sides and has the margin cut off on the two inner sides. The QR symbol is **version 1 (21 × 21 squares), error
correction H, 10.5 mm per square — 220 mm across** — with a 31.5 mm quiet zone. The seams (where the sheets meet) fall
*between* two squares and away from the three big corner squares, so a joint that is a little open still reads (§3.2).
Around the symbol: the team number, emoji and name (twice, the lower one upside down), the letters **A B C D** on the
four edges, and a row of marker dots on each edge (A one filled dot … D four). Each sheet has a 100 mm ruler in the
discarded margin, to check that the printer did not shrink the page.

The payload is `RR1-T07-Q` (format, card code, check character): nine characters, so the symbol stays at version 1.

## 3. Evidence

### 3.1 How it was measured

`packages/vision/src/testing` is a *synthetic camera*: it draws the real card artwork (the ink model, or the real print
file) into a 1280 × 720 picture through a perspective transform, then applies one difficulty at a time. The reader under
test is the same code that runs on the phone. Every row is **24 pictures**; "wrong" means a letter was reported that is
not the one the card shows. Everything below is `zxing` with the dot check on, unless stated; the full tables (also for
jsQR and the rescue stage) are in [PHASE2_BENCHMARK.md](PHASE2_BENCHMARK.md).

**Across the 182 rows that run with the dot check on (4,368 pictures): 0 wrong letters.** Failures are always "not found"
or "between two letters". The other 6 rows (144 pictures) switch the dot check off *on purpose*, to show what it is worth
(§3.2, "Card glued wrongly").

### 3.2 Results

| Condition | Result (24 pictures each) |
| --- | --- |
| **Distance** — pixels per printed square, clean | 2, 2.5, 3, 3.5, 4, 5, 6, 8, 12, 20, 30 px: **24/24 correct at every size**. Decode ≈ 5 ms. |
| **Turn** — degrees off the nearest letter | 0, 10, 15, 20, **24°: 24/24 correct**; **28°, 35°, 45°: 24/24 "between two letters"** (refused). |
| **Tilt** away from the camera (yaw/pitch) | up to 45° (either axis): 24/24; yaw 50° + pitch 30°: 20/24; yaw 60°: 18/24; yaw 65° + pitch 20°: 15/24; yaw 70°: 3/24. Misses only. |
| **Sensor noise** (σ in grey levels, 5 px/square) | 0, 4, 8, 12, 16, 24: **24/24**. |
| **Blur** (σ in pixels, 6 px/square) | 0 … 2.4 px: **24/24**. |
| **Low light / contrast** (gain) | 1, 0.6, 0.4, 0.25, **0.15: 24/24** (the dot check can say "unsure" in the dimmest). |
| **Glare patch / shadow across the card** | **24/24** both. |
| **Gap between the four sheets** | 0, 0.5, 1, 2, **3 mm: 24/24**. |
| **Combined stress** (small + blur + noise + low contrast) | 4 px + blur 1 + noise 8 + gain 0.5: **24/24**; 3 px + blur 1 + noise 8 + gain 0.6: **1/24**; 3 px + blur 1.4 + noise 12 + gain 0.4: 0/24; 4 px + blur 1.8 + noise 16 + gain 0.3 + tilt 35°: 0/24. |
| **Motion** — a moving hand (smear in pixels) | 6 px/square: smear 0, 4, 8 px **24/24**, 14 and 20 px **0/24**. 4 px/square: smear 4 px 24/24, **8 px 0/24**. |
| **A hand on the card** | thumb over the middle of the data: 24/24 · thumb over one big corner square: **0/24 (missed)** · sleeve or skin over the edge dots or over everything below the symbol: 24/24. |
| **Card glued wrongly** (QR sticker turned 90°, 180°, 270°; 3, 4, 6, 12 px/square) | with the dot check: **24/24 refused in every row, 0 wrong**. **Without** it: **24/24 read as a wrong letter in every row.** |
| **Position** of the card in the picture | centre and corners: 24/24. |

### 3.3 The two readers and the extra clean-up

| | zxing-wasm (primary) | jsQR (fallback) |
| --- | --- | --- |
| Smallest clean size read | 2 px per square, 24/24 | 3 px (83 %); 2–2.5 px: 0 % |
| Tilt | 45°: 24/24 | 45° yaw: 2/24; 35° yaw + 20° pitch: 16/24 |
| Dim (gain 0.25 / 0.15) | 24/24 · 24/24 | 22/24 · 1/24 |
| Time per picture (dev machine) | ≈ 5 ms (12–14 ms with heavy noise) | ≈ 70–100 ms |

jsQR is therefore only a fallback for a browser without WebAssembly. The **OpenCV.js clean-up** (sharpen, enlarge ×2) rescues
*marginal* pictures: "3 px + blur 1 + noise 8 + gain 0.6" 1/24 → 23–24/24; "2.5 px + blur 1 + noise 8" 9/24 → 24/24; "2 px + blur
0.7 + noise 4" 8/24 → 23–24/24. It cannot help heavy blur, motion smear or the tilted-and-dim case (still 0/24), and it
is slow: on the development machine a picture takes about 20–90 ms in total when the clean-up has to work, against ≈ 5 ms
for the plain read. It is built, tested against real OpenCV.js, and **switched off in production by the security policy**
(§5.5).

### 3.4 The real print files

`npm run cards:verify` rasterises the committed PDFs (150 dpi, poppler), cuts the four pages together as a person would,
and reads each card turned to A, B, C, D at 12, 6 and 4 pixels per square: **all ten teams, all three sizes: 8/8 correct,
0 wrong, dots confirmed 24/24**; all fonts embedded; the order of `all-teams.pdf` is T01 … T10.

### 3.5 Real browser, fake camera, production policy

`npm run e2e` makes two videos of team 7's *printed* card — one turned to C for 4 s and then to A for 4 s, one held still
at A — starts Chromium with the first as its camera, serves the production build with the real `vercel.json` headers and
runs, on the phone context: *Start camera → the tile of team 7 shows C and then A → the game server answers `scan:check`
and the tile gets its tick → Stop camera*; and then the stand-alone **Lab**, in a second Chromium whose camera shows the
still card: *Start camera → the tile reads A → choose A → Read now → "Right: A was read in 0.4 s (8.0 px per square)" and
the table cell is marked* (§5, item 11, says why the Lab has its own camera). Numbers from the run: the letter appears
**≈ 0.7 s** after the tap, about **0.5 s** after a turn; about 10 pictures a second (the clip's own frame rate); 9–16 ms a
picture; no console error.

A separate one-off probe (a script, not part of `npm run e2e`) checked the stand-alone Lab bundle: built with
`npm run build:lab` and served the way GitHub Pages would serve it (under a sub-path, no security headers), it read the
card (C at 0.7 s, A at 3.5 s), recorded a right trial, switched the OpenCV clean-up to **On**, and loaded **nothing** from
outside its folder. Under the production policy the same clean-up reports "Not available" and never downloads its 15 MB.

A fake camera proves the software path (camera → worker → WebAssembly → server → screen) and the security policy; it does
**not** prove what a phone's lens, autofocus and sensor do to the picture.

### 3.6 Automated tests

`npm run check` (typecheck, lint, all tests) passes: **983 tests in 73 files**, on real PostgreSQL 16 as well as PGlite.

| Package | Tests | What the Phase 2 tests pin down |
| --- | --- | --- |
| `@reindeer/shared` | 47 | The card payload is short, QR-alphanumeric, different for all ten teams, and its first values are pinned (a card printed today keeps working); **every single-character misread and every swap of two neighbours is rejected**. Quarter turns → A/B/C/D, the ±25° tolerance and its refusal band: no angle ever gives a wrong letter. The `scan:check` message and error code |
| `@reindeer/cards` | 23 | Version 1 and level H for every team; the artwork reproduces every module and leaves the quiet zone clean; the letters and the dots; the four-sheet layout (A4 pages, margins cut on the inner sides, inside the printable area, seams *between* modules and clear of the three big squares); an independent decoder (jsQR) reads the artwork, also with a 1.5 mm gap along both seams; team names are escaped |
| `@reindeer/vision` | 78 | Perspective maths; the angle from the symbol's corners (roll followed one-for-one, error bounds under tilt); the dot cross-check (including "unverified" when far, covered or flat); the steady-reading rule; the whole reader (ten cards in one picture, foreign QR codes and mirror images ignored, a wrongly glued sticker thrown out, the ±25° edge); sweeps on synthetic pictures ("never a wrong letter across 60 frames" of heavy blur, noise, tilt, smear, shadow, tiny symbols, fingers; the contract for every spin from −60° to +60°); the fallback reader; the **real print PDFs** read back |
| `@reindeer/server` | 331 | (all phases) The card resolver (team's public identity only, never its id, score or card code; unknown card; invalid payload without echoing it; another game version told apart from a misread) and `scan:check` over real sockets: live roster (a rename shows at once), pure dry run, malformed requests, only a scanner may ask, a flood is rate limited |
| `@reindeer/web` | 504 | (all phases) Camera: error classification, in-app browsers, constraint ladder, open and stop; the scan loop (slow frames step the size down, the rescue stage, failures); the hook and the worker client; hints; the card check; the camera view (outline, letter badge, tiles, "Why"); the Lab (trial, results table, choices, the page end to end with a fake camera) |

## 4. Phase 2 exit criteria

| # | Criterion | Evidence | State |
| --- | --- | --- | --- |
| 1 | Ten unique print-ready cards from four A4 sheets | `print/cards`; layout + artwork tests; §3.4 | ✔ |
| 2 | Letter read from the card's rotation, never guessed | §3.2 turn and tilt rows; 0 wrong in 182 rows (4,368 pictures) | ✔ (simulation) |
| 3 | A glued-wrong card cannot silently give wrong answers | §3.2: 24/24 refused vs 24/24 wrong without the dots | ✔ |
| 4 | Camera, worker and loop robust (denied, taken away, crash, stop) | scanner tests (hook, loop, client, view) | ✔ |
| 5 | Server validates the card against the live roster | `scan:check` integration tests; [protocol §5](REALTIME_PROTOCOL.md) | ✔ (dry run; answers are Phase 3) |
| 6 | Runs under the production security policy in a real browser | §3.5, 20-step e2e | ✔ |
| 7 | A way to test on a real phone | Scanner Lab, `/lab`, `build:lab`, Pages workflow | ✔ built · **workflow never run on GitHub** |
| 8 | **Tested with real smartphone cameras** | — | ☐ **owner (CARDS §8)** |
| 9 | Documentation matches the code, limits stated | this report and the updated documents | ✔ |

## 5. Findings and decisions

1. **zxing-wasm is the reader; jsQR is the safety net** (§3.3): 18× faster, two pixels smaller, far better under tilt and in
   the dark. It runs in a Web Worker so the page stays responsive; if the worker breaks it is replaced twice before the
   screen says so.
2. **±25°, not the ±15° first sketched in the GDD.** A card is turned by hand; 15° would refuse a card held a little off,
   which happens constantly. At ±25° the refusal band is still 40° wide around each diagonal, and the sweep shows the edge
   is sharp: 24° off a letter reads 24/24, 28° is refused 24/24. A refusal is shown as "turn a little more".
3. **The printed dots are essential, not decoration.** A QR symbol decodes whichever way it is turned, so if one sheet or the
   QR piece is glued on turned by a quarter, *every answer is wrong and nothing looks wrong*. Without the dot check that
   happened in 24 of 24 pictures; with it, 0 of 24 — the card is refused and the card check turns its tile red. The check can
   only veto, never create a reading.
4. **A reading must hold still to count:** the same letter in at least three pictures over at least 350 ms. The first picture
   after a turn is the least reliable one.
5. **Security policy (an owner decision remains).** The reader is WebAssembly, so the site's policy gained
   `'wasm-unsafe-eval'` (WebAssembly only; JavaScript `eval` stays forbidden) — measured in real Chromium: without it the
   worker cannot start. OpenCV.js additionally needs **`'unsafe-eval'`** (its loader builds functions from strings), which
   would weaken the site-wide protection against injected scripts, so it is **not granted**: under the production policy the
   clean-up says "Not available — the page's security policy does not allow it" and does **not even download its 15 MB**
   (verified in Chromium). Options and trade-offs: [Security §6](SECURITY.md), GDD **Q10**. My recommendation: leave it off,
   run the real-phone test, and only reopen the question if real pictures turn out to be marginal (the Lab on GitHub
   Pages, which has no policy, shows exactly what the clean-up adds on your phone).
6. **A bundler trap, found only by running the real browser:** the production bundler (Vite 8 / Rolldown) wraps the
   OpenCV.js module so that a dynamic `import()` returned a non-promise ("Promise.prototype.then called on incompatible
   receiver"); unit tests could not see it. Fixed by importing it through a one-line wrapper module, with a comment, and
   the reason is now shown on screen ("Why") instead of a silent failure.
7. **The e2e's own static server must send `.wasm` as `application/wasm`**, or the browser logs a console error and the
   run fails — a good proxy for a misconfigured host. Vercel and GitHub Pages do it correctly.
8. **Distance in metres is an estimate.** What the reader needs is pixels per printed square (§3.2: reliable from ≈ 4 px).
   For a 10.5 mm square and an iPhone filming at 1080p with a typical 60° view that is ≈ 17 px at 1 m, 9 px at 2 m, 6 px
   at 3 m, **4.4 px at 4 m**, 3.5 px at 5 m. The owner never gave the seating distance, so 1–4 m was assumed. The Lab shows
   the real figure for the real phone, and the app says "move closer" below 3.5 px.
9. **One scan step at a time.** The phone sends one picture to the worker at a time, at most 15 a second, analysed at up to
   1920 px on the long side and stepping down (1280, 960) when frames take too long; after five seconds with no card it
   offers the extra clean-up (if allowed). Nothing starts before the tap, as iOS Safari requires.
10. **`scan:check`, not `scan:submit`.** The phone asks the server "whose card is this?" once per card that holds steady;
    the server answers from the live roster and changes nothing. Sending answers is Phase 3, where the quiz, the answer
    window and the duplicate rule exist.

11. **A test that races a moving clip is a timing test (found by the first CI run on `main`).** The browser run passed on
    the pull request, and the identical code failed its Lab step in the run after the merge, on a runner about twice as
    slow in every step; the log said only that "Right: A was read" never appeared. The step waited for the card to turn,
    then started a reading that needs a few more pictures, and the clip turned the card away again after 3 s: if the two
    delays add up to more than that, the reading straddles a turn and the Lab reports — correctly — "Wrong letter! The card
    showed A, the phone read C." I reproduced exactly that message on a fast machine by shortening the clip's hold to
    0.8 s (a 1 s hold still passed; the delays add up to about 1 s here). CPU load on the development machine did not
    slow the step enough to fail with the 3 s hold, so *how much* slower the CI runner was in that step remains an
    inference. The fix removes the race instead of widening it: the Lab step now runs in its own Chromium whose camera
    shows the card held perfectly still, as a person would hold it, and the step's failure message quotes what the page
    said. The phone step keeps the turning clip (4 s per letter) because it only has to see both letters. Product code
    was not at fault: the Lab did what it is for.
12. **A Phase 1 test that stopped passing at 21:00 UTC on the day it was written (found while chasing item 11).** The login
    test compared a token's expiry — counted on the server's *injected* clock, fixed at 2026-12-10 09:00 UTC, plus the 12 h
    lifetime — with the machine's real `Date.now()`. It passed all day and failed for good once the wall clock passed
    21:00 UTC, so every CI run after that moment would have been red with no code change at all (the Phase 2 pull request
    and the post-merge run both finished a few minutes before the deadline). It now asserts the expiry against the
    injected clock and the configured lifetime. All other tests that read the real clock were checked: none mixes it
    with an injected one.

## 6. Limitations and what was not verified

* **No real phone has been tried** — iPhone or Android. Everything above is simulation, print-file reading and a fake camera.
  Unknowns that only a phone settles: autofocus at 3–4 m, whether the 1080p picture is really that wide, rolling shutter
  with a moving card, compression artefacts, glare from the real paper and the classroom lights, and speed (the timings
  above are from a development machine; a phone is slower and the loop steps the picture size down by itself).
* **The owner's printer and hands have not been tried:** whether the ruler measures 100 mm, whether the paper is matte
  enough, whether four hand-cut sheets join within 3 mm. The card check and the dot veto catch assembly mistakes; they cannot
  catch glare.
* **Only headless Chromium has run the camera code.** Safari-specific behaviour (permission prompts, `playsInline`, the wake
  lock, in-app browsers such as LINE) is implemented to the documented rules and unit-tested against fakes, not observed.
* **The GitHub Pages workflow has never run on GitHub.** Its build was reproduced locally and the output served from a
  sub-path in Chromium; the Pages settings, permissions and the deploy action are the unknown (needs the owner to switch
  Pages on: [Deployment §8](DEPLOYMENT.md)).
* **The phone's own roll is not compensated** (it adds to the card's turn, degree for degree; 24° still reads). Hold the phone
  upright; compensating with the orientation sensor is possible later.
* **OpenCV clean-up is off in production** (§5.5); marginal pictures are therefore read only by the plain reader there.
* **Single-card benchmark rows.** Ten cards in one picture are covered by an engine test (all ten read), not by the
  benchmark sweeps; a real classroom picture has the cards smaller and partly hidden by the pupils holding them.
* **Phase 3 pieces are absent by design:** sending an answer, duplicate/reopen rules in the scanner, the manual-answer
  fallback.

## 7. For the project owner

1. **Print and assemble one card** (`print/cards/team-01-rudolph.pdf`, 100 %, matte paper), following [CARDS §2–§3](CARDS.md),
   and check the 100 mm ruler.
2. **Switch GitHub Pages on** (Settings → Pages → Source: GitHub Actions), **run the *Scanner Lab (GitHub Pages)* workflow**,
   open the address in **Safari** (not inside LINE or Facebook) and do the test in [CARDS §8](CARDS.md). Tap *Copy results* and
   send them; if anything fails, send the copied text and a photo.
3. **Decide the OpenCV question (GDD Q10)** — ideally after step 2. Default: off.
4. Tell me the **real seating distance** (it was never given; 1–4 m was assumed) and whether the **phone will be on a stand
   or hand-held**.
5. Still pending from Phase 1: make `main` the default branch in the repository settings; use a private repository or load
   real questions into the database before real lessons ([Security §7](SECURITY.md)).

## 8. Reproducing everything

```bash
npm run check                    # typecheck + lint + all tests (set TEST_DATABASE_URL to include native PostgreSQL)
npm run e2e                      # builds, makes the fake-camera videos, drives real Chromium (needs Chromium; poppler optional)
npm run cards:verify             # reads the real print PDFs back (needs poppler-utils; ≈ 2 min)
npm run cards:build              # regenerates print/ from content/teams.json (needs Chromium)
npm run bench -w @reindeer/vision        # the benchmark tables (a few minutes)
npm run build:lab -w @reindeer/web       # the stand-alone Scanner Lab → apps/web/dist-lab/
npx tsx packages/vision/scripts/make-fake-camera.ts out.y4m 7 [seconds] [letters]   # a fake-camera video for a team (default: C,A for 6 s each; "A" alone = a still card)
```
