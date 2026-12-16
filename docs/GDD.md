# Game Design Document — Christmas Reindeer Race: *Santa's Gift Rescue*

> Living document. Rules marked **[Confirmed]** come from the project brief and are frozen. Everything else is the
> current design proposal and can be refined by the project owner. Version: Phase 5 (2026-12-11) — opening and ending films, the sound pack and the upgraded 3D models built.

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
| 1 | `intro` | **opening film** (about 58 s, an AI-made video; the 3D film of 61 s is the fallback): the Grinch defeats Santa and steals the presents | 1 |
| 2 | `emoji_intro` → `emoji_question` ×10 → `emoji_race` | **Activity 1 — Christmas Emoji Challenge**, then race update | 17 |
| 3 | `picture_intro` → `picture_question` ×10 → `picture_race` | **Activity 2 — Santa's Picture Quiz**, then race update | 14 |
| 4 | `boss_intro` → `boss_question` ×5 → `boss_result` | **Activity 3 — Battle of Christmas** vs the Grinch | 11 |
| 5 | `ending` | **ending film** (67 s): Santa forgives the Grinch, Christmas is restored | 1.5 |
| 6 | `podium` → `finished` | ranking, awards, thanks | 1.5 |

The teacher drives everything with the dashboard's single **Next step** button (labels such as *Start the game*,
*Open answers*, *Close answers*, *Reveal the answer*, *Next question*, *Show the race*), plus *Pause*, *Reopen answer*,
*Enter answer* (the manual fallback, §6), *Replay story* (during the opening and the ending films) and *End session*. There are no hidden timers: the teacher controls pace. The full walk from the lobby to the end
takes exactly 110 presses of that button for 10 + 10 + 5 questions ([State machine](STATE_MACHINE.md)).

## 4. The three activities

### Activity 1 — Christmas Emoji Challenge (10 questions)

* **Prompt:** one to three emoji (e.g. 🎄) shown large. **Choices:** four **English vocabulary words** (A–D).
* **Audio pronunciation:** the display says the four words in order when the question appears (once the teacher has
  pressed *Enable sound*), every choice has a speaker button to hear that one word again, and *Hear the words* repeats all four.
  **While a word is being read, its tile pops up** (bigger, on top, with a gold outline; with reduced motion only the outline),
  so the room can see which choice is being said.
  **Interim (Phase 3):** the voice is the browser's own speech synthesis, English, at a slow rate — it works without
  files but sounds different on every computer, and a computer with no English voice is silent (the screen then says
  so). **Recorded clips can replace it** behind the same `AudioManager.pronounce` call once somebody records them (Q7);
  Phase 5 built the sound pack (§9) but no recordings, so the browser voice stays — a documented limitation
  ([ARCHITECTURE §9](ARCHITECTURE.md)).
* Optional Thai hint text under the emoji for support.
* Level: CEFR pre-A1/A1 Christmas vocabulary (tree, gift, bell, star, stocking, snowman, reindeer, candle, cookie, sleigh…).

### Activity 2 — Santa's Picture Quiz (10 questions, Thai)

* **Prompt:** a Thai-language question. **Choices:** four **pictures** (A–D), each with Thai alt text.
* Images are authored assets (≤ 60 KB WebP, 512×512). The four pictures are shown **side by side** at the largest size the
  projector allows, each with its letter badge (A cherry · B ice · C gold · D holly) so a team can name its choice
  without reading small type. **The 40 sample pictures are generated** from the Noto Color Emoji font plus a few
  hand-drawn SVGs by `npm run images:samples` (about 260 KB in total) — they let the whole quiz be played and tested, but
  they are **not final artwork**; the teacher's own pictures replace them, same file names, same size limit
  ([ARCHITECTURE §9](ARCHITECTURE.md)).

### Activity 3 — Battle of Christmas (5 questions, boss)

* Review questions drawn from both earlier activities (text, four choices).
* **The question and the four answers are read aloud** like the Emoji Challenge words (the question first, then A–D; each answer has a
  speaker button and *Hear the words* repeats all five); whatever is being read pops up.
* **All 10 teams attack the same boss**; the boss has **100 HP**; every **correct** team answer deals **10 damage**
  **[Confirmed]**. Teams still keep their individual scores.

## 5. Scoring, race and boss rules **[Confirmed]**

| Rule | Value |
| --- | --- |
| Correct answer | **+10 points** to that team |
| Incorrect / no answer | **0** |
| Answers per team per question | **exactly one** (duplicates are rejected by the server) |
| Reopen | the teacher can reopen a team's answer so it can answer again: the old answer is voided (its points and boss damage go with it) and that team may answer **once more**, even after answers closed |
| Who judges | the **server** validates every answer against its own copy of the key |
| Boss HP | starts at **100**, shared, minimum 0 |
| Boss damage | **10 per correct team answer** during the boss battle |
| Race progress | calculated **separately for each team** from its own correct answers; updated after each activity |
| Ranking | by total points; ties share a rank (see open question Q3) |

**Race presentation (built in Phase 4).** The track is **100 units** long (`RACE_TRACK_LENGTH`). After each of the three
activities (the *legs*) a team advances `(its right answers in that leg) × 4` units (`RACE_UNITS_PER_CORRECT` =
100 ÷ 25 questions), so a team with every answer right reaches the Grinch's lair exactly at the end. A team's position
depends **only on that team**. The server (`race-manager.ts`) computes the positions; a leg is *published* — and therefore
visible — only when its race screen opens (`emoji_race`, `picture_race`, `boss_result`), exactly like points. The reindeer
run from where they stood to where they are now, lane by lane, and the leader is still galloping when the others have
stopped.

* **Rank** is the competition ranking by published points: teams on equal points share a rank (1, 2, 2, 4 …), and a team
  with 0 points never holds a medal. The first three ranks carry a gold, silver and bronze medal on the plate **with the
  number on it**, never colour alone.
* **Awards** (one line each, shown under the race of that leg and again on the podium): **Emoji Master**, **Picture Pro**
  and **Boss Buster** go to the team(s) with the most right answers in that activity (ties share; nobody gets one for 0).
* **Final podium** ranks by total points; ties share a step (default of open question Q3).

**Visibility rule (built in Phase 3):** points, race and boss changes become visible **at the reveal step**, never at scan
time, so the projector cannot leak whether a team's card was right while others are still answering.

| Who | Before the reveal | From the reveal on |
| --- | --- | --- |
| **Projector** | the question **without its key**; a tick ("Answered") on each team that has answered — never right or wrong; scores and boss HP exactly as they were before this question | the right answer, each team's own result (✔ +10 / ✘ / no answer), the new scores and the boss HP |
| **Teacher dashboard** | the question, the **key**, and every team's letter, verdict and source (scanned, or entered by the teacher) | the same |
| **Scanner phone** | which teams have answered and which were reopened — no question text, no key | the same |

The server enforces this: the projector's view simply does not contain the key or the current question's answers until the
status is `revealed` (tests assert it on the wire, and the end-to-end run checks the real screen).

Answering window: the scanner's answers are accepted while the question is **open** (and the game is not paused). The
teacher closes the window, then reveals. A team that already answered hears "already answered" at any time — also after
the window closed. A **reopened** team is the only exception to the window: it may answer once even when answers are
closed or the question is already revealed (the new answer is then revealed at once).

## 6. QR card system and answering (cards: Phase 2 — real-iPhone acceptance pending; answers: Phase 3)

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
* **Sending the answer (built in Phase 3):** while answers are open, a card that **becomes steady** on a letter is sent
  to the server (`scan:submit`) by itself — no tap needed — and its tile says *Sent C*. **The first answer counts**: turning
  the card afterwards changes nothing (the tile says *Answered*). A card that was already held steady *before* answers
  opened is not sent by itself (it might be a leftover from the previous question): the teacher taps its tile once, which
  also works for every other case the automatic send does not cover. A team the server refused (unknown card, duplicate,
  answers closed) is shown as *Not accepted*, a send that did not reach the server as *Not sent* (tap it to try again).
  After the teacher reopens a team its tile says *Answer again*.
* **Manual fallback (built in Phase 3):** the dashboard's question panel lists the ten teams with their letter, verdict
  and source, and a button **Enter answer** that records a letter for a team by hand (a card that will not scan, a dead
  phone battery). It follows exactly the same rules as a scanned answer — one per team, the server judges it, the
  answer's source is recorded as `teacher` (the phone's is `scanner`) — so it can never be used to answer twice.
* **No mock orientation detector is shipped as the final implementation [project rule].** The reader is real. Its tests use
  synthetic camera frames and the real print files, and a Chromium run with a fake camera playing the printed card; what
  they cannot prove is a particular phone's lens, so the **acceptance is a real iPhone with the Scanner Lab**
  ([CARDS.md §8](CARDS.md)). The *manual answer* entry for the teacher (built in Phase 3) is a legitimate fallback, not a substitute.

## 7. Screens

_What each screen shows when the game is complete. As of Phase 5 the lesson flow, the card reader, both quizzes with
scoring and reveal, the 3D race, the boss battle, the podium, the opening and ending films and the sound are built; the
final art and recorded voices are not (every 3D model is built by code, §8). What is built, and how it was checked:
[PHASE1](PHASE1_REPORT.md), [PHASE2](PHASE2_REPORT.md), [PHASE3](PHASE3_REPORT.md), [PHASE4](PHASE4_REPORT.md) and
[PHASE5](PHASE5_REPORT.md) reports._

### Main game screen (`/display`, projector)
Full-screen 3D scene + HUD. Shows the scene for the current phase, a
ten-team scoreboard (colour, emoji badge, name, score), the boss HP bar during Activity 3, a
**pause overlay**, a small connection indicator, and an **Enable sound** gate (browsers block autoplay). Once the sound is on
the gate becomes three buttons: *Mute*, *Stop music* and *Test sound*.

**The 3D scenes (Phases 4 and 5).** The Scene Manager picks the scene from the phase:

| Scene | Phases | What it shows |
| --- | --- | --- |
| **Race** | lobby, the activity intros, the two race screens, `boss_result` | ten lanes on a snowy hillside, one reindeer per team (team colour on its scarf and saddle, emoji badge), the Grinch's lair with the stolen presents at the finish. **Name plates** sit level with each lane (team name, points, medal for the top three). A caption says who is in front and the award of the leg; after the battle it says *"The Grinch is defeated!"* or *"The Grinch is worn out!"*. The Grinch gloats during the race and is beaten or slumped afterwards. |
| **Boss** | `boss_intro`, `boss_question` | a snowy arena before the Grinch's cave: the ten reindeer in an arc facing him. At the reveal each right team throws a bauble in its colour (*"Hit! −10"*), the strength meter steps down blow by blow, and at 0 the Grinch topples (stars) — the rest of the round still scores. The question stands beside the arena (54 / 46 split). |
| **Podium** | `podium`, `finished` | gold / silver / bronze steps with the best three teams (ties share a step), everybody else cheering beside it, confetti, a decorated tree and the ranking of all ten teams with the three awards. If nobody scored it says so instead of crowning anyone. |
| **Opening film** | `intro` | a story in seven shots, played as an AI-made video (`/story/intro.mp4`, 57.6 s, its own sound track) with the captions below over it; if the video cannot be loaded the projector plays the same seven shots as a 61-second film on its own 3D stage: the village on Christmas Eve → Santa's sleigh over the rooftops → the Grinch watching from his mountain → his trap (a catapult snowball) brings the sleigh down → the presents go into his sack → Santa alone and sad in the snow → the ten team reindeer rally. Every shot has a caption in English and in Thai. |
| **Ending film** | `ending` | a story in seven shots, played as an AI-made video (`/story/ending.mp4`, 57.6 s, its own sound track) with the captions below over it; if the video cannot be loaded the projector plays the same seven shots as a 67-second film on its own 3D stage: the Grinch is beaten (or *worn out*, if the boss still had HP after question 5 — only that shot's words change) → Santa walks up to him with a present → gives it to him → the Grinch's heart grows three sizes → he gives every present back and says sorry → the village lights glow, fireworks and northern lights → "Merry Christmas, everyone!" with confetti. Captions in English and in Thai. |

The scenes only **draw the published view**; they never compute scores or positions. With `prefers-reduced-motion` the
reindeer are shown where they finished, the battle is not played (the meter and the Grinch simply show the published
state), the confetti and snow stay still, and each film shows one still picture per shot (its words and sounds go on).
**The films are not timed to the lesson:** the teacher presses *Next step* to leave a film early, as for any phase, or *Replay story* to play it again from its first shot (as often as wanted), and the
display begins a film when its picture is up. A canvas with no room (a window shrunk to nothing) draws nothing and starts
again when the window has its size back. **If the 3D scene cannot be shown** (no WebGL on the school PC, a crash) the
static winter picture appears and the ten-team strip comes back, so names and scores are never lost.

**While a question is on (Phase 3)** the question screen replaces the 3D scene, because a classroom reads the question,
not the scenery. Large type (≥ 48 px equivalent), four tiles A–D with a coloured letter badge each:

| Activity | Layout |
| --- | --- |
| Emoji Challenge | the emoji prompt (and the Thai hint) above four word tiles in a 2 × 2 grid; a speaker button on every word and a *Hear the words* button |
| Picture Quiz | the Thai question above **four pictures side by side**, each with its letter badge |
| Battle of Christmas | the question text (English + Thai) above four answer tiles; the boss HP stays visible in the HUD |

A progress line under the tiles says *"N of 10 teams have answered"* while answers are open. The ten team chips show only
**Answered** until the reveal; at the reveal the tiles of the wrong answers fade, the right one gets a tick and the word
"Correct", the footer reads *"The answer is B · 1 of 10 teams got it right"* and each chip shows that team's result and
its points. Every status is a **word or icon plus colour**, never colour alone.

### Mobile QR scanner (`/scanner`, teacher's phone)
Pairs by one-time code/QR, shows connection state and latency, the current question status, and the **camera**: the live
picture with an outline and letter badge on every card, ten team tiles, hints, the card check and a "technical details"
panel (Phase 2). **Phase 3:** while answers are open each tile also says what happened to that team's answer — *Sending…*, *Sent C*,
*Already C* (the first answer stays), *Answered*, *Answer again* (reopened), *Tap to send*, *Not accepted* / *Not sent* — and a line counts *"N of 10 teams have
answered"*. Designed for one-handed use; keeps the screen awake while the camera runs.
**Full-screen camera and hidden answers (Plickers style):** once the camera is on, it fills the whole phone screen: a
bar at the top (*Show answers* / *Hide answers*, *Stop camera*), the picture in the middle, and a panel at the bottom
with ten small tiles (team number and emoji), the "N of 10" line and the lesson controls. **The letters start hidden**:
a tile and the picture's badges say only that a card is read (•) and that the team has answered (*Answered*), never
which letter, because the class can see the teacher's phone. *Show answers* brings the letters back (*Sent C*) until
*Hide answers*; the setting stays while the page is open. Whether an answer is right is still never on the phone.
**Lesson controls on the phone:** the dashboard's **Next step** button (the same words: *Start the game*, *Close
answers*, *Reveal the answer*…) and **End game** (with a confirmation) are on the phone too, in their own card when the
camera is off and in the bottom panel of the full-screen camera, so the teacher can scan and move the lesson on without
going back to the laptop. Only these two: pause, rename, reopen, typing in an answer and replaying the film stay on the
dashboard. The server checks a phone command exactly like a dashboard one (`scan:command`, docs/REALTIME_PROTOCOL.md).

### Scanner Lab (`/lab`, any phone, no game needed)
A stand-alone page for trying the printed cards on a real phone: the same camera and card reader, plus a **distance test**
(choose the distance and the letter, hold the card, tap *Read now*; the Lab records right / wrong / no reading, how fast, and
how big the squares looked, and gives a pass/fail verdict). Needs no teacher login and no server. See [CARDS.md §8](CARDS.md).

### Teacher dashboard (`/teacher`)
Login → sessions list (an **admin** teacher also gets a *Teacher accounts* link: add a teacher with a username and a first
password, set a new password for a teacher who forgot theirs, turn an account off or on — see [SECURITY.md §2](SECURITY.md); a game that has ended — finished or ended early — has a **Delete** button: it asks first, then removes
the game with its scores, answers and history for good; a game still being played cannot be deleted) → **control panel**: device pairing (codes + QR), connection/persistence status, a phase stepper,
the **Next step** button (the server says what the next step is; the web app words it), Pause/Resume, *Replay story* in the films, End session, team
roster with rename, recent-events feed.

**Question panel (Phase 3)**, shown whenever a question is on: the question and its four options with the **answer key**
(only the teacher sees it before the reveal), then one row per team — team, the letter it answered, a verdict
(*Correct* / *Wrong* / *No answer yet* — a word and an icon, not just a colour; a reopened team reads *May answer again*), how the answer arrived (*scanned* or
*entered by the teacher*) — with the buttons **Reopen** (asks for confirmation) and **Enter answer** (choose a letter). The buttons are
off while the game is paused or the dashboard is offline, and a rejected command shows the server's reason next to the
list. The activity feed records every accepted answer, every reopen and every answer the teacher entered.

## 8. Visual style — "Full 3D cartoon"

* **Rendering:** toon (cel) shading with a 4-band ramp, inverted-hull outlines (every model is drawn a second time, a
  little fatter and inside out), saturated festive palette, soft lights; snow-globe feel (rounded, chunky, low-poly
  silhouettes). *Bloom is not built* (a post-processing pass costs more than a school GPU can spare); glints are plain
  emissive shapes.
* **Palette:** night blue `#0B1D3A` backdrop, Christmas red `#C8102E`, pine green `#165B33`, gold `#F2B705`, snow `#F8FAFC`.
* **Motion:** GSAP-driven squash-and-stretch on UI, easing with overshoot; every animation respects
  `prefers-reduced-motion`.
* **Typography:** Fredoka (Latin headings) + Mali (Thai + Latin) self-hosted; Thai text is rendered as HTML over the
  canvas, never as 3D geometry.
* **Performance budget (P4/P5):** 30 fps on integrated graphics; ≤ 150k triangles per frame; ≤ 25 MB total assets.
  Phase 4 measures it on every build: the scene's probe publishes `data-triangles` / `data-draw-calls` / `data-fps`
  on the canvas, the end-to-end run asserts them, and below ≈ 22 fps the picture lowers its own resolution step by step
  (`?quality=high` turns that off). Measured: ≈ 80k triangles and ≈ 195 draw calls in the arena, ≈ 85k and ≈ 190 on the
  podium (see [PHASE4](PHASE4_REPORT.md)).
* **Phase 5 reality check:** every character and prop in the 3D scenes — the reindeer, Santa, the Grinch (four moods:
  scheming, surprised, smile, beaten), the sleigh, the sack, the village, the heart, the fireworks, the arena, the
  podium, the tree, the presents — is **procedural stand-in art built from primitives by code** (ARCHITECTURE §9). Phase 5
  gave them poses, faces and animation (everything in the films is a function of the film's clock), but there are **no
  models made by an artist** and no skeletal rigs. The Grinch is an *original* "Grinch-inspired" design, not a film model.
  Replacing them with modelled assets is a job for an artist; the scenes ask each model for its place and pose only.
* **Phase 5 measurements:** shot by shot on the `/story` preview, half a second into each shot, the heaviest shot of the
  opening is the rally (122 400 triangles, 237 draw calls) and of the ending the lights and the "Merry Christmas" shots
  (139 136 triangles, 270 draw calls) — inside 150 000 / 400. The end-to-end run draws the last shot of each film on every
  build and asserts the same budget. All of it is with the software renderer of a container, **not on a real classroom PC**
  (see [PHASE5](PHASE5_REPORT.md)).

## 9. Audio design

| Layer | Content | Status |
| --- | --- | --- |
| Voice | pronunciation of each vocabulary word (A–D) | the browser's own voice (P3); **recordings not made** (Q7) |
| SFX | 22 cues: a question appears, an answer arrives (pitch climbs per team), answers closed, the reveal, race start and finish, the Grinch's sting, bauble throw and hit, the Grinch falls, victory, confetti; for the films: crash, sneer, sad, sack, footsteps, heart, lights, firework, sleigh bells, wind | built (P5) |
| Music | 8 loops: lobby (music box), quiz (light groove), the Grinch's scheme, Santa is sad, race ("Jingle Bells"), boss (tense), ending (warm), victory | built (P5) |
| Tooling | `AudioManager` (Howler): unlock-on-gesture, cue registry, one music at a time with fades, music ducks under sound effects, volume/mute/music switch, synthesized **test tone**; `@reindeer/sound` renders the files; `/sounds` lists every cue to listen to | built (P1, P5) |

**How the soundtrack follows the game.** The projector plays the music of the phase (lobby and the activity intros: lobby;
questions: quiz, and the tense boss theme for the battle; race screens and the result of the battle: race; the podium:
victory; the films choose their own music shot by shot) and a sound for what happens on the screen, all decided by the
display from the published view — the server knows nothing about sound. Nothing plays before the teacher presses *Enable
sound* (browsers refuse it), and the sound can be muted or the music switched off for the quiet parts of a lesson.

**What the sound pack is.** The 30 cues are **original and synthesized by code** (`packages/sound`), so there is no
licence behind them; only the melodies of *Jingle Bells*, *Silent Night* and *We Wish You a Merry Christmas* are used, which
are public domain. **They have been measured (length, loudness, clipping, loop seams), never listened to by a person** —
the owner should audition them at `/sounds` and may replace any file with a recording of the same name (nothing else
changes; see `packages/sound/README.md`). The MP3 copies of the loops are not gapless (Ogg is tried first, MP3 is the fallback).

## 10. Cinematics (built in Phase 5)

Both films are told by the 3D scene itself, with a caption plate in **English and Thai** at the bottom, their own music
and sounds, and a dip to black between shots. A film is a pure function of its clock: it can be paused, shown as one
still per shot (reduced motion) and checked without a GPU. The teacher leaves a film with *Next step* and plays it again with *Replay story*.

* **Opening (61 s, 7 shots):** (1) the village on Christmas Eve, a music-box tune and the wind (*"It is Christmas Eve.
  Every present is ready!"*) → (2) Santa's sleigh flies over the rooftops, sleigh bells → (3) the Grinch watches from his
  mountain, the music turns dark → (4) his catapult snowball hits the sleigh: *"The Grinch springs his trap. CRASH!"* →
  (5) he stuffs every present into his sack and runs away → (6) Santa sits in the snow beside the broken sleigh, the music
  turns sad → (7) the ten team reindeer gallop in and line up on the hill, the race music starts: *"Santa needs you, ten
  teams of reindeer!"*, *"Chase the Grinch and win the presents back!"*.
* **Ending (67 s, 7 shots):** (1) *"The Grinch is beaten! His tricks have run out."* — or, when the boss still had HP after
  question 5, *"The Grinch is worn out. He cannot fight any more."* (Q4: the story is the same, only this shot's words
  differ) → (2) *"But Santa does not want to punish him."* → (3) Santa gives the Grinch a present → (4) *"The Grinch's heart
  grows three sizes!"* → (5) *"He gives every present back and says sorry."* → (6) *"The village lights glow. Christmas is
  saved!"* with fireworks and northern lights → (7) *"Merry Christmas, everyone!"*, *"Thank you, reindeer!"*, confetti,
  then the podium.

Watch them without playing a game at `/story` (a preview page with play, pause, a scrubber and a button per shot; it is
also how the pictures were reviewed). A film starts again from its first shot if the projector reloads in the middle of it.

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
| Q3 | Tie-break on the podium (shared rank, or fewest wrong, or speed)? | shared rank (built: ties share a rank, a medal and a step) |
| Q4 | What if the boss still has HP after question 5? | story outcome identical (Santa forgives); built: the ending's first shot says *worn out* instead of *beaten* |
| Q5 | Dashboard language: English, Thai, or bilingual? | English UI; Thai planned |
| Q6 | Real question content and picture assets — who authors/approves? (The 40 sample pictures are generated emoji/SVG drawings, not final art.) | sample content and generated sample pictures |
| Q7 | Pronunciation voice: American, British, or Thai-teacher recordings? | the browser's own English voice (Phase 3); **no recordings exist yet** — somebody has to make them |
| Q8 | Repository visibility (answer keys) — private repo or DB-held questions? | public repo, sample content only |
| Q9 | Character design for the villain given IP considerations | original "Grinch-inspired" design, built by code (a stand-in, not artist-made); modelled art would need an artist |
| Q10 | **Card reader clean-up (OpenCV.js) and the security policy:** the optional rescue stage needs `'unsafe-eval'` in the Content-Security-Policy, which the production site does not allow. Options: keep it off (default), allow it for the reader's worker file only, or replace the two OpenCV filters with plain TypeScript. Real-phone tests will show whether it is needed at all. | off in production; the Scanner Lab (no policy) shows what it would add |

## 13. Accessibility and inclusion

Colour + emoji badge + name for every team on screen (the team number is on the printed card and in each chip's accessible label); contrast ratios ≥ 4.5:1 on text; large projector typography; reduced-motion
support; no flashing > 3 Hz; audio always paired with on-screen text; keyboard-operable dashboard; Thai/English labels.

## 14. Glossary

**Phase** – position in the lesson flow. **Question status** – presenting/open/closed/revealed. **Reveal** – step that
shows the key and applies scores/race/boss. **Pairing code** – one-time code that connects a display or scanner.
**Epoch** – counter used to revoke device tokens. **Snapshot** – full state message (`state:sync`).
