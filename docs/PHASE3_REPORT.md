# Phase 3 report — the two quizzes, answers and scoring

> **Status: Phase 3 is built, tested and documented (2026-12-11). It has been verified in simulation only: no real iPhone,
> real projector, Supabase project or hosted deployment was involved.** The Phase 2 acceptance with a real iPhone is still
> pending, and Phase 3 depends on it: the answers arrive through the same card reader
> ([PHASE2_REPORT.md](PHASE2_REPORT.md), [CARDS.md §8](CARDS.md)).
> Scope of the phase: both quiz systems and scoring. **Phase 4 (the 3D race and the boss battle) has not been started** and
> will not be until the owner asks for it ([CLAUDE.md](../CLAUDE.md)).

## 1. Summary

Before this phase the game could pair devices, walk through the lesson and recognise a card, but a question had no
content on screen and a card changed nothing. Phase 3 closes that loop: a team turns its card, the scanner phone sends the
letter, **the server judges it against its own key**, scores it, and the teacher reveals the result to the class.

What the three screens do now:

| Screen | Phase 3 behaviour |
| --- | --- |
| **Projector** | shows the current question for each activity — the emoji prompt with four English words and a voice, the Thai picture question with four pictures side by side, the boss question — a tick on each team that has answered (never right or wrong), and, only after the reveal, the right answer, each team's result and the new scores and boss HP |
| **Scanner phone** | a card that becomes steady on a letter while answers are open is sent by itself; each team tile says what happened (*Sent C, Already C, Answered, Answer again, Tap to send, Not accepted, Not sent*) and a line counts the teams that have answered |
| **Teacher dashboard** | a question panel with the question, **the answer key**, and one row per team (letter, verdict, how it arrived) with **Reopen** and **Enter answer** (the manual fallback) |

| | |
| --- | --- |
| Rules delivered | one answer per team per question (the first counts) · server-side judging · +10 per right answer · boss −10 HP per right answer in the boss battle, shared, never below 0 · reopen (voids an answer and lets that team answer once more) · manual answer by the teacher · scores and boss HP always derived from the answers |
| Wire protocol | version **2**: `scan:submit`, `reopen_answer`, `manual_answer`, three new error codes, question and answer data in every view |
| Database | **no new migration** — the Phase 1 `answers` table already had everything; the engine snapshot went from schema 1 to 2 (one new field) and still reads version 1 |
| Code added | server +1,081 / shared +188 / web +2,001 / e2e +298 / scripts +324 lines, **plus 5,557 lines of tests** (server 2,336 · shared 233 · web 2,988) |
| Automated tests | **1,347 tests in 88 files** (Phase 2 had 983 in 73): shared 62 · cards 23 · vision 78 · server 422 · web 762 — §3.5 |
| Browser run | `npm run e2e`: **28 steps** (20 in Phase 2) under the production security headers, no console errors, 12 screenshots refreshed in [`docs/screenshots/`](screenshots) |
| Pictures | 40 generated sample pictures (512 × 512 WebP, 257 KB in all) — **not final art**, see §6 |
| Dependencies | `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities** (no new runtime dependency) |

**What was verified, and how.** The rules were tested as a pure function (every order of the checks, every refusal), then
through real Socket.IO clients against the real server for each role, then on real PostgreSQL 16 and PGlite (including a
server restart in the middle of a question), and finally in **real Chromium with a fake camera playing a printed card** —
teacher, projector and phone in three browsers under the production security policy.

**What was NOT verified, and it matters.** No real phone has sent a real answer; the projector layouts were checked only
as screenshots at 1920 × 1080 and 1280 × 720; the browser's speech voice was never listened to on a classroom computer;
and nothing ran against a hosted Supabase, Render or Vercel. §6 lists every limit.

## 2. Deliverables

| # | Required by the brief | Where | State |
| --- | --- | --- | --- |
| 1 | Christmas Emoji Challenge: 10 questions, emoji prompt, four English words, audio pronunciation | `display/question/EmojiStage`, `AudioManager.pronounce`, `content/questions/emoji-challenge.json` | ✔ built · pronunciation is the **browser's voice for now** (recordings: Phase 5) |
| 2 | Santa's Picture Quiz: 10 Thai questions, four image choices | `display/question/PictureStage`, 40 pictures in `apps/web/public/images/picture-quiz/` | ✔ built · pictures are **generated samples** |
| 3 | Battle of Christmas: 5 boss questions | `display/question/BossStage`, shared boss HP in the Score Manager | ✔ questions, answers and HP accounting · the **battle itself is Phase 4** |
| 4 | Correct = 10, incorrect = 0, no answer = 0; boss −10 per right answer | `apps/server/src/game/score-manager.ts` | ✔ |
| 5 | One answer per team per question; duplicates rejected | `answer-manager.ts` + the database's partial unique index | ✔ |
| 6 | The server validates every answer | the phone sends card text and a letter; the key never leaves the server before the reveal (teacher excepted) | ✔ |
| 7 | The teacher can reopen an answer | `reopen_answer`; dashboard button with confirmation | ✔ |
| 8 | Question Manager, Score Manager (Phase 3 modules) | `question-manager.ts`, `score-manager.ts` (+ `answer-manager.ts`) | ✔ |
| 9 | Questions and teams are data, never in components | `content/`, validated by zod; components render what the view carries | ✔ |
| 10 | Documentation maintained | GDD, state machine, protocol, database, security, architecture, risks, design system, cards, README, this report | ✔ |

## 3. Evidence

### 3.1 How it was checked

Four layers, each stricter about what is real:

1. **Pure rules** — the state machine and the answer manager are functions of (state, command) with an injected clock and
   id generator, so every branch is a unit test.
2. **Real sockets** — `scan:submit` and the teacher commands run through real `socket.io-client` connections against the
   real gateway, one connection per role, with the in-memory store.
3. **Real databases** — the same store-contract suite runs on PGlite and native PostgreSQL 16: answer inserts, voids, the
   partial unique index, idempotent retries, rehydration.
4. **Real browsers** — `npm run e2e` drives Chromium for the teacher, the projector and the phone, the phone's camera being a
   video of the printed card, with the production `vercel.json` headers.

### 3.2 The answer rules and where each is tested

| Rule | Tested in |
| --- | --- |
| A scanned or typed answer is judged by the server; the sender cannot say it is right | `answers.test.ts` (taking an answer) · `realtime.test.ts` (`scan:submit`) |
| One answer per team; a second try — another letter, even after closing — is `DUPLICATE_ANSWER` and the reply carries the recorded letter | `answers.test.ts` (refusing an answer) · socket test "takes one answer per team" · store contract (partial unique index) |
| Refused when paused, before the question opens, after it closes, for an unknown card, with a malformed payload, from the wrong role | `answers.test.ts` · socket tests "refuses answers before the question opens…", "refuses malformed submissions…", "only a scanner may submit" |
| +10 per right answer, 0 for wrong or none; per-team `correctCount` | `answers.test.ts` (taking an answer, a whole lesson of right answers) |
| Boss: −10 HP per right boss answer, shared, clamped at 0, only in the boss battle | `answers.test.ts` (the shared boss) |
| Reopen voids the answer, reverses its points and damage, lets that team answer once more — even after closing or the reveal — and nobody else | `answers.test.ts` (reopening an answer) · socket test "lets the teacher reopen an answer…" · restart test |
| *Enter answer* follows the same rules; the dashboard offers it only when the server would accept it | `answers.test.ts` (allowedCommands follow the answers) · socket test "lets the teacher record an answer by hand" |
| Flooding: identical submissions are rate limited and leave exactly one answer | socket test "a flood of identical submissions…" |
| Card text is never written to the log | socket test "reports INTERNAL … never writes a card payload to the log" |

### 3.3 The visibility rule — proved at three levels

The projector faces the pupils, so it must not reveal whether a card was right until the teacher decides.

* **Views:** `views.test.ts` checks, at every position of the lesson, that the display and scanner views contain no key
  before the reveal; that the display view carries only who has answered; that its scores and boss HP are the *published*
  ones; and that the teacher's view has the key.
* **Wire:** the socket test walks a whole 110-step lesson with a display and a scanner connected and reads every raw frame
  they receive: before a reveal no projector frame contains a key or a result, the phone's frames never contain question
  text or an id at all, and the projector sees all 25 reveals.
* **Real screen:** the browser run reads the projector after a team answered (it shows "Answered", no "Correct" or "Wrong",
  scores unchanged), after closing (still nothing), and after the reveal. **Mutation check:** I made the display view reveal
  at `closed` instead of `revealed`; the browser run failed at "the answer is not revealed by closing". The change was then
  reverted.

### 3.4 Real browser, fake camera, production policy

`npm run e2e` (28 steps, about 27 s). Compared with Phase 2 it additionally:

1. checks the production build serves a sample picture and that the security headers allow it;
2. lets the teacher's panel show the key and an empty answer list at the start of the question;
3. lets the **phone's camera send team 7's card by itself** when it turns steady (the clip shows C, then A; the step accepts
   either, and the key of that question is B, so team 7 is wrong whichever letter is read first), and shows "Sent …" on the
   tile;
4. shows the projector "answered" but no verdict, and the teacher the letter, the verdict and "scanned";
5. turns the card to the other letter and proves **the first answer stays**;
6. has the teacher **enter team 1's answer by hand** (the key's letter), then **reopen team 7**; the phone shows
   *Answer again* and sends again by tapping the tile;
7. checks the activity feed records the reopen and the typed-in answer;
8. closes (the projector still shows no verdicts), reveals, and reads "The answer is B · 1 of 10 teams got it right", team 1
   *Correct +10*, team 7 *Wrong*, the others *No answer*, scores 10 / 0 / … on the projector **and** in the teacher's table.

Screenshots: [`09b`](screenshots/09b-display-answers-in.png) projector with answers in,
[`10b`](screenshots/10b-scanner-answer-sent.png) phone after sending,
[`11b`](screenshots/11b-display-answer-revealed.png) projector after the reveal,
[`12b`](screenshots/12b-teacher-panel-answers.png) the teacher's question panel.

### 3.5 Automated tests

| Package | Phase 2 | Phase 3 | What the new tests cover |
| --- | --- | --- | --- |
| `@reindeer/shared` | 47 | **62** | the new commands, `scan:submit`, error codes, the public-question schema, view shapes |
| `@reindeer/cards` | 23 | 23 | unchanged |
| `@reindeer/vision` | 78 | 78 | unchanged |
| `@reindeer/server` | 331 | **422** | the answer rules, scoring, the shared boss, reopen, published totals, views per role, snapshot v1/v2 and its consistency checks, the answer-write queue, `scan:submit` and the answer commands over real sockets, a restart in the middle of a question, the store contract on PGlite **and** native PostgreSQL |
| `@reindeer/web` | 504 | **762** | the phone's answer flow and tile states, the three question screens and the reveal, team chips, voice buttons and the pronunciation, the teacher's question panel and its integration with the control panel, the contrast pairs of the quiz screens, the 40 sample pictures |
| **Total** | 983 in 73 files | **1,347 in 88 files** | all green in one `npm run check` with `TEST_DATABASE_URL` set (native PostgreSQL 16), no skipped tests |

Mutation checks I ran on new tests (change the code, expect a red test, change it back): six rules of the teacher's question
panel (each caught after one test was strengthened — the in-flight guard on *Enter answer* had survived); the sample-picture
test (a hidden `05-c.webp` fails with "missing — run npm run images:samples"); the visibility rule (above); and the
colour-contrast test (white text on the gold *C* badge fails it).

### 3.6 Layout checks

The teacher's question panel was checked at 320, 390, 768, 1024 and 1440 px wide with **no page-level sideways scroll**, and
the projector's question screens were looked at in screenshots at 1920 × 1080 and 1280 × 720 (large type, letter badges,
the wrong tiles fading at the reveal). These are screenshots from headless Chromium, not a real projector, and not every
combination of activity, size and state was captured.

## 4. Phase 3 exit criteria

The full table is [RISKS_AND_TESTING §4A](RISKS_AND_TESTING.md). Summary:

| # | Criterion | State |
| --- | --- | --- |
| 1–7 | Rules: server judges, one answer per team, scoring, boss damage, reopen, manual answer, visibility, persistence | ✔ |
| 8 | Three question screens, reveal and scoreboard render from data | ✔ (screenshots) |
| 9 | Content validates; 40 sample pictures present at the named sizes | ✔ |
| 10 | The whole path in real Chromium under the production policy | ✔ |
| — | **Real iPhone, real projector, real classroom** | ☐ **owner** |

## 5. Findings and decisions

1. **One list of answers is the only source of truth.** A team's score, its correct count and the boss's HP are computed
   from the active answers (`score-manager.ts`), never kept as a second counter. Reopening an answer therefore reverses its
   points and boss damage just by removing it from the list. The same rule is what lets a restored session be *checked*:
   `snapshot.ts` recomputes the totals and refuses a session whose stored numbers disagree, instead of quietly picking one.
2. **The order of the answer checks is part of the behaviour.** "Already answered" is tested *before* "answers are closed", so
   a team that answered and then hears about it after the window closed is told the truth — its first answer stands — instead
   of "closed", which would suggest it had never answered. The reply to a duplicate carries the letter on record
   (`recordedOption`), so the phone can say "Already C".
3. **The phone sends a card that *becomes* steady while answers are open — not one that was already held up.** Otherwise a
   card left in the air from the last question would answer the next one the moment it opens. Such a card waits for a tap on
   its tile. The first answer counts, so a team that changes its mind needs the teacher's *Reopen* — the same rule the
   brief states ("one answer per team per question").
4. **The server updates every screen before it acknowledges the phone.** By the time the phone hears "accepted", its own list
   of teams that have answered already contains the team, so a tile never shows "Sent" next to a stale "Tap to send".
5. **The projector's numbers are the *published* ones.** The scoreboard and the boss HP leave out the current question's answers
   until the reveal; otherwise the scores would tick up while teams were still answering and a sharp pupil could read
   who was right from the numbers alone.
6. **No migration was needed.** The Phase 1 `answers` table (partial unique index, void columns, per-answer points and boss
   damage) already fitted. The only stored change is the engine snapshot, schema 1 → 2, adding the list of reopened teams;
   version 1 still loads.
7. **Answer writes are idempotent facts.** An insert of a known answer id and a void of an already-voided answer change
   nothing, so a persistence batch retried after a lost acknowledgement cannot double-count; and unlike the snapshot they are
   applied even when a newer snapshot is already stored.
8. **A responsive teacher panel needs container queries, not viewport breakpoints.** At a 1024 px window the question panel sits
   in the narrow left column, where viewport breakpoints chose the wide layout and truncated team names to "R…". The rows now
   adapt to the width of their own column.
9. **A Phase 1 layout bug, found while checking widths:** the Teams table's visually hidden header text escaped the table's
   scroll box and made the *whole page* 27–97 px wider than a phone, so the dashboard scrolled sideways. The wrapper is now
   `relative overflow-x-auto`; page overflow is 0 at every width I tried. (The Teams table itself still scrolls sideways on a
   phone-sized window.)
10. **The picture quiz needed its own layout and its own pictures.** In a 2 × 2 grid the pictures were ≈ 205 px at 1080p; four
    pictures in one row give ≈ 450 px. Some Thai answers have no emoji (a wreath, a candy cane, a beanie, a stocking, a glass of
    water, four colour swatches), so the generator draws those as small SVGs; the first "glass of water" emoji was milk-like
    and the "สีฟ้า" swatch too dark a blue, both fixed. The generator checks in both directions that every picture the
    content file names has a drawing and every drawing is used.
11. **Pronunciation is interim.** Recorded clips are Phase 5 assets, so the display uses the browser's speech synthesis. It
    follows the *Enable sound* gate, and when the browser has no English voice or the sound is off the screen says so rather
    than staying mysteriously silent.
12. **Lesson from Phase 2 applied:** the browser step that sends the phone's answer does not race the turning clip — it takes
    whichever of the clip's two letters holds steady first and asserts only what holds for both (neither is the key). The
    hand-typed answer uses the key's letter, so the expected scores do not depend on timing.

## 6. Limitations and what was not verified

* **No real phone has sent an answer.** The send path (steady reading → `scan:submit` → tile) has only run against Chromium's
  fake camera. Everything in [PHASE2_REPORT §6](PHASE2_REPORT.md) applies unchanged.
* **A team can be read at a letter it is merely passing through** if it pauses there for about a third of a second while
  turning (R30 in [RISKS_AND_TESTING](RISKS_AND_TESTING.md)). Teachers should have teams turn the card first and then raise it;
  the tile shows the letter at once and *Reopen* corrects it. Only real hands will show how often this happens.
* **The pictures are generated sample art** (emoji font + a few SVGs). They make the quiz playable and testable; they are
  not designed illustrations and a few concepts (colours, a glass of water) are only as clear as a flat drawing allows. The
  teacher's own pictures replace them under the same names.
* **The sample pictures embed glyphs of the Noto Color Emoji font** (distributed under the SIL Open Font License). That is fine
  for a classroom prototype; read the font's licence before the game or its pictures are distributed more widely, and regenerate
  on a machine that has the font (without it the emoji would be drawn as empty boxes — the generator itself does not check).
* **Pronunciation uses the browser's voice.** It differs from computer to computer and may be missing; nobody has listened
  to it on the classroom machine. Recordings are Phase 5 (GDD Q7).
* **No boss, no battle, no race yet.** The shared boss HP is counted and shown as a bar, and each team's correct count is kept,
  but the 3D race track and the fight are Phase 4. While a question is on screen it **replaces** the 3D scene, which is still
  the Phase 1 stack-verification scene, not final art.
* **The open boss-maths question stands** (GDD Q1): 100 HP at 10 per right answer means 10 right answers in total kill the boss,
  possibly in question 1. The rules are unchanged; the presentation policy needs the owner's decision before Phase 4.
* **Nothing ran on live infrastructure** — no Supabase project, Render service or Vercel deployment; the production
  security headers and the built server were exercised locally only. The database tests ran on PGlite and a local
  PostgreSQL 16.
* **Only Chromium ran the browser tests.** Safari (the scanner phone), Firefox and Edge were not run; the Web Speech voice is
  the most browser-dependent part.
* **No timer** — the teacher closes answers (GDD Q2, unchanged).
* **Real questions are not in the repository** and the repository is public; a content-import script for the database is
  still not built (see [SECURITY §7](SECURITY.md)).
* **The Teams table** of the dashboard scrolls sideways on a phone-sized window (Phase 1 layout).
* Contrast was checked by test for the colour pairs the quiz screens use, not on a real projector, which washes colours out.

## 7. For the project owner

1. **Do the Phase 2 acceptance first** — print one card, open the Scanner Lab on the iPhone in Safari, test at 1, 2 and 3 m
   ([CARDS §8](CARDS.md)). Phase 3 only works as well as the card reader does.
2. **Then do one dress rehearsal of the real flow** with the ten printed cards, the projector and the iPhone: log in, create a
   game, pair both devices, walk to the first question, open answers, have a few teams turn their cards, check that the tiles on
   the phone and the ticks on the projector agree, reveal, then reopen one team. Tell me what the room could not read, what the
   phone mis-read, and whether the voice is acceptable.
3. **Replace the sample content** (`content/questions/`, and the pictures in `apps/web/public/images/picture-quiz/`) with the
   real questions — same structure, same file names, pictures ≤ 60 KB at 512 × 512 — and **decide the repository question**
   (GDD Q8): a public repository publishes the answer keys.
4. **Decide the boss maths (GDD Q1) before Phase 4**, because it shapes the battle.
5. Still open from earlier phases: the OpenCV / security-policy decision (Q10), the real seating distance and whether the
   phone will be hand-held or on a stand, and making `main` the repository's default branch.
6. **When you want Phase 4** (the 3D race and the shared boss battle) say so — it has not been started.

## 8. Reproducing everything

```bash
npm run check                    # typecheck + lint + all tests (set TEST_DATABASE_URL to include native PostgreSQL)
npm run e2e                      # builds both apps, drives real Chromium: teacher, projector, phone with a fake camera
npm run images:samples           # redraws the 40 sample pictures (needs Chromium); the output is byte-for-byte repeatable
npm run audit:prod               # production dependencies, high and above
```
