# Game Design Document — Christmas Reindeer Race: *Santa's Gift Rescue*

> Living document. Rules marked **[Confirmed]** come from the project brief and are frozen. Everything else is the
> current design proposal and can be refined by the project owner. Version: Phase 1 baseline (2026-12-10).

## 1. Overview

| | |
| --- | --- |
| **Title** | Christmas Reindeer Race |
| **Subtitle** | Santa's Gift Rescue |
| **Genre** | Classroom team quiz + race + boss battle, played on a shared screen |
| **Visual style** | Full 3D cartoon **[Confirmed]** |
| **Audience** | Thai primary/lower-secondary pupils learning English Christmas vocabulary; Thai-language general-knowledge round |
| **Players** | **10 teams** (about 3–4 pupils each) **[Confirmed]** |
| **Devices** | Projector/computer (main screen), teacher laptop (dashboard), **one** teacher phone (scanner) **[Confirmed]** |
| **Pupil input** | None on a device. Each team holds **one printed QR card** and rotates it to show **A/B/C/D** **[Confirmed]** |
| **Length** | ≈ 45–50 minutes (one class period) |
| **Learning goals** | recognise and recall ≈ 10 Christmas words by sound and picture; read Thai quiz questions about Christmas; practise teamwork and quick recall |

Why cards instead of tablets: no per-pupil hardware, no accounts, no personal data, and the whole room participates
physically — one scan per team, done by the teacher.

## 2. Story and characters

The **Grinch** has beaten **Santa Claus** and stolen every Christmas present. Santa's **ten reindeer teams** must help
Santa chase the Grinch and bring the presents back.

| Character | Role | Notes |
| --- | --- | --- |
| Santa Claus | the hero who needs help | defeated in the opening, forgives the Grinch in the ending |
| The Grinch | villain → final boss → forgiven | **original character design required** (no film likeness; see risk R19) |
| 10 reindeer teams | the players' avatars | team 1–10, each with a colour **and** an emoji badge so colour is never the only cue |
| Elf (optional host) | explains rules on intro cards | candidate mascot for activity title cards |

Default team roster (editable per session; stored in `content/teams.json`): 1 Rudolph · 2 Dasher · 3 Dancer ·
4 Prancer · 5 Vixen · 6 Comet · 7 Cupid · 8 Donner · 9 Blitzen · 10 Holly.

## 3. Session flow and time budget

| # | Phase (state machine) | What happens | ≈ min |
| --- | --- | --- | --- |
| 0 | `lobby` | devices pair, teams confirm names, teacher presses Start | 3 |
| 1 | `intro` | **opening cinematic**: the Grinch defeats Santa and steals the presents | 1.5 |
| 2 | `emoji_intro` → `emoji_question` ×10 → `emoji_race` | **Activity 1 — Christmas Emoji Challenge**, then race update | 17 |
| 3 | `picture_intro` → `picture_question` ×10 → `picture_race` | **Activity 2 — Santa's Picture Quiz**, then race update | 14 |
| 4 | `boss_intro` → `boss_question` ×5 → `boss_result` | **Activity 3 — Battle of Christmas** vs the Grinch | 11 |
| 5 | `ending` | **ending cinematic**: Santa forgives the Grinch, Christmas is restored | 2 |
| 6 | `podium` → `finished` | ranking, awards, thanks | 1.5 |

The teacher drives everything with the dashboard's single **Next step** button (labels such as *Start the game*,
*Open answers*, *Close answers*, *Reveal the answer*, *Next question*, *Show the race*), plus *Pause*, *Reopen answer*
(P3) and *End session*. There are no hidden timers: the teacher controls pace. The full walk from the lobby to the end
takes exactly 110 presses of that button for 10 + 10 + 5 questions ([State machine](STATE_MACHINE.md)).

## 4. The three activities

### Activity 1 — Christmas Emoji Challenge (10 questions)

* **Prompt:** one to three emoji (e.g. 🎄) shown large. **Choices:** four **English vocabulary words** (A–D).
* **Audio pronunciation:** each choice word has a recorded clip. The display plays the four words in order when the
  question is presented and can replay a word on demand (Howler.js). The clips are Phase 5 assets.
* Optional Thai hint text under the emoji for support.
* Level: CEFR pre-A1/A1 Christmas vocabulary (tree, gift, bell, star, stocking, snowman, reindeer, candle, cookie, sleigh…).

### Activity 2 — Santa's Picture Quiz (10 questions, Thai)

* **Prompt:** a Thai-language question. **Choices:** four **pictures** (A–D), each with Thai alt text.
* Images are authored assets (≤ 60 KB WebP, 512×512). Until Phase 5/content delivery the sample file references image
  keys only; see the limitation in ARCHITECTURE §9.

### Activity 3 — Battle of Christmas (5 questions, boss)

* Review questions drawn from both earlier activities (text, four choices).
* **All 10 teams attack the same boss**; the boss has **100 HP**; every **correct** team answer deals **10 damage**
  **[Confirmed]**. Teams still keep their individual scores.

## 5. Scoring, race and boss rules **[Confirmed]**

| Rule | Value |
| --- | --- |
| Correct answer | **+10 points** to that team |
| Incorrect / no answer | **0** |
| Answers per team per question | **exactly one** (duplicates are rejected by the server) |
| Reopen | the teacher can reopen a team's answer so it can answer again |
| Who judges | the **server** validates every answer against its own copy of the key |
| Boss HP | starts at **100**, shared, minimum 0 |
| Boss damage | **10 per correct team answer** during the boss battle |
| Race progress | calculated **separately for each team** from its own correct answers; updated after each activity |
| Ranking | by total points; ties share a rank (see open question Q3) |

Race presentation proposal (Phase 4): the track is 100 units. After each activity a team advances
`(its correct answers in that activity) × (100 ÷ 25 total questions) = 4 units per correct answer`, animated lane by lane.
A team's race position therefore depends only on that team. Final podium ranks by points.

Visibility rule: points, race and boss changes become visible **at the reveal step**, never at scan time, so the
projector cannot leak whether a team's card was right while others are still answering.

## 6. QR card system (built in Phase 2 — real-iPhone acceptance pending)

As built. Printing, assembling, using and testing the cards: [CARDS.md](CARDS.md). Measurements and what was and was not
verified: [PHASE2_REPORT.md](PHASE2_REPORT.md).

* **10 unique cards, one per team [Confirmed]. Each card is four A4 sheets joined into one 396 × 570 mm card** (the
  owner's decision: a QR symbol big enough for a phone at the back of the room). It shows the QR symbol, the team
  **number + emoji + name**, the letters **A B C D** (one on each edge) and a row of **marker dots** on each edge
  (A has one filled dot, B two, C three, D four).
* **Answer by rotation:** the team holds the card so that its chosen letter is at the **top**, as the phone sees it, and
  facing the teacher.

  | Letter at the top | How the card is held |
  | --- | --- |
  | A | as printed (team number at the top) |
  | D | turned a quarter turn clockwise |
  | C | turned half a turn |
  | B | turned a quarter turn anti-clockwise |
* **Detection** (`@reindeer/vision`, in a Web Worker on the phone): the QR symbol is read by zxing-wasm (jsQR is the
  fallback reader); the card's turn is measured from the symbol's four corners and snapped to the nearest letter
  **provided it is within ±25° of one of the four directions**. The 40° around each diagonal are a dead zone: the phone
  shows "between two letters" and the reading is never used — a refusal is better than a wrong letter. A reading only
  counts once it is **steady**: the same letter in at least three pictures over at least 350 ms.
* **The marker dots are a second opinion that can only veto.** If the dots say the card is the other way up from the
  symbol (the QR sticker was glued on sideways), the card is refused instead of misread; in the tests a mis-assembled
  card was read as a wrong letter in 24 of 24 frames without the dots, and in 0 of 24 with them. An OpenCV.js
  clean-up stage can rescue marginal pictures (small, blurred, noisy); it is optional and has a security cost, see
  [SECURITY.md §6](SECURITY.md).
* **Payload:** `RR1-T07-Q` — format `RR1`, card code `T07`, one check character. A version-1 symbol (21 × 21 squares)
  with error correction H keeps the squares as large as possible. The **server** maps the card code to a team of the
  live game; unknown or malformed codes are refused (`UNKNOWN_CARD` / `INVALID_PAYLOAD`).
* **Scanning UX (built):** the teacher taps *Start camera* (iPhones require a tap), holds the phone upright and points it
  at the class from 1–4 m. The phone shows the live picture with an outline and a letter badge on every card, and ten tiles,
  one per team, with the letter that team's card shows right now. A tick on a tile means the game server recognised the
  card. Before the lesson a **card check** shows which of the ten cards are in good order (§6 of CARDS.md). Hints in
  plain words ("A card is too far away. Come closer.") replace guesswork.
* **Not yet (Phase 3):** sending a steady reading as an answer (`scan:submit`) — one answer per team per question,
  duplicates shown as "already answered", the manual fallback. In Phase 2 the phone reads and checks, and **never changes
  the game**.
* **No mock orientation detector is shipped as the final implementation [project rule].** The reader is real. Its tests use
  synthetic camera frames and the real print files, and a Chromium run with a fake camera playing the printed card; what
  they cannot prove is a particular phone's lens, so the **acceptance is a real iPhone with the Scanner Lab**
  ([CARDS.md §8](CARDS.md)). A *manual answer* entry for the teacher (Phase 3) is a legitimate fallback, not a substitute.

## 7. Screens

_What each screen shows when the game is complete. Phase 1 ships the shells and the lesson flow; what is and is not built yet
is in [PHASE1_REPORT §2.2](PHASE1_REPORT.md)._

### Main game screen (`/display`, projector)
Full-screen 3D scene + HUD. Shows the scene for the current phase, the question (large type, ≥ 48 px equivalent), a
ten-team scoreboard (colour, emoji badge, name, score), "who has answered" ticks during `open`, the boss HP bar during Activity 3, a
**pause overlay**, a small connection indicator, and an **Enable sound** gate (browsers block autoplay).

### Mobile QR scanner (`/scanner`, teacher's phone)
Pairs by one-time code/QR, shows connection state and latency, the current question status, and the **camera**: the live
picture with an outline and letter badge on every card, ten team tiles, hints, the card check and a "technical details"
panel (Phase 2). Designed for one-handed use; keeps the screen awake while the camera runs.

### Scanner Lab (`/lab`, any phone, no game needed)
A stand-alone page for trying the printed cards on a real phone: the same camera and card reader, plus a **distance test**
(choose the distance and the letter, hold the card, tap *Read now*; the Lab records right / wrong / no reading, how fast, and
how big the squares looked, and gives a pass/fail verdict). Needs no teacher login and no server. See [CARDS.md §8](CARDS.md).

### Teacher dashboard (`/teacher`)
Login → sessions list → **control panel**: device pairing (codes + QR), connection/persistence status, a phase stepper,
the **Next step** button (the server says what the next step is; the web app words it), Pause/Resume, End session, team
roster with rename, recent-events feed.
Later phases add: current question + answer key, per-team answered ticks, *Reopen answer*, *Manual answer*.

## 8. Visual style — "Full 3D cartoon"

* **Rendering:** toon (cel) shading with a 3-band ramp, inverted-hull outlines, saturated festive palette, soft rim
  light, gentle bloom; snow-globe feel (rounded, chunky, low-poly silhouettes).
* **Palette:** night blue `#0B1D3A` backdrop, Christmas red `#C8102E`, pine green `#165B33`, gold `#F2B705`, snow `#F8FAFC`.
* **Motion:** GSAP-driven squash-and-stretch on UI, easing with overshoot; every animation respects
  `prefers-reduced-motion`.
* **Typography:** Fredoka (Latin headings) + Mali (Thai + Latin) self-hosted; Thai text is rendered as HTML over the
  canvas, never as 3D geometry.
* **Performance budget (P4/P5):** 30 fps on integrated graphics; ≤ 150k triangles per frame; ≤ 25 MB total assets.
* **Phase 1 reality check:** the only 3D content in Phase 1 is a *procedural stack-verification scene* (see
  ARCHITECTURE §9). It is not the game's art.

## 9. Audio design

| Layer | Content | Phase |
| --- | --- | --- |
| Voice | pronunciation of each vocabulary word (A–D) | P5 |
| SFX | scan confirmed, reveal sting, correct/incorrect, boss hit, victory | P5 |
| Music | calm lobby loop, race theme, boss theme, ending theme | P5 |
| Tooling | `AudioManager` (Howler): unlock-on-gesture, registry, volume/mute, synthesized **test tone** | **P1** |

## 10. Cinematics (P5)

* **Opening (≈ 90 s):** Santa's sleigh over a snowy village → the Grinch ambushes Santa → presents vanish into the Grinch's
  sack → ten reindeer rally ("Follow that sleigh!"). Skippable by the teacher.
* **Ending (≈ 2 min):** the Grinch's last stand fails → Santa offers him a present → the Grinch smiles → presents return →
  village lights glow. Confetti/snow, then the podium.

## 11. Content authoring rules

* Content lives in `content/*.json` and is validated (zod) at start-up: exact question counts (10/10/5), exactly four
  options `A–D`, exactly one correct option, unique ids. A failed validation stops the server.
* Balance correct letters across A–D; distractors must be plausible and unambiguous (no emoji with two valid readings).
* Activity 1: one English word per option; Activity 2: Thai question ≤ 90 characters, pictures distinguishable at 5 m.
* Every question must be answerable in ≤ 30 s. No real names of pupils anywhere.
* **Shipped files are sample content** pending the teacher's review. Treat the repository as public unless it is private.

## 12. Open design questions (owner decisions)

| # | Question | Default used until decided |
| --- | --- | --- |
| Q1 | **Boss maths:** 100 HP ÷ 10 per hit = 10 correct answers kill the boss, possibly within question 1 (max 50 hits). Should the boss have more HP, should damage scale, or should the rules stay as they are? | rules unchanged; all 5 questions always played; "defeated" is shown in `boss_result` |
| Q2 | Should each question have an optional countdown timer? | no timer; teacher closes answering |
| Q3 | Tie-break on the podium (shared rank, or fewest wrong, or speed)? | shared rank |
| Q4 | What if the boss still has HP after question 5? | story outcome identical (Santa forgives); cinematic variant text differs |
| Q5 | Dashboard language: English, Thai, or bilingual? | English UI; Thai planned |
| Q6 | Real question content and picture assets — who authors/approves? | sample content |
| Q7 | Pronunciation voice: American, British, or Thai-teacher recordings? | undecided (P5) |
| Q8 | Repository visibility (answer keys) — private repo or DB-held questions? | public repo, sample content only |
| Q9 | Character design for the villain given IP considerations | original "Grinch-inspired" design |
| Q10 | **Card reader clean-up (OpenCV.js) and the security policy:** the optional rescue stage needs `'unsafe-eval'` in the Content-Security-Policy, which the production site does not allow. Options: keep it off (default), allow it for the reader's worker file only, or replace the two OpenCV filters with plain TypeScript. Real-phone tests will show whether it is needed at all. | off in production; the Scanner Lab (no policy) shows what it would add |

## 13. Accessibility and inclusion

Colour + emoji badge + name for every team on screen (the team number is on the printed card and in each chip's accessible label); contrast ratios ≥ 4.5:1 on text; large projector typography; reduced-motion
support; no flashing > 3 Hz; audio always paired with on-screen text; keyboard-operable dashboard; Thai/English labels.

## 14. Glossary

**Phase** – position in the lesson flow. **Question status** – presenting/open/closed/revealed. **Reveal** – step that
shows the key and applies scores/race/boss. **Pairing code** – one-time code that connects a display or scanner.
**Epoch** – counter used to revoke device tokens. **Snapshot** – full state message (`state:sync`).
