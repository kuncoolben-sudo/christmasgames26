# Game state machine

The machine is a **pure function** — `reduce(state, command, context) → {state, events} | {error}` — in
`apps/server/src/game/machine.ts`. It performs no I/O, so every transition and guard is unit-tested exhaustively. The
`GameEngine` wraps it for one live session; the `GameSessionManager` owns the engines.

State is hierarchical:

1. **Session status** (`active` → `finished` | `aborted`) — lifecycle of the lesson.
2. **Phase** — where the lesson is in the story/activity flow (14 phases).
3. **Question status** — only inside `*_question` phases (4 statuses).
4. **Paused flag** — orthogonal; freezes everything without losing the position.

## 1. Phase flow

```mermaid
stateDiagram-v2
  direction TB
  [*] --> lobby
  lobby --> intro: advance (game starts)
  intro --> emoji_intro: advance
  state "Activity 1 — Christmas Emoji Challenge (10 Q)" as A1 {
    emoji_intro --> emoji_question: advance
    emoji_question --> emoji_question: advance (question cycle ×10)
    emoji_question --> emoji_race: advance after last reveal
  }
  emoji_race --> picture_intro: advance
  state "Activity 2 — Santa's Picture Quiz (10 Q, Thai)" as A2 {
    picture_intro --> picture_question: advance
    picture_question --> picture_question: advance (question cycle ×10)
    picture_question --> picture_race: advance after last reveal
  }
  picture_race --> boss_intro: advance
  state "Activity 3 — Battle of Christmas (5 Q, shared boss)" as A3 {
    boss_intro --> boss_question: advance
    boss_question --> boss_question: advance (question cycle ×5)
    boss_question --> boss_result: advance after last reveal
  }
  boss_result --> ending: advance
  ending --> podium: advance
  podium --> finished: advance
  finished --> [*]
```

| Phase | Display shows | Content owner |
| --- | --- | --- |
The **3D scene** the projector draws for each phase is chosen by the Scene Manager (`scene-manager.ts`); the table's third
column names it.

| Phase | Display shows | 3D scene | Built in |
| --- | --- | --- | --- |
| `lobby` | title, the ten reindeer at the start line with their name plates, device status | race | P1 text, P4 scene |
| `intro` | **opening film** (61 s) — the Grinch defeats Santa and steals the presents; the teacher can leave it with *Next step* | intro (film) | P5 |
| `emoji_intro` / `picture_intro` | activity title card + rules; the reindeer stand where the last leg left them | race | P4 |
| `boss_intro` | the Grinch appears in the arena, HP bar 100 | boss | P4 |
| `*_question` | the current question (see cycle below); for the boss the arena stays beside it | none (emoji, picture) / boss | P3, P4 |
| `emoji_race` / `picture_race` | 3D race: each team runs by *its own* correct answers of the leg; captions say who leads and who won the award | race | P4 |
| `boss_result` | the outcome of the battle (*defeated* / *worn out*) and the final race leg | race | P4 |
| `ending` | **ending film** (67 s) — Santa forgives the Grinch, Christmas is restored (*beaten* or *worn out* wording from the boss HP) | ending (film) | P5 |
| `podium` | the best three on the steps, the ranking of all ten, the awards | podium | P4 |
| `finished` | "The End" / thanks screen — the podium stays | podium | P1 text, P4 scene |

While a question is on screen the question stage takes the scene's place — except in the boss battle, where the arena stays
beside it. The scene is a function of the **phase only**; everything it draws comes from the published view.

> **Open design question (flagged for the owner, see [GDD §12](GDD.md)):** with 100 HP and 10 damage per correct team
> answer, the boss dies after **10 correct answers in total** — possible within a single question when all 10 teams
> answer correctly (max 5 × 10 = 50 hits). The machine therefore treats boss HP as a number clamped at 0 and *always*
> plays all 5 questions (scores still count); "boss defeated" is a derived fact shown in `boss_result`. The confirmed
> rules are preserved unchanged; only the presentation policy is open.

## 2. Question cycle (inside every `*_question` phase)

```mermaid
stateDiagram-v2
  [*] --> presenting: enter phase / next question
  presenting --> open: advance — scanning accepted
  open --> closed: advance — scanning stopped
  closed --> revealed: advance — answer shown, scores/race/boss applied
  revealed --> presenting: advance (more questions)
  revealed --> [*]: advance (last question → race/result phase)
```

| Status | Scanner accepts answers | Display shows | Notes |
| --- | --- | --- | --- |
| `presenting` | no (`QUESTION_NOT_OPEN`) | question (+ pronunciation in Activity 1) | teacher reads it out |
| `open` | **yes** (once per team) | question + a tick on each team that has answered (no correctness) | the key is on the teacher's panel only |
| `closed` | no — except a **reopened** team | question, "answers closed" | |
| `revealed` | no — except a **reopened** team | correct answer + each team's result + the new scores and boss HP | the key and the results reach the projector only here |

### Answers (Phase 3)

The list `EngineState.answers` holds every **active** answer of the session — at most one per team per question. Everything
else is derived from it by the Score Manager (`score-manager.ts`): a team's `score` is the sum of its answers' points
(10 per correct answer), `correctCount` counts the correct ones, and the boss's HP is `maxHp` minus the damage of the
active `boss_battle` answers (10 per correct one), never below 0. There is no running counter, so a reopened answer takes
its points and boss damage away simply by leaving the list.

An answer arrives from the scanner phone (`submit_answer`, an internal command — it cannot be sent over the teacher
socket) or from the teacher (`manual_answer`). Both go through the same rules, **checked in this order**:

| # | Check | Error code |
| --- | --- | --- |
| 0 | the session is still `active` (checked for every command) | `SESSION_CLOSED` |
| 1 | the game is not paused | `GAME_PAUSED` |
| 2 | the team is one of the ten (a scanned card is mapped to its team before this, so only a teacher command can fail here) | `UNKNOWN_TEAM` |
| 3 | a question is on the screen and it is past `presenting` | `QUESTION_NOT_OPEN` |
| 4 | the team has no active answer to this question yet — **this is why a team that already answered hears "already answered" even after the window closed** | `DUPLICATE_ANSWER` |
| 5 | the question is `open`, **or** the team was reopened | `QUESTION_NOT_OPEN` |

The server then judges the letter against its own key (the sender only says which letter it saw), stores the answer with
its points and boss damage, and records the audit event `answer_accepted`
`{teamNo, activity, index, option, correct, source, afterReopen}`.

**Reopen.** `reopen_answer{teamId}` is accepted when the game is not paused, the question is past `presenting` and that
team has an active answer to it (otherwise `INVALID_TRANSITION`). It **voids** the answer — the row stays in the database
with `voided_at` set and in the audit log (`answer_reopened`), but leaves the state — and puts the team on the `reopened`
list. A team on that list may submit once more, even when the question is `closed` or already `revealed` (the new answer
is revealed immediately in that case); submitting uses up the permission. The list is cleared when the question or the
phase changes. Everyone else stays locked out, so the main flow stays linear while a correction is still possible.

**Visibility.** The *published* totals — what the projector shows — leave out the answers of a question that is not yet
`revealed`, so the scoreboard and the boss do not move while teams are still answering. The teacher's view always carries
the real totals. The scanner's view says only who has answered (`answeredTeamIds`) and who was reopened.

## 3. Commands and guards

| Command | Guard (otherwise error) | Result |
| --- | --- | --- |
| `advance` | `status=active`, `!paused` (`GAME_PAUSED`), `phase≠finished`, `expectedVersion = version` (`STALE_STATE`) | next step per §1/§2; version +1; audit events |
| `pause` | `status=active`, phase ∉ {`lobby`,`finished`}, `!paused`; optional `expectedVersion` | `paused=true` |
| `resume` | `status=active`, `paused`; optional `expectedVersion` | `paused=false` |
| `rename_team` | `status=active`, team exists, valid name; optional `expectedVersion` | team renamed (renaming to the current name is an accepted **no-op**: no version bump, no event) |
| `reopen_answer` | the answer rules in §2: not paused, team known, question past `presenting`, the team has an active answer (`INVALID_TRANSITION` when there is nothing to reopen); optional `expectedVersion` (the dashboard sends none) | the answer is voided, points and boss damage reversed, team may answer once more |
| `replay_story` | `status=active`, `!paused` (`GAME_PAUSED`), phase ∈ {`intro`,`ending`} (`INVALID_TRANSITION`); optional `expectedVersion` (the dashboard sends the one it shows) | `storyReplays` +1, phase and everything else unchanged, version +1, audit event `story_replayed`; the projector restarts the film |
| `manual_answer` | the answer checks in §2 (the same as a scanned answer) with source `teacher`; optional `expectedVersion` (the dashboard sends none) | an answer is recorded for that team |
| `end_session` | `status=active`, `expectedVersion = version` | `status=aborted`, `paused=false`, `finished_at` set |

Violations return `INVALID_TRANSITION`, `GAME_PAUSED`, `STALE_STATE`, `SESSION_CLOSED`, `NOT_FOUND` (unknown team in
`rename_team`), `UNKNOWN_TEAM`, `DUPLICATE_ANSWER` or `QUESTION_NOT_OPEN` (the answer commands) — never an exception. A rejected command **does not change the version**.

Two things that are *not* machine commands also touch the state: **revoking devices** (`POST /api/sessions/:id/devices/revoke`)
increments `deviceEpoch` and the version, and **audit-only events** (a device paired, a device connected) are written to the
event log without changing the version.

`allowedCommands` and `nextStep` are computed by the same module and shipped in the `TeacherView`, so the dashboard
only renders what the server will accept. `reopen_answer` is offered once the question is past `presenting` and at least
one team has answered; `manual_answer` while the question is `open` (or a team is waiting to answer again). The server
re-checks both **per team** — the list only tells the dashboard what to offer. `replay_story` is offered in the `intro` and `ending` phases while the game is not paused.

### `nextStep` keys (UI label is chosen client-side)

`start_game` · `continue` · `begin_questions` · `open_question` · `close_question` · `reveal_answer` ·
`next_question` · `show_race` · `show_results` · `finish_game` · `null` (terminal).

## 4. Invariants (all unit-tested)

1. `version` increases by exactly 1 for every accepted command **that changes the state**; a rejected command or an accepted no-op
   (e.g. renaming a team to its current name) leaves it unchanged, and so does an audit-only event. Revoking devices also adds 1.
2. There are always exactly **10** teams; team ids are stable; `score ≥ 0`; `0 ≤ boss.hp ≤ boss.maxHp`.
3. `question` is non-null **iff** `phase ∈ {emoji_question, picture_question, boss_question}`.
4. From `lobby`, repeating `advance` reaches `finished` in **exactly 110 steps** for 10/10/5 questions
   (`3 intro steps + 40 + 2 + 40 + 2 + 20 + 3 outro steps`, i.e. 4 steps per question) and visits every phase in the
   documented order.
5. After `finished` or `end_session` no command is accepted (`SESSION_CLOSED`).
6. `pause` and `resume` change only the `paused` flag (and the version): the phase, the question cursor, scores and boss HP are untouched.
7. A snapshot round-trips: `restore(serialize(state))` equals `state`.
8. **Answers (Phase 3):** there is at most one active answer per team per question; every team's `score` equals the sum of its
   answers' points and `correctCount` the number of its correct ones; `boss.hp = maxHp − Σ bossDamage` (clamped at 0), so
   `0 ≤ boss.hp ≤ boss.maxHp` holds by construction; only correct `boss_battle` answers carry boss damage. A snapshot that
   disagrees with its own answers is refused when it is restored.
9. `reopened` only ever names a team of the game that has **no** active answer to the current question, is empty outside a
   question, and is emptied when the question or the phase changes; submitting an answer removes the team from it. A
   snapshot that breaks this is refused as well.

## 5. Race, score and boss rules the machine must serve

| Rule | Where applied | Status |
| --- | --- | --- |
| Correct = +10 pts, incorrect/no answer = 0 | on submit; **shown** at `revealed` (the projector's scores are the published totals) | **built (P3)** |
| Boss: each **correct** team answer = −10 HP, shared by all teams, clamped at 0 | `boss_question` answers; the HP bar on the projector moves at the reveal | accounting **built (P3)**; the 3D battle **built (P4)**: the projector steps the meter down blow by blow, but the number it ends on is the server's |
| Race progress is computed **per team** from that team's own correct answers (4 units each, track of 100) | `race-manager.ts`; a leg is *published* when its race screen opens (`emoji_race`, `picture_race`, `boss_result`) | **built (P4)**: positions and ranks in the display view, the run is animated on the projector |
| Rank = competition ranking by published points; awards = most right answers per activity | the same view (`race.standings`, `race.awards`) | **built (P4)** |
| Exactly one active answer per team per question | machine guard (`DUPLICATE_ANSWER`) + DB partial unique index on active answers | **built (P3)** |
| Server validates every answer | the key never leaves the server before `revealed` (except to the teacher) | **built (P3)** |
