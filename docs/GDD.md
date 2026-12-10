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

## 6. QR card system (design — built in Phase 2)

* **10 unique cards**, A4 portrait, one per team. Each card shows a large QR code, the team **number + emoji + colour band**,
  and the letters **A, B, C, D on the four edges**, each readable when *its* edge is at the top.
* **Answer by rotation:** the team holds the card so that its chosen letter is at the **top** and faces the teacher.
* **Orientation detection** uses the decoded QR's corner coordinates (finder-pattern order gives the card's true "up"),
  cross-checked with an **asymmetric visual marker** printed on the card. The angle is quantised to A/B/C/D with a
  ±15° dead-zone around the diagonals; ambiguous frames are rejected ("rotate straighter") rather than guessed.

  | Letter at the top | QR appears rotated |
  | --- | --- |
  | A | 0° |
  | B | 90° counter-clockwise |
  | C | 180° |
  | D | 90° clockwise |
* **Payload:** a tiny alphanumeric string (proposal: `RR26T07` + check character) so the code stays at QR version 1–2
  with large modules — better reads at classroom distance. The server maps card code → team; unknown codes are rejected.
* **Scanning UX:** the teacher sweeps the phone across the room; each recognised card gives immediate haptic/visual
  feedback ("Team 4 · C ✓") and is sent as one `scan:submit`. Duplicates are shown as "already answered".
* No mock/simulated orientation detector may be shipped as the final implementation (**project rule**). A *manual answer*
  entry for the teacher is a legitimate fallback, not a substitute.

## 7. Screens

_What each screen shows when the game is complete. Phase 1 ships the shells and the lesson flow; what is and is not built yet
is in [PHASE1_REPORT §2.2](PHASE1_REPORT.md)._

### Main game screen (`/display`, projector)
Full-screen 3D scene + HUD. Shows the scene for the current phase, the question (large type, ≥ 48 px equivalent), a
ten-team scoreboard (colour, emoji badge, name, score), "who has answered" ticks during `open`, the boss HP bar during Activity 3, a
**pause overlay**, a small connection indicator, and an **Enable sound** gate (browsers block autoplay).

### Mobile QR scanner (`/scanner`, teacher's phone)
Pairs by one-time code/QR, shows connection state and latency, the current question status, and (Phase 2) the camera view
with live overlays for every detected card. Designed for one-handed use, keeps the screen awake while scanning (P2).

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

## 13. Accessibility and inclusion

Colour + emoji badge + name for every team on screen (the team number is on the printed card and in each chip's accessible label); contrast ratios ≥ 4.5:1 on text; large projector typography; reduced-motion
support; no flashing > 3 Hz; audio always paired with on-screen text; keyboard-operable dashboard; Thai/English labels.

## 14. Glossary

**Phase** – position in the lesson flow. **Question status** – presenting/open/closed/revealed. **Reveal** – step that
shows the key and applies scores/race/boss. **Pairing code** – one-time code that connects a display or scanner.
**Epoch** – counter used to revoke device tokens. **Snapshot** – full state message (`state:sync`).
